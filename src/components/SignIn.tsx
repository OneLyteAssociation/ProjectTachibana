import { Sparkles, Users } from "lucide-react";

export function SignIn({ configured }: { configured: boolean }) {
  const back = typeof window === "undefined" ? "/" : window.location.pathname;

  return (
    <main className="signin">
      <div className="signin-card">
        <div className="signin-brand">
          <img className="brand-icon" src="/favicon.svg" alt="" width={20} height={20} />
          <img className="brand-logo" src="/wordmark.svg" alt="project tachibana" />
        </div>

        <h1>Every project. Every person in it.</h1>
        <p className="signin-lede">
          An AI first, collaborative editor. Sign in to open your workspaces,
          or make a new one. Every file you create appears for the people in
          that workspace at once.
        </p>

        <ul className="signin-points">
          <li>
            <Users size={13} /> Real people, real cursors.
          </li>
          <li>
            <Sparkles size={13} /> The assistant proposes edits. You apply them.
          </li>
        </ul>

        {configured ? (
          <a className="btn btn-primary signin-btn" href={`/auth/freebuff/signin?returnTo=${encodeURIComponent(back)}`}>
            Sign in with Freebuff
          </a>
        ) : (
          <div className="signin-warn">
            <strong>Sign-in is not set up on this server.</strong>
            <p>
              The server needs a Freebuff client ID. Run the register command,
              then restart the server:
            </p>
            <code>npx @freebuff/auth register --project project-tachibana</code>
          </div>
        )}

        <p className="signin-fine">
          Your Freebuff account signs you in. This app receives your name and
          email only. It never sees your password.
        </p>
      </div>
    </main>
  );
}
