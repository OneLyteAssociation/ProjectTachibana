// D1 store for the deployed Worker.
// Every file and every cursor belongs to one workspace.

const CREATE_WORKSPACES = `CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_sub TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`;

const CREATE_MEMBERS = `CREATE TABLE IF NOT EXISTS members (
  workspace_id TEXT NOT NULL,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, sub)
)`;

const CREATE_FILES = `CREATE TABLE IF NOT EXISTS files (
  workspace_id TEXT NOT NULL,
  path TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, path)
)`;

const CREATE_FILES_NEXT = `CREATE TABLE IF NOT EXISTS files_next (
  workspace_id TEXT NOT NULL,
  path TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, path)
)`;

// PNG and JPEG files live here, apart from the text files. The workspace state
// reads only the paths; the bytes leave the database when a picture loads.
const CREATE_ASSETS = `CREATE TABLE IF NOT EXISTS assets (
  workspace_id TEXT NOT NULL,
  path TEXT NOT NULL,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, path)
)`;

const CREATE_PRESENCE = `CREATE TABLE IF NOT EXISTS presence (
  workspace_id TEXT NOT NULL,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  file TEXT NOT NULL,
  line INTEGER NOT NULL,
  status TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, sub)
)`;

const CREATE_ACCOUNT_LINKS = `CREATE TABLE IF NOT EXISTS account_links (
  provider TEXT NOT NULL,
  provider_sub TEXT NOT NULL,
  account TEXT NOT NULL,
  linked_at INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_sub)
)`;

const CREATE_PRESENCE_NEXT = `CREATE TABLE IF NOT EXISTS presence_next (
  workspace_id TEXT NOT NULL,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  file TEXT NOT NULL,
  line INTEGER NOT NULL,
  status TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, sub)
)`;

// A person who sends no heartbeat for this long is gone from the list.
const PRESENCE_TTL = 90000;

// The single workspace from before workspaces existed. It stays open to
// everyone, so nobody loses the files they made there.
const LEGACY_ID = "tachibana-web";

async function columns(db, table) {
  const { results } = await db.prepare(`PRAGMA table_info(${table})`).all();
  return (results || []).map((row) => row.name);
}

async function migrate(db) {
  await db.prepare(CREATE_WORKSPACES).run();
  await db.prepare(CREATE_MEMBERS).run();

  const { results } = await db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all();
  const tables = new Set((results || []).map((row) => row.name));
  let legacy = false;

  // The old files table had no workspace column. Move the rows to a
  // workspace of their own, then drop the old shape.
  if (tables.has("files") && !(await columns(db, "files")).includes("workspace_id")) {
    legacy = true;
    await db.prepare(CREATE_FILES_NEXT).run();
    await db
      .prepare(
        `INSERT OR IGNORE INTO files_next (workspace_id, path, content, updated_at)
         SELECT ?, path, content, updated_at FROM files`
      )
      .bind(LEGACY_ID)
      .run();
    await db.prepare("DROP TABLE files").run();
    await db.prepare("ALTER TABLE files_next RENAME TO files").run();
  }

  if (
    tables.has("presence") &&
    !(await columns(db, "presence")).includes("workspace_id")
  ) {
    legacy = true;
    await db
      .prepare(
        `INSERT OR IGNORE INTO members (workspace_id, sub, name, role, joined_at)
         SELECT ?, sub, name, 'member', seen FROM presence`
      )
      .bind(LEGACY_ID)
      .run();
    await db.prepare(CREATE_PRESENCE_NEXT).run();
    await db
      .prepare(
        `INSERT OR IGNORE INTO presence_next
           (workspace_id, sub, name, file, line, status, seen)
         SELECT ?, sub, name, file, line, status, seen FROM presence`
      )
      .bind(LEGACY_ID)
      .run();
    await db.prepare("DROP TABLE presence").run();
    await db.prepare("ALTER TABLE presence_next RENAME TO presence").run();
  }

  await db.prepare(CREATE_FILES).run();
  await db.prepare(CREATE_ASSETS).run();
  await db.prepare(CREATE_PRESENCE).run();
  await db.prepare(CREATE_ACCOUNT_LINKS).run();
  await db
    .prepare("CREATE INDEX IF NOT EXISTS account_links_account ON account_links (account)")
    .run();

  if (legacy) {
    const now = Date.now();
    await db
      .prepare(
        `INSERT OR IGNORE INTO workspaces (id, name, owner_sub, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?)`
      )
      .bind(LEGACY_ID, LEGACY_ID, now, now)
      .run();
  }
}

export function d1Store(db) {
  let ready = null;

  const init = () => {
    if (!ready) {
      ready = migrate(db).catch((error) => {
        ready = null;
        throw error;
      });
    }
    return ready;
  };

  return {
    async listWorkspaces(sub) {
      await init();
      const { results } = await db
        .prepare(
          `SELECT w.id, w.name, w.owner_sub AS owner,
                  w.created_at AS createdAt, w.updated_at AS updatedAt,
                  (SELECT COUNT(*) FROM files f WHERE f.workspace_id = w.id)
                    + (SELECT COUNT(*) FROM assets a WHERE a.workspace_id = w.id) AS files,
                  (SELECT COUNT(*) FROM members m WHERE m.workspace_id = w.id) AS members
           FROM workspaces w
           WHERE w.owner_sub IS NULL
              OR w.owner_sub = ?
              OR EXISTS (
                   SELECT 1 FROM members m
                   WHERE m.workspace_id = w.id AND m.sub = ?
                 )
           ORDER BY w.updated_at DESC
           LIMIT 60`
        )
        .bind(sub, sub)
        .all();
      return (results || []).map((row) => ({
        id: row.id,
        name: row.name,
        owner: row.owner ?? null,
        role: row.owner === sub ? "owner" : "member",
        files: Number(row.files) || 0,
        members: Number(row.members) || 0,
        createdAt: Number(row.createdAt) || 0,
        updatedAt: Number(row.updatedAt) || 0,
      }));
    },

    async getWorkspace(id) {
      await init();
      if (!id) return null;
      const row = await db
        .prepare(
          `SELECT id, name, owner_sub AS owner,
                  created_at AS createdAt, updated_at AS updatedAt
           FROM workspaces WHERE id = ?`
        )
        .bind(id)
        .first();
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        owner: row.owner ?? null,
        createdAt: Number(row.createdAt) || 0,
        updatedAt: Number(row.updatedAt) || 0,
      };
    },

    async createWorkspace({ id, name, owner, ownerName }) {
      await init();
      const now = Date.now();
      await db
        .prepare(
          `INSERT INTO workspaces (id, name, owner_sub, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(id, name, owner, now, now)
        .run();
      await db
        .prepare(
          `INSERT OR REPLACE INTO members (workspace_id, sub, name, role, joined_at)
           VALUES (?, ?, ?, 'owner', ?)`
        )
        .bind(id, owner, ownerName || "Owner", now)
        .run();
    },

    async ensureMember(id, user) {
      await init();
      const row = await db
        .prepare("SELECT role FROM members WHERE workspace_id = ? AND sub = ?")
        .bind(id, user.sub)
        .first();
      if (row) return;
      await db
        .prepare(
          `INSERT OR IGNORE INTO members (workspace_id, sub, name, role, joined_at)
           VALUES (?, ?, ?, 'member', ?)`
        )
        .bind(id, user.sub, user.name || user.email || "Guest", Date.now())
        .run();
    },

    async members(id) {
      await init();
      const { results } = await db
        .prepare(
          "SELECT sub, name, role FROM members WHERE workspace_id = ? ORDER BY joined_at"
        )
        .bind(id)
        .all();
      return results || [];
    },

    async files(id) {
      await init();
      const { results } = await db
        .prepare("SELECT path, content FROM files WHERE workspace_id = ?")
        .bind(id)
        .all();
      const map = {};
      for (const row of results || []) map[row.path] = row.content;
      return map;
    },

    async putFile(id, target, content) {
      await init();
      const now = Date.now();
      await db
        .prepare(
          `INSERT INTO files (workspace_id, path, content, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(workspace_id, path) DO UPDATE SET
             content = excluded.content,
             updated_at = excluded.updated_at`
        )
        .bind(id, target, content, now)
        .run();
      await db
        .prepare("UPDATE workspaces SET updated_at = ? WHERE id = ?")
        .bind(now, id)
        .run();
    },

    async putFiles(id, entries) {
      await init();
      if (!entries || entries.length === 0) return;
      const now = Date.now();
      const statements = entries.map((entry) =>
        db
          .prepare(
            `INSERT INTO files (workspace_id, path, content, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(workspace_id, path) DO UPDATE SET
               content = excluded.content,
               updated_at = excluded.updated_at`
          )
          .bind(id, entry.path, entry.content, now)
      );
      for (let i = 0; i < statements.length; i += 40) {
        await db.batch(statements.slice(i, i + 40));
      }
      await db
        .prepare("UPDATE workspaces SET updated_at = ? WHERE id = ?")
        .bind(now, id)
        .run();
    },

    async putAssets(id, entries) {
      await init();
      if (!entries || entries.length === 0) return;
      const now = Date.now();
      for (const entry of entries) {
        await db
          .prepare(
            `INSERT INTO assets (workspace_id, path, mime, data, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(workspace_id, path) DO UPDATE SET
               mime = excluded.mime,
               data = excluded.data,
               updated_at = excluded.updated_at`
          )
          .bind(id, entry.path, entry.mime, entry.data, now)
          .run();
      }
      await db
        .prepare("UPDATE workspaces SET updated_at = ? WHERE id = ?")
        .bind(now, id)
        .run();
    },

    async assets(id) {
      await init();
      const { results } = await db
        .prepare("SELECT path FROM assets WHERE workspace_id = ? ORDER BY path")
        .bind(id)
        .all();
      return (results || []).map((row) => row.path);
    },

    async asset(id, target) {
      await init();
      const row = await db
        .prepare("SELECT mime, data FROM assets WHERE workspace_id = ? AND path = ?")
        .bind(id, target)
        .first();
      return row ? { mime: row.mime, data: row.data } : null;
    },

    async createFile(id, target) {
      await init();
      const now = Date.now();
      const result = await db
        .prepare(
          `INSERT OR IGNORE INTO files (workspace_id, path, content, updated_at)
           VALUES (?, ?, '', ?)`
        )
        .bind(id, target, now)
        .run();
      if ((result.meta?.changes ?? 0) > 0) {
        await db
          .prepare("UPDATE workspaces SET updated_at = ? WHERE id = ?")
          .bind(now, id)
          .run();
      }
      return (result.meta?.changes ?? 0) > 0;
    },

    async presence(id) {
      await init();
      const cutoff = Date.now() - PRESENCE_TTL;
      const { results } = await db
        .prepare(
          `SELECT sub, name, file, line, status FROM presence
           WHERE workspace_id = ? AND seen >= ?`
        )
        .bind(id, cutoff)
        .all();
      return results || [];
    },

    async touch(id, user, patch) {
      await init();
      const cutoff = Date.now() - PRESENCE_TTL;
      await db.prepare("DELETE FROM presence WHERE seen < ?").bind(cutoff).run();
      const current = await db
        .prepare(
          `SELECT name, file, line, status FROM presence
           WHERE workspace_id = ? AND sub = ?`
        )
        .bind(id, user.sub)
        .first();
      const row = {
        name: patch.name || current?.name || user.name || user.email || "Guest",
        file: patch.file ?? current?.file ?? "",
        line: patch.line ?? current?.line ?? 1,
        status: patch.status ?? current?.status ?? "viewing",
      };
      await db
        .prepare(
          `INSERT INTO presence (workspace_id, sub, name, file, line, status, seen)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(workspace_id, sub) DO UPDATE SET
             name = excluded.name,
             file = excluded.file,
             line = excluded.line,
             status = excluded.status,
             seen = excluded.seen`
        )
        .bind(id, user.sub, row.name, row.file, row.line, row.status, Date.now())
        .run();
    },

    async accountOf(provider, providerSub) {
      await init();
      const row = await db
        .prepare("SELECT account FROM account_links WHERE provider = ? AND provider_sub = ?")
        .bind(provider, providerSub)
        .first();
      if (row?.account) return row.account;
      return provider === "github" ? `github:${providerSub}` : providerSub;
    },

    async linkedProviders(account) {
      await init();
      const { results } = await db
        .prepare("SELECT provider FROM account_links WHERE account = ? ORDER BY linked_at")
        .bind(account)
        .all();
      return [...new Set((results || []).map((row) => row.provider))];
    },

    async linkIdentity(provider, providerSub, account) {
      await init();
      const existing = await db
        .prepare("SELECT account FROM account_links WHERE provider = ? AND provider_sub = ?")
        .bind(provider, providerSub)
        .first();
      if (existing?.account) return existing.account === account;
      await db
        .prepare(
          `INSERT OR IGNORE INTO account_links (provider, provider_sub, account, linked_at)
           VALUES (?, ?, ?, ?)`
        )
        .bind(provider, providerSub, account, Date.now())
        .run();
      return true;
    },

    async accountIdentities(account) {
      await init();
      const { results } = await db
        .prepare(
          "SELECT provider, provider_sub FROM account_links WHERE account = ? ORDER BY linked_at"
        )
        .bind(account)
        .all();
      return (results || []).map((row) => ({
        provider: row.provider,
        providerSub: row.provider_sub,
      }));
    },

    async unlinkAccount(account) {
      await init();
      if (!account) return;
      await db.prepare("DELETE FROM account_links WHERE account = ?").bind(account).run();
    },

    async mergeAccounts(from, to) {
      await init();
      if (!from || !to || from === to) return;
      await db
        .prepare(
          `INSERT OR IGNORE INTO members (workspace_id, sub, name, role, joined_at)
           SELECT workspace_id, ?, name, role, joined_at FROM members WHERE sub = ?`
        )
        .bind(to, from)
        .run();
      await db
        .prepare("UPDATE workspaces SET owner_sub = ? WHERE owner_sub = ?")
        .bind(to, from)
        .run();
      await db
        .prepare(
          `UPDATE members SET role = 'owner'
           WHERE sub = ? AND workspace_id IN (SELECT id FROM workspaces WHERE owner_sub = ?)`
        )
        .bind(to, to)
        .run();
      await db.prepare("DELETE FROM members WHERE sub = ?").bind(from).run();
      await db.prepare("DELETE FROM presence WHERE sub = ?").bind(from).run();
    },
  };
}
