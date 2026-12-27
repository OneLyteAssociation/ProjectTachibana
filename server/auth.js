// Sign-in routes for the app: GitHub OAuth 2.0 and Freebuff OpenID Connect.
// Both the local Node server and the deployed Worker use this module.

import { createFreebuffAuth, isSameOriginRequest, safeReturnTo } from "@freebuff/auth";
import { createGithubAuth } from "./github-auth.js";
import { linkProviderAccounts, resolveAccount, unlinkProviderAccount } from "./accounts.js";

function jsonWithCookies(value, status = 200, cookies = []) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-store",
  });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(JSON.stringify(value), { status, headers });
}

function setCookiesOf(response) {
  if (!response) return [];
  if (typeof response.headers.getSetCookie === "function") {
    return response.headers.getSetCookie();
  }
  const single = response.headers.get("set-cookie");
  return single ? [single] : [];
}

export function createSiteAuth({ env, origin, allowInsecureLocalhost = false, fetch } = {}) {
  const freebuffClientId = env.FREEBUFF_CLIENT_ID || "";
  const freebuff = freebuffClientId
    ? createFreebuffAuth({
        clientId: freebuffClientId,
        baseUrl: origin,
        ...(env.FREEBUFF_ISSUER ? { issuer: env.FREEBUFF_ISSUER } : {}),
        ...(allowInsecureLocalhost ? { allowInsecureLocalhost: true } : {}),
      })
    : null;

  const github = createGithubAuth({
    clientId: env.GITHUB_CLIENT_ID || "",
    clientSecret: env.GITHUB_CLIENT_SECRET || "",
    origin,
    redirectUri: env.GITHUB_REDIRECT_URI || `${origin}/auth/github/callback`,
    sessionSecret: env.SESSION_SECRET || "",
    ...(fetch ? { fetch } : {}),
  });

  const providers = { freebuff: Boolean(freebuff), github: github.configured };
  const configured = providers.freebuff || providers.github;

  async function linkedFor(store, account, current) {
    const linked =
      store && typeof store.linkedProviders === "function"
        ? await store.linkedProviders(account)
        : [];
    if (!linked.includes(current)) linked.unshift(current);
    return linked;
  }

  // Serves /auth/*: the provider routes, a shared session view, account
  // linking and unlinking, and sign-out for whichever provider the visitor used.
  async function auth(request, store) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path.startsWith("/auth/freebuff/")) {
      if (!freebuff) {
        return jsonWithCookies({ error: "Freebuff sign-in is not set up on this server." }, 503);
      }
      const response = await freebuff.handle(request);
      return response || jsonWithCookies({ error: "Not found" }, 404);
    }

    if (path.startsWith("/auth/github/")) {
      const response = await github.handle(request);
      return response || jsonWithCookies({ error: "Not found" }, 404);
    }

    if (path === "/auth/session" && request.method === "GET") {
      const base = {
        configured,
        providers,
        github: { redirectUri: github.redirectUri },
      };
      const githubRaw = await github.getUser(request);
      if (githubRaw) {
        const user = await resolveAccount(store, "github", githubRaw);
        return jsonWithCookies({
          ...base,
          provider: "github",
          linked: await linkedFor(store, user.sub, "github"),
          user,
        });
      }
      if (freebuff) {
        const { user: freebuffRaw, cookies } = await freebuff.authenticate(request);
        if (freebuffRaw) {
          const user = await resolveAccount(store, "freebuff", freebuffRaw);
          return jsonWithCookies(
            {
              ...base,
              provider: "freebuff",
              linked: await linkedFor(store, user.sub, "freebuff"),
              user,
            },
            200,
            cookies
          );
        }
        return jsonWithCookies(
          { ...base, provider: null, linked: [], user: null },
          200,
          cookies
        );
      }
      return jsonWithCookies({ ...base, provider: null, linked: [], user: null });
    }

    if (path === "/auth/link" && request.method === "POST") {
      if (!isSameOriginRequest(request, origin)) {
        return jsonWithCookies({ error: "This request must come from the workspace." }, 403);
      }
      if (!providers.github || !freebuff) {
        return jsonWithCookies(
          { error: "Both GitHub and Freebuff sign-in must be set up on this server." },
          503
        );
      }
      const githubRaw = await github.getUser(request);
      const freebuffResult = await freebuff.authenticate(request);
      const cookies = freebuffResult.cookies || [];
      if (!githubRaw || !freebuffResult.user) {
        return jsonWithCookies(
          { error: "Sign in with both GitHub and Freebuff first." },
          400,
          cookies
        );
      }
      const result = await linkProviderAccounts(store, githubRaw, freebuffResult.user);
      if (!result.ok) {
        return jsonWithCookies({ error: result.error }, result.status || 400, cookies);
      }
      return jsonWithCookies(
        { ok: true, account: result.account, linked: result.linked, already: Boolean(result.already) },
        200,
        cookies
      );
    }

    if (path === "/auth/unlink" && request.method === "POST") {
      if (!isSameOriginRequest(request, origin)) {
        return jsonWithCookies({ error: "This request must come from the workspace." }, 403);
      }
      if (!providers.github || !freebuff) {
        return jsonWithCookies(
          { error: "Both GitHub and Freebuff sign-in must be set up on this server." },
          503
        );
      }
      const body = await request.json().catch(() => null);
      const target = body && typeof body === "object" ? body.provider : null;
      if (target !== "github" && target !== "freebuff") {
        return jsonWithCookies({ error: "Choose GitHub or Freebuff to unlink." }, 400);
      }

      const cookies = [];
      let currentProvider = null;
      let currentUser = null;
      const githubRaw = await github.getUser(request);
      if (githubRaw) {
        currentProvider = "github";
        currentUser = githubRaw;
      } else {
        const freebuffResult = await freebuff.authenticate(request);
        cookies.push(...(freebuffResult.cookies || []));
        if (freebuffResult.user) {
          currentProvider = "freebuff";
          currentUser = freebuffResult.user;
        }
      }
      if (!currentUser) {
        return jsonWithCookies({ error: "Sign in first." }, 401, cookies);
      }

      const result = await unlinkProviderAccount(store, target, currentProvider, currentUser);
      if (!result.ok) {
        return jsonWithCookies({ error: result.error }, result.status || 400, cookies);
      }

      // Sign out of the provider that was unlinked, so this browser keeps
      // only the sign-in that owns the workspaces now.
      if (target === "github") {
        cookies.push(github.clearSession());
      } else {
        const signout = new URL(`${origin}/auth/freebuff/signout`);
        signout.searchParams.set("returnTo", "/");
        const response = await freebuff.handle(
          new Request(signout.href, { method: "POST", headers: request.headers })
        );
        if (response) cookies.push(...setCookiesOf(response));
      }

      const linked = await linkedFor(store, result.account, result.remaining);
      return jsonWithCookies(
        {
          ok: true,
          unlinked: result.unlinked,
          account: result.account,
          linked,
        },
        200,
        cookies
      );
    }

    if (path === "/auth/signout" && request.method === "POST") {
      if (!isSameOriginRequest(request, origin)) {
        return jsonWithCookies({ error: "This request must come from the workspace." }, 403);
      }
      let returnTo = url.searchParams.get("returnTo");
      const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
      if (!returnTo && type === "application/x-www-form-urlencoded") {
        const text = await request.text().catch(() => "");
        if (text.length <= 4096) returnTo = new URLSearchParams(text).get("returnTo");
      }
      const target = safeReturnTo(returnTo);
      const cookies = [github.clearSession()];
      let location = target;
      let status = 303;

      if (freebuff) {
        const signout = new URL(`${origin}/auth/freebuff/signout`);
        signout.searchParams.set("returnTo", target);
        const response = await freebuff.handle(
          new Request(signout.href, { method: "POST", headers: request.headers })
        );
        if (response) {
          if (response.status === 302 || response.status === 303) status = response.status;
          location = response.headers.get("location") || target;
          cookies.push(...setCookiesOf(response));
        }
      }

      const headers = new Headers({
        location,
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
      });
      for (const cookie of cookies) headers.append("set-cookie", cookie);
      return new Response(null, { status, headers });
    }

    return jsonWithCookies({ error: "Not found" }, 404);
  }

  // Guards /api/*: a GitHub session cookie wins, otherwise Freebuff runs
  // through its session refresh wrapper. Both resolve to one account id.
  async function api(request, handler, store) {
    const githubRaw = await github.getUser(request);
    if (githubRaw) {
      return handler(request, await resolveAccount(store, "github", githubRaw));
    }
    if (!freebuff) {
      if (configured) return jsonWithCookies({ error: "Sign in required" }, 401);
      return jsonWithCookies({ error: "Sign-in is not configured on this site." }, 503);
    }
    const handle = freebuff.wrap(async (inner) => {
      const raw = await freebuff.getUser(inner);
      if (!raw) return jsonWithCookies({ error: "Sign in required" }, 401);
      return handler(inner, await resolveAccount(store, "freebuff", raw));
    });
    return handle(request);
  }

  return {
    configured,
    providers,
    githubRedirectUri: github.redirectUri,
    auth,
    api,
  };
}
