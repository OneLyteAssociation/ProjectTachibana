// D1 store for the deployed Worker. Files and presence are the only state.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS files (
     path TEXT PRIMARY KEY,
     content TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS presence (
     sub TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     file TEXT NOT NULL,
     line INTEGER NOT NULL,
     status TEXT NOT NULL,
     seen INTEGER NOT NULL
   )`,
];

// A person who sends no heartbeat for this long is gone from the list.
const PRESENCE_TTL = 90000;

export function d1Store(db) {
  let ready = null;

  const init = () => {
    if (!ready) {
      ready = db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((error) => {
        ready = null;
        throw error;
      });
    }
    return ready;
  };

  return {
    async files() {
      await init();
      const { results } = await db.prepare("SELECT path, content FROM files").all();
      const map = {};
      for (const row of results || []) map[row.path] = row.content;
      return map;
    },

    async putFile(target, content) {
      await init();
      await db
        .prepare(
          `INSERT INTO files (path, content, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`
        )
        .bind(target, content, Date.now())
        .run();
    },

    async createFile(target) {
      await init();
      const result = await db
        .prepare(
          `INSERT OR IGNORE INTO files (path, content, updated_at) VALUES (?, '', ?)`
        )
        .bind(target, Date.now())
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },

    async presence() {
      await init();
      const cutoff = Date.now() - PRESENCE_TTL;
      const { results } = await db
        .prepare("SELECT sub, name, file, line, status FROM presence WHERE seen >= ?")
        .bind(cutoff)
        .all();
      return results || [];
    },

    async touch(user, patch) {
      await init();
      const cutoff = Date.now() - PRESENCE_TTL;
      await db.prepare("DELETE FROM presence WHERE seen < ?").bind(cutoff).run();
      const current = await db
        .prepare("SELECT name, file, line, status FROM presence WHERE sub = ?")
        .bind(user.sub)
        .first();
      const row = {
        name: patch.name || current?.name || user.name || user.email || "Guest",
        file: patch.file ?? current?.file ?? "",
        line: patch.line ?? current?.line ?? 1,
        status: patch.status ?? current?.status ?? "viewing",
      };
      await db
        .prepare(
          `INSERT INTO presence (sub, name, file, line, status, seen) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(sub) DO UPDATE SET
             name = excluded.name,
             file = excluded.file,
             line = excluded.line,
             status = excluded.status,
             seen = excluded.seen`
        )
        .bind(user.sub, row.name, row.file, row.line, row.status, Date.now())
        .run();
    },
  };
}
