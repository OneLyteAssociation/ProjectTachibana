// Client helpers for workspaces. The server owns the files.

export type PresenceRow = {
  id: string;
  name: string;
  initials: string;
  color: string;
  file: string;
  line: number;
  status: "editing" | "viewing" | "idle";
  isYou?: boolean;
};

export type Me = {
  id: string;
  name: string;
  email: string;
  picture: string;
  initials: string;
  color: string;
};

export type WorkspaceSummary = {
  id: string;
  name: string;
  owner: string | null;
  role: "owner" | "member";
  files: number;
  members: number;
  createdAt: number;
  updatedAt: number;
};

export type WorkspaceInfo = {
  id: string;
  name: string;
  owner: string | null;
  role: "owner" | "member";
  createdAt: number;
  updatedAt: number;
};

export type Member = { sub: string; name: string; role: string };

export type SignInProvider = "github" | "freebuff";
export type SignInProviders = { freebuff: boolean; github: boolean };

export type LinkOutcome =
  | { ok: true; linked: SignInProvider[] }
  | { ok: false; error: string };

export type UnlinkOutcome =
  | { ok: true; linked: SignInProvider[] }
  | { ok: false; error: string };

// Join the GitHub and Freebuff sign-ins that are both present in this browser.
export async function linkAccounts(): Promise<LinkOutcome> {
  try {
    const response = await post("/auth/link", {});
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        error:
          typeof data?.error === "string" && data.error
            ? data.error
            : "Could not link the accounts.",
      };
    }
    return {
      ok: true,
      linked: Array.isArray(data.linked)
        ? data.linked.filter(
            (item: unknown): item is SignInProvider =>
              item === "github" || item === "freebuff"
          )
        : [],
    };
  } catch {
    return { ok: false, error: "The server did not answer." };
  }
}

// Remove one sign-in from a linked account. The other sign-in keeps the workspaces.
export async function unlinkAccount(provider: SignInProvider): Promise<UnlinkOutcome> {
  try {
    const response = await post("/auth/unlink", { provider });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) {
      return {
        ok: false,
        error:
          typeof data?.error === "string" && data.error
            ? data.error
            : "Could not unlink the account.",
      };
    }
    return {
      ok: true,
      linked: Array.isArray(data.linked)
        ? data.linked.filter(
            (item: unknown): item is SignInProvider =>
              item === "github" || item === "freebuff"
          )
        : [],
    };
  } catch {
    return { ok: false, error: "The server did not answer." };
  }
}

// Same palette as the server, so an avatar keeps its color when the
// workspace state has not arrived yet.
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

export function meFromSession(user: {
  sub: string;
  name?: string;
  email?: string;
  picture?: string;
}): Me {
  const name = (user.name || user.email?.split("@")[0] || "Guest").trim();
  const parts = name.split(/\s+/).filter(Boolean);
  const initials =
    parts.length === 0
      ? "?"
      : parts.length === 1
        ? parts[0].slice(0, 2).toUpperCase()
        : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  let hash = 0;
  for (const char of user.sub) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  return {
    id: user.sub,
    name,
    email: user.email || "",
    picture: user.picture || "",
    initials,
    color: COLORS[hash % COLORS.length],
  };
}

export type WorkspaceState = {
  workspace: WorkspaceInfo;
  members: Member[];
  files: Record<string, string>;
  // Paths of the PNG and JPEG files. Their bytes load from assetUrl().
  assets?: string[];
  presence: PresenceRow[];
  you: Me;
};

async function post(path: string, body: unknown) {
  return fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function loadWorkspaces(): Promise<{
  you: Me;
  workspaces: WorkspaceSummary[];
} | null> {
  const response = await fetch("/api/workspaces", { cache: "no-store" });
  if (!response.ok) return null;
  return (await response.json()) as { you: Me; workspaces: WorkspaceSummary[] };
}

export async function loadState(id: string): Promise<WorkspaceState | null> {
  const response = await fetch(`/api/state?workspace=${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
  if (!response.ok) return null;
  return (await response.json()) as WorkspaceState;
}

export async function createWorkspace(
  name: string
): Promise<{ ok: true; workspace: WorkspaceSummary } | { ok: false; error: string }> {
  try {
    const response = await post("/api/workspaces", { name });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.workspace) {
      const message =
        response.status === 400
          ? "Use a name of 1 to 60 characters."
          : "The server refused the workspace.";
      return { ok: false, error: message };
    }
    return { ok: true, workspace: data.workspace as WorkspaceSummary };
  } catch {
    return { ok: false, error: "The server did not answer." };
  }
}

export type CloneOutcome =
  | { ok: true; workspace: WorkspaceSummary; repo: string; skipped: number }
  | { ok: false; error: string };

export async function cloneRepository(url: string): Promise<CloneOutcome> {
  try {
    const response = await post("/api/clone", { url });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.workspace) {
      const message =
        typeof data?.error === "string" && data.error
          ? data.error
          : "The server refused the clone.";
      return { ok: false, error: message };
    }
    return {
      ok: true,
      workspace: data.workspace as WorkspaceSummary,
      repo: typeof data.repo === "string" ? data.repo : url,
      skipped: Number(data.skipped) || 0,
    };
  } catch {
    return { ok: false, error: "The server did not answer." };
  }
}

export function saveFile(workspace: string, path: string, content: string) {
  return post("/api/file", { workspace, path, content });
}

// The page is closing: the browser must finish this after the tab is gone.
export function saveFileKeepalive(workspace: string, path: string, content: string) {
  return fetch("/api/file", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ workspace, path, content }),
    keepalive: true,
  });
}

export function createFile(workspace: string, path: string) {
  return post("/api/file/create", { workspace, path });
}

export function reportPresence(
  workspace: string,
  file: string,
  line: number,
  status: "editing" | "viewing" | "idle"
) {
  return post("/api/presence", { workspace, file, line, status });
}

// Same-origin URL for one image file in a workspace. The workspace state keeps
// only the path, so the picture arrives when something shows it.
export function assetUrl(workspace: string, path: string): string {
  return `/api/asset?workspace=${encodeURIComponent(workspace)}&path=${encodeURIComponent(path)}`;
}
