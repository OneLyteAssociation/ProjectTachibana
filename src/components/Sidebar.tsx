import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  GitBranch,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { buildTree, type TreeNode } from "../lib/files";
import { dirtyFiles, useIde } from "../lib/store";
import { FileIcon } from "./FileIcon";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";

export function Sidebar() {
  const ide = useIde();
  if (!ide.sidebarOpen) return null;

  const titles: Record<string, string> = {
    explorer: "Explorer",
    search: "Search",
    git: "Source Control",
    extensions: "Extensions",
  };

  return (
    <aside className="sidebar" aria-label={titles[ide.view]}>
      <div className="sidebar-head">
        <span className="sidebar-title">{titles[ide.view]}</span>
        <div className="sidebar-actions">
          {ide.view === "explorer" && (
            <>
              <button className="icon-btn" title="New file" onClick={ide.openNewFile}>
                <Plus size={14} />
              </button>
              <button className="icon-btn" title="Refresh">
                <RefreshCw size={13} />
              </button>
            </>
          )}
          {ide.view === "git" && (
            <button className="icon-btn" title="Refresh" onClick={ide.commit}>
              <RefreshCw size={13} />
            </button>
          )}
          <button
            className="icon-btn"
            title="Close sidebar"
            onClick={ide.toggleSidebar}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="sidebar-body">
        {ide.view === "explorer" && <Explorer />}
        {ide.view === "search" && <SearchView />}
        {ide.view === "git" && <GitView />}
        {ide.view === "extensions" && <ExtensionsView />}
      </div>
    </aside>
  );
}

function Explorer() {
  const ide = useIde();
  const [collapsed, setCollapsed] = useState<Set<string>>(
    new Set(["docs", "src/components"])
  );

  const tree = useMemo(() => buildTree(Object.keys(ide.files)), [ide.files]);
  const changes = dirtyFiles(ide);

  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; node: TreeNode } | null>(null);

  useEffect(() => {
    if (ide.newFileOpen) {
      setDraft("");
      setError(null);
    }
  }, [ide.newFileOpen]);

  const submit = async () => {
    const problem = await ide.createFile(draft);
    setError(problem);
    if (!problem) setDraft("");
  };

  const toggle = (path: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const menuItems = (node: TreeNode): ContextMenuItem[] => {
    if (node.kind === "folder") {
      return [
        {
          label: collapsed.has(node.path) ? "Expand folder" : "Collapse folder",
          run: () => toggle(node.path),
        },
      ];
    }
    return [
      { label: "Open", run: () => ide.openFile(node.path) },
      {
        label: "Copy path",
        run: () => {
          void navigator.clipboard.writeText(node.path).catch(() => {});
        },
      },
      ...(ide.openTabs.includes(node.path)
        ? [{ label: "Close tab", run: () => ide.closeTab(node.path), divider: true }]
        : []),
    ];
  };

  const rows: { node: TreeNode; depth: number }[] = [];
  const walk = (nodes: TreeNode[], depth: number) => {
    for (const node of nodes) {
      rows.push({ node, depth });
      if (node.kind === "folder" && !collapsed.has(node.path)) {
        walk(node.children, depth + 1);
      }
    }
  };
  walk(tree, 0);

  return (
    <div>
      {ide.newFileOpen && (
        <div className="newfile">
          <input
            autoFocus
            placeholder="src/hello.ts"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
              if (event.key === "Escape") ide.closeNewFile();
            }}
          />
          {error && <span className="newfile-error">{error}</span>}
        </div>
      )}

      <div className="workspace-row">
        <ChevronDown size={11} />
        {ide.workspace?.name ?? "workspace"}
      </div>
      {rows.map(({ node, depth }) => {
        const isFolder = node.kind === "folder";
        const isOpen = !collapsed.has(node.path);
        const guests = ide.collaborators.filter((p) => p.file === node.path);
        return (
          <button
            key={node.path}
            className="tree-row"
            data-active={!isFolder && ide.activeTab === node.path}
            onClick={() => (isFolder ? toggle(node.path) : ide.openFile(node.path))}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ x: event.clientX, y: event.clientY, node });
            }}
            style={{ paddingLeft: 8 + depth * 12 }}
          >
            <span className="twist">
              {isFolder ? (
                isOpen ? (
                  <ChevronDown size={11} />
                ) : (
                  <ChevronRight size={11} />
                )
              ) : null}
            </span>
            {isFolder ? (
              <FileText size={13} color="var(--yellow)" strokeWidth={1.7} />
            ) : (
              <FileIcon name={node.name} />
            )}
            <span className="name">{node.name}</span>
            {changes.includes(node.path) && <span className="tree-dirty">•</span>}
            {guests.length > 0 && (
              <span
                className="tree-dot"
                style={{ background: guests[0].color }}
                title={`${guests.map((g) => g.name).join(", ")} here`}
              />
            )}
          </button>
        );
      })}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems(menu.node)}
          onClose={() => setMenu(null)}
        />
      )}

      <div className="sidebar-note">
        {Object.keys(ide.files).length} files ·{" "}
        {ide.collaborators.length + 1} in this workspace
      </div>
      {Object.keys(ide.files).length === 0 && !ide.newFileOpen && (
        <div className="sidebar-note">
          This workspace is empty. Use + above to create the first file.
        </div>
      )}
    </div>
  );
}

function SearchView() {
  const ide = useIde();
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length < 2) return [];
    return Object.entries(ide.files)
      .map(([path, content]) => {
        const hits = content
          .split("\n")
          .map((line, index) => ({ line, index: index + 1 }))
          .filter((entry) => entry.line.toLowerCase().includes(needle))
          .slice(0, 4);
        return { path, hits };
      })
      .filter((group) => group.hits.length > 0)
      .slice(0, 8);
  }, [query, ide.files]);

  const total = groups.reduce((sum, group) => sum + group.hits.length, 0);

  return (
    <div>
      <div className="search-box">
        <Search size={12} color="var(--ink-faint)" />
        <input
          autoFocus
          placeholder="Search the workspace"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button className="icon-btn" style={{ width: 18, height: 18 }} onClick={() => setQuery("")}>
            <X size={12} />
          </button>
        )}
      </div>

      {query.trim().length < 2 && (
        <div className="sidebar-note">
          Type two letters or more. Search reads every open buffer, including
          edits from your collaborators.
        </div>
      )}

      {query.trim().length >= 2 && (
        <div className="sidebar-note" style={{ paddingBottom: 2 }}>
          {total} {total === 1 ? "result" : "results"} in {groups.length} files
        </div>
      )}

      {groups.map((group) => (
        <div key={group.path}>
          <div className="result-group">
            <FileIcon name={group.path} size={12} />
            {group.path}
          </div>
          {group.hits.map((hit) => (
            <button
              key={`${group.path}-${hit.index}`}
              className="result-row"
              onClick={() => ide.openFile(group.path)}
              title={hit.line.trim()}
            >
              <span className="ln">{hit.index}</span>
              {highlight(hit.line.trim().slice(0, 70), query.trim())}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function highlight(text: string, needle: string) {
  const at = text.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <b>{text.slice(at, at + needle.length)}</b>
      {text.slice(at + needle.length)}
    </>
  );
}

function GitView() {
  const ide = useIde();
  const changes = dirtyFiles(ide);
  const [message, setMessage] = useState("");

  return (
    <div>
      <div className="commit-box">
        <textarea
          placeholder="Message (commit to main)"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <div className="commit-actions">
          <button
            className="btn btn-primary"
            disabled={changes.length === 0 || !message.trim()}
            onClick={() => {
              ide.commit();
              setMessage("");
            }}
          >
            <GitBranch size={11} /> Commit
          </button>
          <button className="btn" disabled={changes.length === 0} onClick={ide.commit}>
            Commit all
          </button>
        </div>
      </div>

      <div className="result-group" style={{ paddingTop: 8 }}>
        Changes <span style={{ color: "var(--ink-faint)" }}>{changes.length}</span>
      </div>

      {changes.length === 0 && (
        <div className="sidebar-note">
          No changes. Edits from your collaborators appear here too, tagged M.
        </div>
      )}
      {changes.map((path) => (
        <button key={path} className="change-row" onClick={() => ide.openFile(path)}>
          <FileIcon name={path} size={12} />
          <span className="path">{path}</span>
          <span className="flag">M</span>
        </button>
      ))}

      <div className="result-group" style={{ paddingTop: 12 }}>
        Collaborators
      </div>
      {ide.collaborators.map((person) => (
        <div className="change-row" key={person.id} style={{ cursor: "default" }}>
          <span
            className="avatar"
            style={{ width: 17, height: 17, marginLeft: 0, background: person.color, fontSize: 8 }}
          >
            {person.initials}
          </span>
          <span>{person.name}</span>
          <span className="flag" style={{ color: "var(--ink-faint)" }}>
            {person.status}
          </span>
        </div>
      ))}
    </div>
  );
}

const EXTENSIONS = [
  {
    name: "Tachibana Agent",
    glyph: "T",
    color: "var(--accent)",
    desc: "Inline proposals, review and apply without leaving the buffer.",
  },
  {
    name: "Live Presence",
    glyph: "P",
    color: "var(--green)",
    desc: "Shared cursors, follow mode and a room for every workspace.",
  },
  {
    name: "Typescript Fast",
    glyph: "TS",
    color: "var(--blue)",
    desc: "Type checks on save, inline diagnostics in the gutter.",
  },
  {
    name: "Citrus Theme",
    glyph: "C",
    color: "var(--yellow)",
    desc: "The warm dark theme that ships with Project Tachibana.",
  },
];

function ExtensionsView() {
  const [installed, setInstalled] = useState<string[]>(["Tachibana Agent", "Live Presence"]);

  return (
    <div>
      {EXTENSIONS.map((ext) => {
        const isOn = installed.includes(ext.name);
        return (
          <div className="ext-row" key={ext.name}>
            <span
              className="ext-icon"
              style={{ background: `${ext.color}22`, color: ext.color, border: `1px solid ${ext.color}44` }}
            >
              {ext.glyph}
            </span>
            <div className="ext-meta">
              <strong>{ext.name}</strong>
              <p>{ext.desc}</p>
              <button
                className={isOn ? "btn btn-ghost" : "btn"}
                onClick={() =>
                  setInstalled((list) =>
                    isOn ? list.filter((n) => n !== ext.name) : [...list, ext.name]
                  )
                }
              >
                {isOn ? "Disable" : "Install"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
