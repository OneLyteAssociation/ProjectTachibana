import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { useIde } from "../lib/store";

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

  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setError(null);
    setName("");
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
          <form method="post" action="/auth/freebuff/signout">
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
          <button className="btn btn-primary" onClick={() => setOpen(true)}>
            <Plus size={12} /> New workspace
          </button>
        </div>

        {ide.missing && (
          <div className="ws-banner">
            That workspace does not exist. The link may be wrong, or the
            workspace is gone.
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
    </main>
  );
}
