// Sign in with GitHub (OAuth 2.0 authorization code flow) and a signed
// session cookie. Uses Web APIs only, so the local Node server and the
// deployed Worker share this module.

import { safeReturnTo } from "@freebuff/auth";

const AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const TOKEN_URL = "https://github.com/login/oauth/access_token";
const USER_URL = "https://api.github.com/user";
const EMAILS_URL = "https://api.github.com/user/emails";
const SESSION_COOKIE = "tachibana_session";
const STATE_COOKIE = "tachibana_github_state";
const AUTH_PATH = "/auth/github";
const SESSION_TTL = 30 * 86_400;
const STATE_TTL = 600;

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function encodeText(text) {
  return base64url(new TextEncoder().encode(text));
}

function decodeText(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function randomToken() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

async function sign(data, key) {
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return base64url(new Uint8Array(signature));
}

function sameText(left, right) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

/** Ambiguous (duplicated) cookies read as absent: fail closed. */
function readCookie(header, name) {
  const values = (header ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
  if (values.length !== 1) return null;
  const value = values[0].slice(name.length + 1);
  return value && value.length <= 4000 ? value : null;
}

function cookieFor(name, value, { maxAge, path = "/", secure }) {
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${
    secure ? "; Secure" : ""
  }`;
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}

function redirect(location, cookies = []) {
  const headers = new Headers({
    location,
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
  });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

function problem(status, message, cookies = []) {
  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  const body = `<!doctype html><meta charset="utf-8"><title>Sign in</title><body style="font-family:system-ui,sans-serif;padding:40px;line-height:1.5"><p>${message}</p><p><a href="/">Back to Project Tachibana</a></p></body>`;
  return new Response(body, { status, headers });
}

function githubHeaders(token) {
  return {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${token}`,
    "user-agent": "project-tachibana",
    "x-github-api-version": "2022-11-28",
  };
}

export function createGithubAuth({
  clientId = "",
  clientSecret = "",
  origin = "",
  redirectUri = "",
  sessionSecret = "",
  fetch: fetcher = (...args) => fetch(...args),
  now = () => Date.now(),
} = {}) {
  const configured = Boolean(clientId && clientSecret);
  const secure = origin.startsWith("https://");
  const callbackUrl = redirectUri || `${origin}/auth/github/callback`;
  const keySecret = sessionSecret || (clientSecret ? `tachibana-session:${clientSecret}` : "");
  let keyPromise = null;

  const key = () => {
    if (!keyPromise) keyPromise = hmacKey(keySecret);
    return keyPromise;
  };

  const stateCookie = (value, maxAge = STATE_TTL) =>
    cookieFor(STATE_COOKIE, value, { maxAge, path: AUTH_PATH, secure });

  async function getUser(request) {
    if (!configured) return null;
    const raw = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
    if (!raw) return null;
    const dot = raw.lastIndexOf(".");
    if (dot <= 0) return null;
    const data = raw.slice(0, dot);
    const signature = raw.slice(dot + 1);
    if (!sameText(signature, await sign(data, await key()))) return null;
    try {
      const payload = JSON.parse(decodeText(data));
      if (!payload || typeof payload.sub !== "string" || typeof payload.exp !== "number") {
        return null;
      }
      if (payload.exp <= Math.floor(now() / 1000)) return null;
      const user = { sub: payload.sub };
      if (typeof payload.name === "string" && payload.name) user.name = payload.name;
      if (typeof payload.email === "string" && payload.email) user.email = payload.email;
      if (typeof payload.picture === "string" && payload.picture) user.picture = payload.picture;
      return user;
    } catch {
      return null;
    }
  }

  function signIn(url) {
    if (!configured) {
      return json({ error: "GitHub sign-in is not set up on this server." }, 503);
    }
    const state = randomToken();
    const transaction = encodeText(
      JSON.stringify({ s: state, r: safeReturnTo(url.searchParams.get("returnTo")) })
    );
    const target = new URL(AUTHORIZE_URL);
    target.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      scope: "read:user user:email",
      state,
      allow_signup: "true",
    }).toString();
    return redirect(target.href, [stateCookie(transaction)]);
  }

  async function callback(request, url) {
    const params = url.searchParams;
    const clearState = stateCookie("", 0);
    const fail = (status, message) => problem(status, message, [clearState]);
    if (!configured) return fail(503, "GitHub sign-in is not set up on this server.");

    const state = params.get("state") ?? "";
    if (
      !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      [...params.keys()].some((name) => params.getAll(name).length > 1)
    ) {
      return fail(400, "This sign-in link is invalid. Please sign in again.");
    }

    let returnTo = null;
    const raw = readCookie(request.headers.get("cookie"), STATE_COOKIE);
    if (raw) {
      try {
        const decoded = JSON.parse(decodeText(raw));
        if (decoded && typeof decoded.s === "string" && sameText(decoded.s, state)) {
          returnTo = safeReturnTo(typeof decoded.r === "string" ? decoded.r : "/");
        }
      } catch {
        // Treat a broken cookie like a missing one.
      }
    }
    if (returnTo === null) {
      return fail(
        400,
        "This sign-in expired or was started in another browser. Please sign in again."
      );
    }

    const error = params.get("error");
    if (error) {
      if (error === "access_denied") return redirect(returnTo, [clearState]);
      return fail(400, "GitHub sign-in did not complete. Please try again.");
    }

    const code = params.get("code");
    if (!code || code.length > 512) {
      return fail(400, "This sign-in link is invalid. Please sign in again.");
    }

    let accessToken;
    try {
      const response = await fetcher(TOKEN_URL, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
          "user-agent": "project-tachibana",
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: callbackUrl,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || typeof body?.access_token !== "string") {
        return fail(400, "GitHub sign-in did not complete. Please try again.");
      }
      accessToken = body.access_token;
    } catch {
      return fail(502, "GitHub did not answer. Please try again.");
    }

    let profile;
    try {
      const response = await fetcher(USER_URL, { headers: githubHeaders(accessToken) });
      if (!response.ok) return fail(502, "GitHub did not answer. Please try again.");
      profile = await response.json();
    } catch {
      return fail(502, "GitHub did not answer. Please try again.");
    }
    if (
      !profile ||
      (typeof profile.id !== "number" && typeof profile.id !== "string") ||
      typeof profile.login !== "string"
    ) {
      return fail(502, "GitHub did not send a profile. Please try again.");
    }

    let email = typeof profile.email === "string" && profile.email ? profile.email : "";
    if (!email) {
      try {
        const response = await fetcher(EMAILS_URL, { headers: githubHeaders(accessToken) });
        if (response.ok) {
          const rows = await response.json();
          if (Array.isArray(rows)) {
            const pick =
              rows.find((row) => row && row.primary && row.verified && typeof row.email === "string") ||
              rows.find((row) => row && row.verified && typeof row.email === "string") ||
              rows.find((row) => row && typeof row.email === "string");
            if (pick) email = pick.email;
          }
        }
      } catch {
        // Email is optional.
      }
    }

    const user = {
      sub: `github:${profile.id}`,
      name: (typeof profile.name === "string" && profile.name.trim()) || profile.login,
      email,
      picture: typeof profile.avatar_url === "string" ? profile.avatar_url : "",
    };
    const nowSeconds = Math.floor(now() / 1000);
    const payload = { ...user, iat: nowSeconds, exp: nowSeconds + SESSION_TTL };
    const data = encodeText(JSON.stringify(payload));
    const token = `${data}.${await sign(data, await key())}`;
    const session = cookieFor(SESSION_COOKIE, token, { maxAge: SESSION_TTL, secure });
    return redirect(returnTo, [stateCookie("", 0), session]);
  }

  async function handle(request) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(`${AUTH_PATH}/`)) return null;
    const route = url.pathname.slice(AUTH_PATH.length);
    if (route === "/signin" && request.method === "GET") return signIn(url);
    if (route === "/callback" && request.method === "GET") return callback(request, url);
    if (route === "/session" && request.method === "GET") {
      return json({ user: await getUser(request), configured, redirectUri: callbackUrl });
    }
    return null;
  }

  return {
    configured,
    redirectUri: callbackUrl,
    handle,
    getUser,
    clearSession: () => cookieFor(SESSION_COOKIE, "", { maxAge: 0, secure }),
  };
}
