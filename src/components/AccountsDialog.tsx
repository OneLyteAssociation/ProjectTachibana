import { useEffect, useRef, useState } from "react";
import { Check, Github, KeyRound, Link2, X } from "lucide-react";
import { useIde } from "../lib/store";
import type { SignInProvider } from "../lib/collab";

type ProviderRow = {
  id: SignInProvider;
  label: string;
  configured: boolean;
};

const linkHref = (provider: SignInProvider) =>
  `/auth/${provider}/signin?returnTo=${encodeURIComponent(`/?link=${provider}`)}`;

export function AccountsDialog({ onClose }: { onClose: () => void }) {
  const ide = useIde();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState<SignInProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rows: ProviderRow[] = [
    { id: "github", label: "GitHub", configured: ide.providers.github },
    { id: "freebuff", label: "Freebuff", configured: ide.providers.freebuff },
  ];
  const canUnlink = ide.linked.length > 1;

  const unlink = async (provider: SignInProvider) => {
    if (busy) return;
    setBusy(provider);
    setError(null);
    setNotice(null);
    const problem = await ide.unlinkProvider(provider);
    setBusy(null);
    if (problem) {
      setError(problem);
      return;
    }
    const label = provider === "github" ? "GitHub" : "Freebuff";
    const other = provider === "github" ? "Freebuff" : "GitHub";
    setNotice(`${label} unlinked. ${other} keeps the workspaces.`);
  };

  return (
    <div className="ws-overlay" role="presentation" onClick={onClose}>
      <div
        className="ws-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="accounts-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="ws-dialog-head">
          <h2 id="accounts-title">Linked accounts</h2>
          <button
            ref={closeRef}
            className="icon-btn"
            type="button"
            onClick={onClose}
            title="Close"
          >
            <X size={14} />
          </button>
        </div>
        <p>
          Link your GitHub and Freebuff accounts. Then sign in with either one
          to open the same workspaces and files.
        </p>
        <div className="accounts-list">
          {rows.map((row) => {
            const connected = ide.linked.includes(row.id) || ide.provider === row.id;
            const Icon = row.id === "github" ? Github : KeyRound;
            return (
              <div className="accounts-row" key={row.id}>
                <span className="accounts-icon">
                  <Icon size={14} />
                </span>
                <div className="accounts-text">
                  <strong>{row.label}</strong>
                  <span>
                    {connected
                      ? row.id === ide.provider
                        ? "You are signed in with this account."
                        : "You can also sign in with this account."
                      : "Link it to use it for this account."}
                  </span>
                </div>
                {connected ? (
                  <div className="accounts-actions">
                    <span className="accounts-badge">
                      <Check size={11} /> Connected
                    </span>
                    {canUnlink && (
                      <button
                        className="btn accounts-unlink"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void unlink(row.id)}
                      >
                        {busy === row.id ? "Unlinking…" : "Unlink"}
                      </button>
                    )}
                  </div>
                ) : row.configured ? (
                  <a className="btn btn-primary" href={linkHref(row.id)}>
                    <Link2 size={11} /> Link {row.label}
                  </a>
                ) : (
                  <span className="accounts-off">Not set up here</span>
                )}
              </div>
            );
          })}
        </div>
        {error && <p className="ws-error">{error}</p>}
        {notice && !error && <p className="accounts-ok">{notice}</p>}
        <p className="accounts-note">
          Linking joins the workspaces of both accounts. If you unlink one, the
          other keeps all the workspaces. Your OpenRouter key stays on this
          device.
        </p>
        <div className="ws-dialog-actions">
          <button className="btn" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
