// Local store for `npm run dev`. The deployed Worker uses D1 instead.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export async function nodeStore(dataDir) {
  const storeFile = path.join(dataDir, "workspace.json");

  let files = {};
  try {
    const raw = JSON.parse(await readFile(storeFile, "utf8"));
    if (raw && typeof raw.files === "object" && raw.files) files = raw.files;
  } catch {
    // No saved workspace yet: the first person lands in an empty workspace.
  }

  let saveTimer = null;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await mkdir(dataDir, { recursive: true });
        await writeFile(storeFile, JSON.stringify({ files }, null, 2));
      } catch (error) {
        console.error("[workspace] could not save:", error.message);
      }
    }, 200);
  };

  const people = new Map();

  return {
    async files() {
      return { ...files };
    },
    async putFile(target, content) {
      files[target] = content;
      persist();
    },
    async createFile(target) {
      if (Object.hasOwn(files, target)) return false;
      files[target] = "";
      persist();
      return true;
    },
    async presence() {
      const cutoff = Date.now() - 90000;
      return [...people.values()]
        .filter((person) => person.seen >= cutoff)
        .map((person) => ({ ...person }));
    },
    async touch(user, patch) {
      const cutoff = Date.now() - 90000;
      for (const [sub, person] of people) {
        if (person.seen < cutoff) people.delete(sub);
      }
      const current = people.get(user.sub) || {
        sub: user.sub,
        name: user.name || user.email || "Guest",
        file: "",
        line: 1,
        status: "viewing",
      };
      people.set(user.sub, { ...current, ...patch, seen: Date.now() });
    },
  };
}
