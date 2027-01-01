// The workspace API. Both the local Node server and the deployed Worker
// use this module; only the store behind it differs.
import { isSameOriginRequest } from "@freebuff/auth";
import { fetchRepoFiles, parseRepo } from "./clone.js";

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

const MAX_NAME = 60;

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

// Image files come from cloned repositories, so their names can hold any
// printable text. The path must still stay inside the workspace.
function cleanAssetPath(value) {
  if (typeof value !== "string") return null;
  if (!value || value.length > 200 || value.startsWith("/") || value.includes("\\")) {
    return null;
  }
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  const parts = value.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part === ".git")) {
    return null;
  }
  return value;
}

// Only these image types leave the server, each with a fixed type header.
const IMAGE_MIME = new Set(["image/png", "image/jpeg"]);

function bytesFromBase64(data) {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function cleanName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > MAX_NAME) return null;
  if (/[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

function newWorkspaceId(name) {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "workspace";
  const tail = crypto.randomUUID().replace(/-/g, "").slice(0, 5);
  return `${slug}-${tail}`;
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
 *   listWorkspaces(sub): Promise<Array<{id, name, owner, files, members}>>,
 *   getWorkspace(id): Promise<{id, name, owner, createdAt, updatedAt} | null>,
 *   createWorkspace({ id, name, owner, ownerName }): Promise<void>,
 *   ensureMember(id, user): Promise<void>,
 *   members(id): Promise<Array<{ sub, name, role }>>,
 *   files(id): Promise<Record<string, string>>,
 *   putFile(id, path, content): Promise<void>,
 *   putFiles(id, entries): Promise<void>,
 *   createFile(id, path): Promise<boolean>,
 *   presence(id): Promise<Array<{sub, name, file, line, status}>>,
 *   touch(id, user, patch): Promise<void>,
 *   accountOf(provider, providerSub): Promise<string>,
 *   linkedProviders(account): Promise<Array<"github" | "freebuff">>,
 *   accountIdentities(account): Promise<Array<{provider, providerSub}>>,
 *   linkIdentity(provider, providerSub, account): Promise<boolean>,
 *   unlinkAccount(account): Promise<void>,
 *   mergeAccounts(from, to): Promise<void>
 * }
 */
export function createApi({ store, origin }) {
  return async function handle(request, user) {
    const url = new URL(request.url);
    const route = url.pathname;
    const me = meOf(user);

    if (route === "/api/workspaces" && request.method === "GET") {
      const workspaces = await store.listWorkspaces(user.sub);
      return json({ you: me, workspaces });
    }

    if (route === "/api/state" && request.method === "GET") {
      const id = url.searchParams.get("workspace") || "";
      const workspace = await store.getWorkspace(id);
      if (!workspace) {
        return json({ error: "That workspace does not exist." }, 404);
      }
      await store.ensureMember(id, user);
      const [files, assets, rows, members] = await Promise.all([
        store.files(id),
        store.assets(id),
        store.presence(id),
        store.members(id),
      ]);
      return json({
        workspace: {
          id: workspace.id,
          name: workspace.name,
          owner: workspace.owner,
          role: workspace.owner === user.sub ? "owner" : "member",
          createdAt: workspace.createdAt,
          updatedAt: workspace.updatedAt,
        },
        members,
        files,
        assets,
        presence: rows.map(decorate),
        you: me,
      });
    }

    // One image file from a workspace. The workspace state holds only the
    // image paths, so polling stays small and each picture loads on its own.
    if (route === "/api/asset" && request.method === "GET") {
      const id = url.searchParams.get("workspace") || "";
      const workspace = await store.getWorkspace(id);
      if (!workspace) {
        return json({ error: "That workspace does not exist." }, 404);
      }
      await store.ensureMember(id, user);
      const path = cleanAssetPath(url.searchParams.get("path"));
      if (!path) return json({ error: "Bad image path" }, 400);
      const asset = await store.asset(id, path);
      if (!asset || !IMAGE_MIME.has(asset.mime)) {
        return json({ error: "Image not found" }, 404);
      }
      let bytes;
      try {
        bytes = bytesFromBase64(asset.data);
      } catch {
        return json({ error: "Image not found" }, 404);
      }
      return new Response(bytes, {
        status: 200,
        headers: {
          "content-type": asset.mime,
          "content-length": String(bytes.byteLength),
          "cache-control": "private, max-age=3600",
          "x-content-type-options": "nosniff",
          "cross-origin-resource-policy": "same-origin",
        },
      });
    }

    if (request.method !== "POST") return json({ error: "Not found" }, 404);

    if (!isSameOriginRequest(request, origin)) {
      return json({ error: "This request must come from the workspace." }, 403);
    }

    const body = await readBody(request);
    if (!body) return json({ error: "Bad request body" }, 400);

    if (route === "/api/workspaces") {
      const name = cleanName(body.name);
      if (!name) {
        return json(
          { error: "Use a name of 1 to 60 characters." },
          400
        );
      }
      const id = newWorkspaceId(name);
      const now = Date.now();
      await store.createWorkspace({
        id,
        name,
        owner: user.sub,
        ownerName: displayName(user),
      });
      return json(
        {
          workspace: {
            id,
            name,
            owner: user.sub,
            role: "owner",
            files: 0,
            members: 1,
            createdAt: now,
            updatedAt: now,
          },
        },
        201
      );
    }

    if (route === "/api/clone") {
      const repo = parseRepo(body.url);
      if (!repo) {
        return json(
          { error: "Use a GitHub link like https://github.com/owner/repo." },
          400
        );
      }
      const name =
        body.name === undefined || body.name === null || body.name === ""
          ? repo.repo.slice(0, MAX_NAME)
          : cleanName(body.name);
      if (!name) {
        return json({ error: "Use a name of 1 to 60 characters." }, 400);
      }
      const result = await fetchRepoFiles(repo);
      if (!result.ok) return json({ error: result.error }, result.status);
      const id = newWorkspaceId(name);
      const now = Date.now();
      await store.createWorkspace({
        id,
        name,
        owner: user.sub,
        ownerName: displayName(user),
      });
      await store.putFiles(id, result.files);
      await store.putAssets(id, result.assets);
      return json(
        {
          workspace: {
            id,
            name,
            owner: user.sub,
            role: "owner",
            files: result.files.length + result.assets.length,
            members: 1,
            createdAt: now,
            updatedAt: now,
          },
          repo: repo.slug,
          skipped: result.skipped,
        },
        201
      );
    }

    const workspaceId = typeof body.workspace === "string" ? body.workspace : "";
    const workspace = await store.getWorkspace(workspaceId);
    if (!workspace) {
      return json({ error: "That workspace does not exist." }, 404);
    }
    await store.ensureMember(workspaceId, user);

    if (route === "/api/file") {
      const target = cleanPath(body.path);
      if (!target || typeof body.content !== "string") {
        return json({ error: "Bad file path" }, 400);
      }
      if (body.content.length > 500_000) {
        return json({ error: "File is too large" }, 413);
      }
      await store.putFile(workspaceId, target, body.content);
      return json({ ok: true });
    }

    if (route === "/api/file/create") {
      const target = cleanPath(body.path);
      if (!target) return json({ error: "Use a name like src/hello.ts" }, 400);
      const created = await store.createFile(workspaceId, target);
      if (!created) return json({ error: "That file exists" }, 409);
      return json({ ok: true, path: target });
    }

    if (route === "/api/presence") {
      const line = Number(body.line);
      await store.touch(workspaceId, user, {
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
