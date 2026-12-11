// Deployed entry point for Freebuff Sites.
// Sign-in runs on /auth/freebuff/*, the workspace API on /api/*,
// and every other request goes to the built static files.
import { createFreebuffAuth } from "@freebuff/auth";
import { createApi, json } from "../server/app.js";
import { d1Store } from "./store.js";

const auths = new Map();

function authFor(env, origin) {
  const key = `${env.FREEBUFF_CLIENT_ID}|${origin}`;
  let auth = auths.get(key);
  if (!auth) {
    auth = createFreebuffAuth({
      clientId: env.FREEBUFF_CLIENT_ID,
      baseUrl: origin,
      ...(env.FREEBUFF_ISSUER ? { issuer: env.FREEBUFF_ISSUER } : {}),
    });
    auths.set(key, auth);
  }
  return auth;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi =
      url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/freebuff");

    if (!isApi) return env.ASSETS.fetch(request);

    if (!env.FREEBUFF_CLIENT_ID) {
      return json({ error: "Sign-in is not configured on this site." }, 503);
    }

    const origin = env.APP_ORIGIN || url.origin;
    const auth = authFor(env, origin);
    const api = createApi({ store: d1Store(env.DB), origin });

    const handle = auth.wrap(async (inner) => {
      const user = await auth.getUser(inner);
      if (!user) return json({ error: "Sign in required" }, 401);
      return api(inner, user);
    });

    return handle(request);
  },
};
