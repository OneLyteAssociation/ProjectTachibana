// Client helpers for the shared workspace. The server owns the files.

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

export type WorkspaceState = {
  workspace: string;
  files: Record<string, string>;
  presence: PresenceRow[];
  you: Me;
};

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return response;
}

export async function loadState(): Promise<WorkspaceState | null> {
  const response = await fetch("/api/state", { cache: "no-store" });
  if (!response.ok) return null;
  return (await response.json()) as WorkspaceState;
}

export function saveFile(path: string, content: string) {
  return post("/api/file", { path, content });
}

export function createFile(path: string) {
  return post("/api/file/create", { path });
}

export function reportPresence(
  file: string,
  line: number,
  status: "editing" | "viewing" | "idle"
) {
  return post("/api/presence", { file, line, status });
}
