import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Check,
  Copy,
  LayoutGrid,
  LayoutPanelLeft,
  Link2,
  MessageSquarePlus,
  PanelBottom,
  Play,
  Share2,
  Sparkles,
} from "lucide-react";
import { useIde } from "../lib/store";
import { workspacePath } from "../lib/route";
import { AccountsDialog } from "./AccountsDialog";
import { DesktopDownload } from "./DesktopDownload";

type MenuItem = {
  label: string;
  shortcut?: string;
  run: () => void;
  divider?: boolean;
};

export function TitleBar() {
  const ide = useIde();
  const [menu, setMenu] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) {
        setMenu(null);
        ide.setShare(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [ide]);

  const shareLink = ide.workspace
    ? `${window.location.origin}${workspacePath(ide.workspace.id)}`
    : `${window.location.origin}/`;

  const copyLink = async () => {
    const url = shareLink;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  const menus: Record<string, MenuItem[]> = {
    File: [
      { label: "Open File…", shortcut: "Ctrl+P", run: () => ide.setPalette(true) },
      { label: "Save All", shortcut: "Ctrl+K S", run: () => ide.commit() },
      { label: "Run Active File", shortcut: "Ctrl+Enter", run: () => ide.runActiveFile() },
      { label: "Close Editor", shortcut: "Ctrl+W", run: () => ide.activeTab && ide.closeTab(ide.activeTab) },
      { label: "Commit Changes…", run: () => { ide.setView("git"); }, divider: true },
    ],
    Edit: [
      {
        label: "Find in Files",
        shortcut: "Ctrl+Shift+F",
        run: () => ide.setView("search"),
      },
      {
        label: "AI: Explain Active File",
        run: () => {
          ide.toggleAi();
          ide.sendPrompt("Explain this file");
        },
      },
      {
        label: "AI: Review Active File",
        run: () => {
          ide.toggleAi();
          ide.sendPrompt("Review this file for bugs");
        },
      },
      { label: "Command Palette…", shortcut: "Ctrl+Shift+P", run: () => ide.setPalette(true), divider: true },
    ],
    View: [
      { label: "Toggle Sidebar", shortcut: "Ctrl+B", run: ide.toggleSidebar },
      { label: "Toggle Panel", shortcut: "Ctrl+J", run: () => ide.togglePanel() },
      { label: "Toggle AI Panel", shortcut: "Ctrl+Shift+A", run: ide.toggleAi },
      { label: "Explorer", shortcut: "Ctrl+Shift+E", run: () => ide.setView("explorer"), divider: true },
      { label: "Search", shortcut: "Ctrl+Shift+F", run: () => ide.setView("search") },
      { label: "Source Control", shortcut: "Ctrl+Shift+G", run: () => ide.setView("git") },
      { label: "Extensions", shortcut: "Ctrl+Shift+X", run: () => ide.setView("extensions") },
    ],
    Terminal: [
      { label: "Toggle Terminal", shortcut: "Ctrl+`", run: () => ide.togglePanel("terminal") },
      { label: "Problems", shortcut: "Ctrl+Shift+M", run: () => ide.togglePanel("problems") },
      { label: "Output", run: () => ide.togglePanel("output") },
    ],
    Help: [
      { label: "About Project Tachibana", run: () => ide.setAbout(true) },
      { label: "Keyboard Shortcuts", run: () => ide.setAbout(true) },
    ],
  };

  return (
    <div className="titlebar" ref={root}>
      <button
        className="icon-btn ws-back"
        onClick={ide.leaveWorkspace}
        title="All workspaces"
        aria-label="All workspaces"
      >
        <ArrowLeft size={15} />
      </button>

      <div className="brand">
        <img className="brand-logo" src="/wordmark.svg" alt="project tachibana" />
      </div>

      <div className="menubar">
        {Object.entries(menus).map(([name, items]) => (
          <div className="menu-root" key={name}>
            <button
              className="menu-btn"
              data-open={menu === name}
              onClick={() => setMenu(menu === name ? null : name)}
              onMouseEnter={() => menu && setMenu(name)}
            >
              {name}
            </button>
            {menu === name && (
              <div className="menu-pop">
                {items.map((item) => (
                  <div key={item.label}>
                    {item.divider && <div className="menu-sep" />}
                    <button
                      className="menu-row"
                      onClick={() => {
                        item.run();
                        setMenu(null);
                      }}
                    >
                      <span>{item.label}</span>
                      {item.shortcut && <kbd>{item.shortcut}</kbd>}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="title-center">
        <button
          className="workspace-pill"
          onClick={ide.leaveWorkspace}
          title="All workspaces"
        >
          <LayoutGrid size={11} />
          <strong>{ide.workspace?.name ?? "workspace"}</strong>
          <span>main</span>
        </button>
      </div>

      <div className="title-right">
        <span className="live-dot">
          <i />
          {ide.collaborators.filter((p) => p.status !== "idle").length} editing
        </span>

        <div className="collab-stack">
          {ide.collaborators.map((person) => (
            <span
              key={person.id}
              className="avatar"
              data-idle={person.status === "idle"}
              style={{ background: person.color }}
              title={`${person.name} · ${person.status} · ${person.file || "no file open"}`}
            >
              {person.initials}
            </span>
          ))}
          {ide.me && (
            <span
              className="avatar"
              style={{ background: ide.me.color, color: "var(--shell-sunken)", fontWeight: 700 }}
              title={`${ide.me.name} (you)`}
            >
              {ide.me.initials}
            </span>
          )}
        </div>

        <button
          className="btn"
          onClick={() => ide.runActiveFile()}
          disabled={!ide.activeTab || ide.running}
          title="Run the open file in your browser (Ctrl+Enter)"
        >
          <Play size={11} /> {ide.running ? "Running" : "Run"}
        </button>

        <button className="btn" onClick={() => ide.setShare(!ide.shareOpen)}>
          <Share2 size={11} /> Share
        </button>

        <button
          className="icon-btn"
          data-on={ide.aiOpen}
          onClick={ide.toggleAi}
          title="Toggle AI panel (Ctrl+Shift+A)"
        >
          <Sparkles size={15} />
        </button>

        <button
          className="icon-btn"
          onClick={() => ide.setView("explorer")}
          title="Toggle Explorer (Ctrl+Shift+E)"
        >
          <LayoutPanelLeft size={15} />
        </button>

        <button
          className="icon-btn"
          onClick={() => ide.togglePanel()}
          title="Toggle Panel (Ctrl+J)"
        >
          <PanelBottom size={15} />
        </button>

        <button className="icon-btn" onClick={ide.newChat} title="New AI chat">
          <MessageSquarePlus size={15} />
        </button>

        <button className="icon-btn" onClick={() => ide.setPanelTab("problems")} title="Problems">
          <Bell size={15} />
        </button>

        <DesktopDownload className="icon-btn" iconOnly iconSize={15} />

        {ide.shareOpen && (
          <div className="share-pop">
            <h4>{ide.workspace?.name ?? "Workspace"}</h4>
            <p>
              Send this link to invite someone. They join this workspace when
              they open it, and they see every file and every cursor here.
            </p>
            <div className="link-field">
              <input readOnly value={shareLink} />
              <button className="btn btn-primary" onClick={copyLink}>
                {copied ? <Check size={11} /> : <Copy size={11} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
              {ide.me && <span className="chip">
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 99,
                    background: ide.me.color,
                    display: "inline-block",
                  }}
                />
                {ide.me.name} (you)
              </span>}
              {ide.collaborators.map((person) => (
                <span key={person.id} className="chip">
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 99,
                      background: person.color,
                      display: "inline-block",
                    }}
                  />
                  {person.name.split(" ")[0]}
                </span>
              ))}
            </div>
            <button
              className="btn share-accounts"
              type="button"
              onClick={() => {
                ide.setShare(false);
                setAccountsOpen(true);
              }}
            >
              <Link2 size={11} /> Linked accounts
            </button>
            <form method="post" action="/auth/signout" className="share-signout">
              <input type="hidden" name="returnTo" value="/" />
              <span>{ide.me?.email || ide.me?.name}</span>
              <button className="btn" type="submit">
                Sign out
              </button>
            </form>
          </div>
        )}
      </div>
      {accountsOpen && <AccountsDialog onClose={() => setAccountsOpen(false)} />}
    </div>
  );
}
