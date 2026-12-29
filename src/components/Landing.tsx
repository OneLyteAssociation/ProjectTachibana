import {
  ArrowRight,
  Command,
  FolderTree,
  Github,
  KeyRound,
  Share2,
  Sparkles,
  Users,
} from "lucide-react";
import type { SignInProviders } from "../lib/collab";
import { DesktopDownload } from "./DesktopDownload";

type LandingProps = {
  configured: boolean;
  providers: SignInProviders;
  githubRedirectUri: string;
};

const features = [
  {
    icon: FolderTree,
    title: "A workspace for each project",
    text: "Open the grid, pick a workspace, or make a new one in a click. Each one holds its own files and its own people.",
  },
  {
    icon: Users,
    title: "The same files, the same cursors",
    text: "Files live on the server. Everyone in a workspace sees the same tree, the same buffers and who is editing what.",
  },
  {
    icon: Sparkles,
    title: "An assistant that asks first",
    text: "Describe a change. The assistant answers with a proposal and a line diff. You apply it or reject it. Nothing edits your buffer on its own.",
  },
  {
    icon: KeyRound,
    title: "Your own AI key",
    text: "Bring an OpenRouter key. It stays in your browser and goes only to openrouter.ai. The server never sees it.",
  },
  {
    icon: Share2,
    title: "One link to join",
    text: "Send the workspace link. The person who opens it joins the workspace and starts in the same files.",
  },
  {
    icon: Command,
    title: "The habits you know",
    text: "Command palette, menus, tabs, terminal, problems and output. Ctrl+P, Ctrl+K, Ctrl+Shift+P, Ctrl+J.",
  },
];

const steps = [
  { n: "1", title: "Sign in", text: "Your GitHub or Freebuff account opens the door. We see your name, email and picture, never your password." },
  { n: "2", title: "Pick a workspace", text: "Join one from the grid, or make a new one. It starts with no files." },
  { n: "3", title: "Share and type", text: "Send the link. Your team sees each keystroke land, and the assistant waits in the side panel." },
];

export function Landing({ configured, providers, githubRedirectUri }: LandingProps) {
  const back = typeof window === "undefined" ? "/" : window.location.pathname;
  const returnTo = encodeURIComponent(back);
  const freebuffHref = `/auth/freebuff/signin?returnTo=${returnTo}`;
  const githubHref = `/auth/github/signin?returnTo=${returnTo}`;
  const navHref = providers.github ? githubHref : freebuffHref;

  return (
    <main className="landing">
      <nav className="landing-nav">
        <div className="landing-brand">
          <img className="brand-icon" src="/favicon.svg" alt="" width={20} height={20} />
          <img className="brand-logo" src="/wordmark.svg" alt="project tachibana" />
        </div>
        <div className="landing-nav-actions">
          <DesktopDownload className="btn landing-download" />
          <a className="btn btn-primary landing-nav-cta" href={navHref}>
            Sign in
          </a>
        </div>
      </nav>

      <section className="landing-hero">
        <div className="landing-copy">
          <span className="landing-eyebrow">
            <i /> Collaborative editor in your browser
          </span>
          <h1>
            Every project.
            <br />
            Every person in it.
          </h1>
          <p className="landing-lede">
            Project Tachibana is an editor that lives on the web. Open a
            workspace, share one link, and write in the same files at the same
            time. An assistant reads the code with you and proposes each change
            for review.
          </p>
          <div className="landing-actions">
            {providers.github && (
              <a className="btn btn-primary landing-cta" href={githubHref}>
                <Github size={13} /> Sign in with GitHub
              </a>
            )}
            {providers.freebuff && (
              <a
                className={`btn landing-cta${providers.github ? "" : " btn-primary"}`}
                href={freebuffHref}
              >
                Sign in with Freebuff <ArrowRight size={13} />
              </a>
            )}
            <span className="landing-note">No key needed to look around.</span>
          </div>
          {!configured && (
            <div className="signin-warn landing-warn">
              <strong>Sign-in is not set up on this server.</strong>
              <p>
                Set up Freebuff sign-in with the register command, or set up a
                GitHub OAuth App with GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.
              </p>
              <code>npx @freebuff/auth register --project project-tachibana</code>
              {githubRedirectUri && (
                <>
                  <p>Use this callback URL in the GitHub OAuth App:</p>
                  <code>{githubRedirectUri}</code>
                </>
              )}
            </div>
          )}
        </div>

        <div className="landing-shot" aria-hidden="true">
          <div className="shot-bar">
            <span className="shot-dot" />
            <span className="shot-dot" />
            <span className="shot-dot" />
            <span className="shot-title">tachibana · aurora</span>
            <span className="shot-people">
              <span style={{ background: "#12eeb4" }}>R</span>
              <span style={{ background: "#c2bcF4" }}>M</span>
            </span>
          </div>
          <div className="shot-body">
            <div className="shot-tree">
              <p>EXPLORER</p>
              <div className="shot-file" data-on="true">
                main.ts
              </div>
              <div className="shot-file">session.ts</div>
              <div className="shot-file">styles.css</div>
            </div>
            <div className="shot-code">
              <div className="shot-tabs">
                <span data-on="true">main.ts</span>
                <span>session.ts</span>
              </div>
              <pre>
                <code>
                  <span className="ln">1</span>
                  <span>
                    <b>import</b> {"{ createSession }"} <b>from</b>{" "}
                    <em>"./session"</em>;
                  </span>
                  {"\n"}
                  <span className="ln">2</span>
                  <span>
                    <b>export async function</b> main() {"{"}
                  </span>
                  {"\n"}
                  <span className="ln">3</span>
                  <span>
                    {"  "}
                    <b>const</b> session = <b>await</b> createSession();
                  </span>
                  {"\n"}
                  <span className="ln">4</span>
                  <span>{"  "}session.subscribe(render);</span>
                  {"\n"}
                  <span className="ln">5</span>
                  <span>{"}"}</span>
                </code>
              </pre>
              <div className="shot-proposal">
                <div className="shot-proposal-head">
                  <Sparkles size={11} /> The assistant proposes 2 lines
                </div>
                <div className="shot-line-add">+ const view = createView(session);</div>
                <div className="shot-line-add">+ view.mount(document.body);</div>
                <div className="shot-proposal-actions">
                  <span className="shot-apply">Apply</span>
                  <span className="shot-reject">Reject</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-features">
        {features.map((feature) => {
          const Icon = feature.icon;
          return (
            <article className="feature" key={feature.title}>
              <span className="feature-icon">
                <Icon size={14} />
              </span>
              <h3>{feature.title}</h3>
              <p>{feature.text}</p>
            </article>
          );
        })}
      </section>

      <section className="landing-steps">
        <h2>Up and running in three steps</h2>
        <div className="steps">
          {steps.map((step) => (
            <article className="step" key={step.n}>
              <span className="step-n">{step.n}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-end">
        <h2>Your next project starts in the same window.</h2>
        <p>Sign in with GitHub or Freebuff and the workspace grid is one click away.</p>
        {providers.github && (
          <a className="btn btn-primary landing-cta" href={githubHref}>
            <Github size={13} /> Sign in with GitHub
          </a>
        )}
        {providers.freebuff && (
          <a
            className={`btn landing-cta${providers.github ? "" : " btn-primary"}`}
            href={freebuffHref}
          >
            Sign in with Freebuff <ArrowRight size={13} />
          </a>
        )}
      </section>

      <footer className="landing-foot">
        <div className="landing-brand">
          <img className="brand-icon" src="/favicon.svg" alt="" width={16} height={16} />
          <span>project tachibana</span>
        </div>
        <p>
          Your GitHub or Freebuff account signs you in. This app receives your
          name, email and picture only. It never sees your password.
        </p>
      </footer>
    </main>
  );
}
