import { useEffect, useRef, useState, type FormEvent } from "react";
import { GitBranch, Link2, Plus, X } from "lucide-react";
import { useIde } from "../lib/store";
import { AccountsDialog } from "./AccountsDialog";
import { DesktopDownload } from "./DesktopDownload";

function relative(ts: number) {
  if (!ts) return "just now";
  const minutes = Math.round((Date.now() - ts) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return new Date(ts).toLocaleDateString();
}

export function WorkspaceGrid() {
  const ide = useIde();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [cloneBusy, setCloneBusy] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const cloneField = useRef<HTMLInputElement>(null);
  const [accountsOpen, setAccountsOpen] = useState(false);

  useEffect(() => {
    if (open) field.current?.focus();
    if (cloneOpen) cloneField.current?.focus();
  }, [open, cloneOpen]);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setError(null);
    setName("");
  };

  const closeClone = () => {
    if (cloneBusy) return;
    setCloneOpen(false);
    setCloneError(null);
    setRepoUrl("");
  };

  const submitClone = async (event?: FormEvent) => {
    event?.preventDefault();
    if (cloneBusy) return;
    setCloneBusy(true);
    setCloneError(null);
    const problem = await ide.cloneWorkspace(repoUrl);
    setCloneBusy(false);
    if (problem) {
      setCloneError(problem);
      return;
    }
    setRepoUrl("");
    setCloneOpen(false);
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await ide.createWorkspace(name);
    setBusy(false);
    if (problem) {
      setError(problem);
      return;
    }
    setName("");
    setOpen(false);
  };

  return (
    <main className="ws-page">
      <header className="ws-top">
        <img className="brand-logo" src="/wordmark.svg" alt="project tachibana" />
        <div className="ws-top-right">
          {ide.me && (
            <span className="ws-user">
              <span
                className="avatar"
                style={{ background: ide.me.color, color: "var(--shell-sunken)", margin: 0 }}
              >
                {ide.me.initials}
              </span>
              {ide.me.name}
            </span>
          )}
          <DesktopDownload
            className="ws-signout ws-accounts-btn ws-desktop-link"
            label="Desktop app"
          />
          <button className="ws-signout ws-accounts-btn" onClick={() => setAccountsOpen(true)}>
            <Link2 size={11} /> Accounts
          </button>
          <form method="post" action="/auth/signout">
            <input type="hidden" name="returnTo" value="/" />
            <button className="ws-signout" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </header>

      <div className="ws-main">
        <div className="ws-head">
          <div>
            <h1>Workspaces</h1>
            <p>
              {ide.workspaces.length === 0
                ? "Each workspace keeps its own files and its own people."
                : `${ide.workspaces.length} workspace${
                    ide.workspaces.length === 1 ? "" : "s"
                  } you own or joined.`}
            </p>
          </div>
          <div className="ws-head-actions">
            <button className="btn" onClick={() => setCloneOpen(true)}>
              <GitBranch size={12} /> Clone repository
            </button>
            <button className="btn btn-primary" onClick={() => setOpen(true)}>
              <Plus size={12} /> New workspace
            </button>
          </div>
        </div>

        {ide.missing && (
          <div className="ws-banner">
            That workspace does not exist. The link may be wrong, or the
            workspace is gone.
          </div>
        )}
        {ide.linkNotice && (
          <div className="ws-banner" data-ok={ide.linkNotice.ok || undefined}>
            {ide.linkNotice.text}
          </div>
        )}

        <div className="ws-grid">
          {ide.workspaces.map((workspace) => (
            <button
              key={workspace.id}
              className="ws-card"
              onClick={() => ide.enterWorkspace(workspace.id)}
            >
              <span className="ws-tile">
                {workspace.name.trim().charAt(0).toUpperCase() || "W"}
              </span>
              <span className="ws-name">{workspace.name}</span>
              <span className="ws-meta">
                {workspace.files} file{workspace.files === 1 ? "" : "s"} ·{" "}
                {workspace.members} member{workspace.members === 1 ? "" : "s"}
              </span>
              <span className="ws-foot">
                <span className="ws-badge" data-own={workspace.role === "owner"}>
                  {workspace.role === "owner" ? "Yours" : "Shared"}
                </span>
                <span className="ws-time">Edited {relative(workspace.updatedAt)}</span>
              </span>
            </button>
          ))}

          <button className="ws-card ws-new" onClick={() => setOpen(true)}>
            <span className="ws-plus">
              <Plus size={16} />
            </span>
            <span className="ws-name">New workspace</span>
            <span className="ws-meta">Start empty. Invite people with a link.</span>
          </button>
        </div>

        {ide.workspacesLoading && ide.workspaces.length === 0 && (
          <p className="ws-note">Loading your workspaces…</p>
        )}
        {!ide.workspacesLoading && !ide.missing && ide.workspaces.length === 0 && (
          <p className="ws-note">
            No workspaces yet. Make one to get an empty editor, then share the
            link with the people you work with.
          </p>
        )}
        {ide.error && <p className="ws-note">{ide.error}</p>}
      </div>

      {open && (
        <div className="ws-overlay" role="presentation" onClick={close}>
          <form
            className="ws-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ws-dialog-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={submit}
          >
            <div className="ws-dialog-head">
              <h2 id="ws-dialog-title">New workspace</h2>
              <button className="icon-btn" type="button" onClick={close} title="Close">
                <X size={14} />
              </button>
            </div>
            <p>Name the workspace. You can change the files inside it later.</p>
            <label className="ws-label" htmlFor="ws-name">
              Workspace name
            </label>
            <input
              id="ws-name"
              ref={field}
              value={name}
              maxLength={60}
              placeholder="tachibana-web"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") close();
              }}
            />
            {error && <p className="ws-error">{error}</p>}
            <div className="ws-dialog-actions">
              <button className="btn" type="button" onClick={close}>
                Cancel
              </button>
              <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
                {busy ? "Creating…" : "Create workspace"}
              </button>
            </div>
          </form>
        </div>
      )}

      {accountsOpen && <AccountsDialog onClose={() => setAccountsOpen(false)} />}

      {cloneOpen && (
        <div className="ws-overlay" role="presentation" onClick={closeClone}>
          <form
            className="ws-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ws-clone-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={submitClone}
          >
            <div className="ws-dialog-head">
              <h2 id="ws-clone-title">Clone repository</h2>
              <button className="icon-btn" type="button" onClick={closeClone} title="Close">
                <X size={14} />
              </button>
            </div>
            <p>
              Paste a public GitHub repository link. The app copies its files into a new
              workspace.
            </p>
            <label className="ws-label" htmlFor="ws-repo">
              Repository link
            </label>
            <input
              id="ws-repo"
              ref={cloneField}
              value={repoUrl}
              placeholder="https://github.com/owner/repo"
              onChange={(event) => setRepoUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") closeClone();
              }}
            />
            {cloneError && <p className="ws-error">{cloneError}</p>}
            <div className="ws-dialog-actions">
              <button className="btn" type="button" onClick={closeClone}>
                Cancel
              </button>
              <button className="btn btn-primary" type="submit" disabled={cloneBusy || !repoUrl.trim()}>
                {cloneBusy ? "Cloning…" : "Clone"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
