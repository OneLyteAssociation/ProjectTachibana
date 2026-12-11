// Local store for `npm run dev`. The deployed Worker uses D1 instead.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const PRESENCE_TTL = 90000;
const LEGACY_ID = "tachibana-web";

export async function nodeStore(dataDir) {
  const storeFile = path.join(dataDir, "workspaces.json");
  const legacyFile = path.join(dataDir, "workspace.json");

  let workspaces = [];
  try {
    const raw = JSON.parse(await readFile(storeFile, "utf8"));
    if (Array.isArray(raw?.workspaces)) workspaces = raw.workspaces;
  } catch {
    // No workspaces yet.
  }

  // The old single workspace becomes a shared workspace, so local files
  // made before this change stay reachable.
  if (workspaces.length === 0) {
    try {
      const old = JSON.parse(await readFile(legacyFile, "utf8"));
      if (old && typeof old.files === "object" && old.files) {
        const now = Date.now();
        workspaces = [
          {
            id: LEGACY_ID,
            name: LEGACY_ID,
            owner: null,
            createdAt: now,
            updatedAt: now,
            files: { ...old.files },
            members: [],
          },
        ];
      }
    } catch {
      // Nothing to migrate.
    }
  }

  const people = new Map();

  let saveTimer = null;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await mkdir(dataDir, { recursive: true });
        await writeFile(storeFile, JSON.stringify({ workspaces }, null, 2));
      } catch (error) {
        console.error("[workspaces] could not save:", error.message);
      }
    }, 200);
  };

  const find = (id) => workspaces.find((workspace) => workspace.id === id) || null;

  const summaryOf = (workspace, sub) => ({
    id: workspace.id,
    name: workspace.name,
    owner: workspace.owner ?? null,
    role: workspace.owner === sub ? "owner" : "member",
    files: Object.keys(workspace.files).length,
    members: workspace.members.length,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
  });

  return {
    async listWorkspaces(sub) {
      return workspaces
        .filter(
          (workspace) =>
            workspace.owner === null ||
            workspace.owner === sub ||
            workspace.members.some((member) => member.sub === sub)
        )
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 60)
        .map((workspace) => summaryOf(workspace, sub));
    },

    async getWorkspace(id) {
      const workspace = find(id);
      if (!workspace) return null;
      return {
        id: workspace.id,
        name: workspace.name,
        owner: workspace.owner ?? null,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
      };
    },

    async createWorkspace({ id, name, owner, ownerName }) {
      const now = Date.now();
      workspaces = workspaces.filter((workspace) => workspace.id !== id);
      workspaces.push({
        id,
        name,
        owner,
        createdAt: now,
        updatedAt: now,
        files: {},
        members: [{ sub: owner, name: ownerName || "Owner", role: "owner" }],
      });
      persist();
    },

    async ensureMember(id, user) {
      const workspace = find(id);
      if (!workspace) return;
      if (workspace.members.some((member) => member.sub === user.sub)) return;
      workspace.members.push({
        sub: user.sub,
        name: user.name || user.email || "Guest",
        role: "member",
      });
      persist();
    },

    async members(id) {
      const workspace = find(id);
      if (!workspace) return [];
      return workspace.members.map((member) => ({ ...member }));
    },

    async files(id) {
      const workspace = find(id);
      return workspace ? { ...workspace.files } : {};
    },

    async putFile(id, target, content) {
      const workspace = find(id);
      if (!workspace) return;
      workspace.files[target] = content;
      workspace.updatedAt = Date.now();
      persist();
    },

    async createFile(id, target) {
      const workspace = find(id);
      if (!workspace) return false;
      if (Object.hasOwn(workspace.files, target)) return false;
      workspace.files[target] = "";
      workspace.updatedAt = Date.now();
      persist();
      return true;
    },

    async presence(id) {
      const cutoff = Date.now() - PRESENCE_TTL;
      return [...people.entries()]
        .filter(([key, person]) => key.startsWith(`${id}|`) && person.seen >= cutoff)
        .map(([, person]) => ({ ...person }));
    },

    async touch(id, user, patch) {
      const key = `${id}|${user.sub}`;
      const cutoff = Date.now() - PRESENCE_TTL;
      for (const [stored, person] of people) {
        if (person.seen < cutoff) people.delete(stored);
      }
      const current = people.get(key) || {
        sub: user.sub,
        name: user.name || user.email || "Guest",
        file: "",
        line: 1,
        status: "viewing",
      };
      people.set(key, { ...current, ...patch, seen: Date.now() });
    },
  };
}
