// Local dev server: Vite in middleware mode, Freebuff sign-in,
// and the shared workspace API. The deployed build runs worker/index.js.
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { createServer as createViteServer } from "vite";
import { createFreebuffAuth } from "@freebuff/auth";
import { createApi, json } from "./app.js";
import { nodeStore } from "./store-node.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 3000);
const previewHost = process.env.PREVIEW_HOST;
const origin =
  process.env.APP_ORIGIN ||
  (previewHost ? `https://${previewHost}` : `http://localhost:${port}`);
const clientId = process.env.FREEBUFF_CLIENT_ID || "";
const issuer = process.env.FREEBUFF_ISSUER || "";
const insecure =
  origin.startsWith("http://localhost") || origin.startsWith("http://127.0.0.1");

const auth = clientId
  ? createFreebuffAuth({
      clientId,
      baseUrl: origin,
      ...(issuer ? { issuer } : {}),
      allowInsecureLocalhost: insecure,
    })
  : null;

const store = await nodeStore(path.join(root, "data"));
const api = createApi({ store, origin });

const cached = auth
  ? auth.wrap(async (request) => {
      const user = await auth.getUser(request);
      if (!user) return json({ error: "Sign in required" }, 401);
      return api(request, user);
    })
  : null;

async function route(request) {
  const url = new URL(request.url);
  if (!auth) {
    if (url.pathname === "/auth/freebuff/session") {
      return json({ user: null, configured: false });
    }
    return json({ error: "Sign-in is not configured. Set FREEBUFF_CLIENT_ID." }, 503);
  }
  if (!url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
  return cached(request);
}

/* ── node <-> fetch ──────────────────────────────────────────────────── */

function toRequest(req) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((item) => headers.append(key, item));
    else headers.set(key, value);
  }
  const method = req.method || "GET";
  const init = { method, headers };
  if (method !== "GET" && method !== "HEAD") {
    init.body = Readable.toWeb(req);
    init.duplex = "half";
  }
  return new Request(origin + req.url, init);
}

async function send(res, response) {
  res.statusCode = response.status;
  if (response.statusText) res.statusMessage = response.statusText;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    res.setHeader(key, value);
  });
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  if (cookies.length > 0) res.setHeader("set-cookie", cookies);
  if (!response.body) {
    res.end();
    return;
  }
  const source = Readable.fromWeb(response.body);
  source.on("error", () => res.destroy());
  res.on("close", () => source.destroy());
  source.pipe(res);
}

/* ── boot ────────────────────────────────────────────────────────────── */

const server = http.createServer();

const vite = await createViteServer({
  root,
  appType: "spa",
  server: { middlewareMode: true, hmr: { server } },
});

server.on("request", async (req, res) => {
  const pathname = (req.url || "/").split("?")[0];
  const isApi = pathname.startsWith("/api/") || pathname.startsWith("/auth/freebuff");

  if (!isApi) {
    vite.middlewares(req, res, () => {
      res.statusCode = 404;
      res.end("Not found");
    });
    return;
  }

  try {
    const response = await route(toRequest(req));
    await send(res, response);
  } catch (error) {
    console.error("[server]", error.message);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("content-type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify({ error: "Server error" }));
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`[tachibana] ${origin}`);
  console.log(`[tachibana] listening on http://0.0.0.0:${port}`);
  if (!auth) console.log("[tachibana] sign-in disabled: FREEBUFF_CLIENT_ID is not set");
});
