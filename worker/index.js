// Deployed entry point for Freebuff Sites.
// Sign-in runs on /auth/* (GitHub OAuth and Freebuff), the workspace API on
// /api/*, and every other request goes to the built static files.
import { createSiteAuth } from "../server/auth.js";
import { createApi } from "../server/app.js";
import { d1Store } from "./store.js";

const sites = new Map();

function siteFor(env, origin) {
  const key = [
    env.FREEBUFF_CLIENT_ID || "",
    env.FREEBUFF_ISSUER || "",
    env.GITHUB_CLIENT_ID || "",
    env.GITHUB_CLIENT_SECRET || "",
    env.GITHUB_REDIRECT_URI || "",
    env.SESSION_SECRET || "",
    origin,
  ].join("|");
  let site = sites.get(key);
  if (!site) {
    site = createSiteAuth({ env, origin });
    sites.set(key, site);
  }
  return site;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi =
      url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/");

    if (!isApi) return env.ASSETS.fetch(request);

    const origin = env.APP_ORIGIN || url.origin;
    const site = siteFor(env, origin);
    const store = d1Store(env.DB);
    const api = createApi({ store, origin });

    if (url.pathname.startsWith("/api/")) return site.api(request, api, store);
    return site.auth(request, store);
  },
};
