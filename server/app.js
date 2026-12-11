// The workspace API. Both the local Node server and the deployed Worker
// use this module; only the store behind it differs.
import { isSameOriginRequest } from "@freebuff/auth";

export const workspaceName = "tachibana-web";

const COLORS = [
  "#4ec9b0",
  "#c586c0",
  "#6cb6ff",
  "#e8d66b",
  "#ff8f6b",
  "#8fd16a",
  "#d2a8ff",
  "#7ee787",
];

export const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });

function colorFor(sub) {
  let hash = 0;
  for (const char of sub) hash = (hash * 31 + char.codePointAt(0)) % 9973;
  return COLORS[hash % COLORS.length];
}

function initialsOf(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function displayName(user) {
  if (user.name && user.name.trim()) return user.name.trim();
  if (user.email) return user.email.split("@")[0];
  return "Guest";
}

export function meOf(user) {
  const name = displayName(user);
  return {
    id: user.sub,
    name,
    email: user.email || "",
    picture: user.picture || "",
    initials: initialsOf(name),
    color: colorFor(user.sub),
  };
}

function decorate(row) {
  return {
    id: row.sub,
    name: row.name,
    initials: initialsOf(row.name),
    color: colorFor(row.sub),
    file: row.file || "",
    line: Number(row.line) || 1,
    status: ["editing", "viewing", "idle"].includes(row.status)
      ? row.status
      : "viewing",
  };
}

export function cleanPath(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/^\/+/, "");
  if (!trimmed || trimmed.length > 200) return null;
  if (!/^[\w@.\-/ ]+$/.test(trimmed)) return null;
  const parts = trimmed.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return null;
  return trimmed;
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > 1_000_000) return null;
  try {
    const value = JSON.parse(text || "{}");
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/**
 * store: {
 *   files(): Promise<Record<string, string>>,
 *   putFile(path, content): Promise<void>,
 *   createFile(path): Promise<boolean>,
 *   presence(): Promise<Array<{sub, name, file, line, status}>>,
 *   touch(user, patch): Promise<void>
 * }
 */
export function createApi({ store, origin }) {
  return async function handle(request, user) {
    const url = new URL(request.url);
    const route = url.pathname;

    if (route === "/api/state" && request.method === "GET") {
      const [files, rows] = await Promise.all([store.files(), store.presence()]);
      return json({
        workspace: workspaceName,
        files,
        presence: rows.map(decorate),
        you: meOf(user),
      });
    }

    if (request.method !== "POST") return json({ error: "Not found" }, 404);

    if (!isSameOriginRequest(request, origin)) {
      return json({ error: "This request must come from the workspace." }, 403);
    }

    const body = await readBody(request);
    if (!body) return json({ error: "Bad request body" }, 400);

    if (route === "/api/file") {
      const target = cleanPath(body.path);
      if (!target || typeof body.content !== "string") {
        return json({ error: "Bad file path" }, 400);
      }
      if (body.content.length > 500_000) {
        return json({ error: "File is too large" }, 413);
      }
      await store.putFile(target, body.content);
      return json({ ok: true });
    }

    if (route === "/api/file/create") {
      const target = cleanPath(body.path);
      if (!target) return json({ error: "Use a name like src/hello.ts" }, 400);
      const created = await store.createFile(target);
      if (!created) return json({ error: "That file exists" }, 409);
      return json({ ok: true, path: target });
    }

    if (route === "/api/presence") {
      const line = Number(body.line);
      await store.touch(user, {
        name: displayName(user),
        file: typeof body.file === "string" ? body.file : "",
        line: Number.isFinite(line) ? Math.max(1, Math.round(line)) : 1,
        status: ["editing", "viewing", "idle"].includes(body.status)
          ? body.status
          : "viewing",
      });
      return json({ ok: true });
    }

    return json({ error: "Not found" }, 404);
  };
}
