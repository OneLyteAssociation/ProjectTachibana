import { useEffect, useRef, useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { dirtyFiles, useIde, type PanelTab } from "../lib/store";

type Line = { text: string; tone?: "dim" | "ok" | "err" | "ai" };

function bootLines(ide: ReturnType<typeof useIde>): Line[] {
  const files = Object.keys(ide.files).length + ide.assets.length;
  const people = [ide.me?.name, ...ide.collaborators.map((p) => p.name)].filter(
    Boolean
  );
  return [
    {
      text: `tachibana shell 0.5.0 · workspace ${ide.workspace?.name ?? "workspace"}`,
      tone: "dim",
    },
    {
      text: `Presence: ${people.length ? people.join(", ") : "no one else"} in this session.`,
      tone: "ok",
    },
    {
      text: ide.apiKey
        ? `Agent: ${files} file${files === 1 ? "" : "s"} in context, model ${ide.model}. Type \`ai <question>\` to ask.`
        : "Agent: add an OpenRouter key in the assistant panel to ask.",
      tone: "ai",
    },
  ];
}

export function BottomPanel() {
  const ide = useIde();
  if (!ide.panelOpen) return null;

  const tabs: { id: PanelTab; label: string; count?: number }[] = [
    { id: "terminal", label: "Terminal" },
    { id: "problems", label: "Problems" },
    { id: "output", label: "Output" },
  ];

  return (
    <div className="panel">
      <div className="panel-head">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className="panel-tab"
            data-on={ide.panelTab === tab.id}
            onClick={() => ide.setPanelTab(tab.id)}
          >
            {tab.label}
            {tab.count ? ` (${tab.count})` : ""}
          </button>
        ))}
        <div className="panel-spacer" />
        <button className="icon-btn" title="Hide panel" onClick={() => ide.togglePanel()}>
          <ChevronDown size={15} />
        </button>
      </div>

      <div className="panel-body">
        {ide.panelTab === "terminal" && <Terminal />}
        {ide.panelTab === "problems" && <Problems />}
        {ide.panelTab === "output" && <Output />}
      </div>
    </div>
  );
}

function Terminal() {
  const ide = useIde();
  const home = `~/${ide.workspace?.name ?? "workspace"}`;
  const [boot] = useState<Line[]>(() => bootLines(ide));
  const lines: Line[] = [...boot, ...ide.termLines];
  const [draft, setDraft] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyAt, setHistoryAt] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [ide.termLines]);

  const push = (...next: Line[]) => ide.pushTermLines(next);

  const run = (raw: string) => {
    const command = raw.trim();
    if (!command) return;
    push({ text: `${home} $ ${command}` });
    setHistory((list) => [...list, command]);
    setHistoryAt(null);
    setDraft("");

    const [head, ...rest] = command.split(/\s+/);
    const argument = rest.join(" ");

    switch (head) {
      case "help":
        push(
          { text: "  ls              list workspace files", tone: "dim" },
          { text: "  cat <path>      print a file", tone: "dim" },
          { text: "  run [path]      run a file in the browser", tone: "dim" },
          { text: "  git status      show changed files", tone: "dim" },
          { text: "  npm run dev     start the dev server", tone: "dim" },
          { text: "  ai <question>   ask the assistant, opens the panel", tone: "dim" },
          { text: "  clear           clear the terminal", tone: "dim" }
        );
        break;
      case "run":
        ide.runActiveFile(argument || ide.activeTab || undefined);
        break;
      case "ls":
        push({
          text: [...Object.keys(ide.files), ...ide.assets].join("  "),
          tone: "dim",
        });
        break;
      case "cat": {
        if (!argument) {
          push({ text: "cat: missing path", tone: "err" });
          break;
        }
        const content = ide.files[argument];
        if (content === undefined) {
          push({ text: `cat: ${argument}: no such file`, tone: "err" });
          break;
        }
        push(...content.split("\n").map((text) => ({ text })));
        break;
      }
      case "git": {
        const changes = dirtyFiles(ide);
        push({ text: "On branch main" });
        if (!changes.length) {
          push({ text: "nothing to commit, working tree clean", tone: "ok" });
        } else {
          push({ text: "Changes not staged for commit:" });
          changes.forEach((path) => push({ text: `        modified:   ${path}`, tone: "dim" }));
        }
        break;
      }
      case "npm":
        if (argument.startsWith("run dev")) {
          push(
            { text: "> tachibana-web@0.4.2 dev", tone: "dim" },
            { text: "ready - started server on 0.0.0.0:3000, url: http://localhost:3000", tone: "ok" },
            { text: "✓ compiled / in 412ms", tone: "ok" }
          );
        } else {
          push({ text: `npm: unknown script "${argument}"`, tone: "err" });
        }
        break;
      case "ai":
        if (!argument) {
          push({ text: "ai: ask a question after the command", tone: "err" });
          break;
        }
        ide.sendPrompt(argument);
        push({ text: `→ sent to Tachibana: "${argument}"`, tone: "ai" });
        break;
      case "clear":
        ide.clearTermLines();
        break;
      default:
        push({ text: `zsh: command not found: ${head}`, tone: "err" });
    }
  };

  return (
    <div
      className="terminal"
      ref={scroller}
      onClick={() => input.current?.focus()}
    >
      {lines.map((line, index) => (
        <div
          key={index}
          className={
            line.tone === "dim"
              ? "term-line dim"
              : line.tone === "ok"
              ? "term-line ok"
              : line.tone === "err"
              ? "term-line err"
              : line.tone === "ai"
              ? "term-line ai"
              : "term-line"
          }
        >
          {line.text}
        </div>
      ))}

      <div className="term-input-row">
        <span className="term-prompt">{home}&nbsp;$&nbsp;</span>
        <input
          ref={input}
          className="term-input"
          value={draft}
          spellCheck={false}
          autoComplete="off"
          aria-label="Terminal input"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              run(draft);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              const at = historyAt === null ? history.length - 1 : Math.max(0, historyAt - 1);
              if (history[at] !== undefined) {
                setHistoryAt(at);
                setDraft(history[at]);
              }
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              if (historyAt === null) return;
              const at = historyAt + 1;
              if (at >= history.length) {
                setHistoryAt(null);
                setDraft("");
              } else {
                setHistoryAt(at);
                setDraft(history[at]);
              }
            }
          }}
        />
      </div>
    </div>
  );
}

function Problems() {
  return (
    <div>
      <div className="log-line">
        <Info size={12} color="var(--blue)" /> No problems in this workspace.
      </div>
      <div className="log-line" style={{ marginTop: 6 }}>
        Type checks run on save. The assistant reviews every proposal with you
        before it reaches a buffer.
      </div>
    </div>
  );
}

function Output() {
  const ide = useIde();
  const changes = dirtyFiles(ide).length;

  const files = Object.keys(ide.files).length + ide.assets.length;
  const lines = [
    {
      time: "now",
      text: ide.apiKey
        ? `[agent] OpenRouter ready · model ${ide.model}`
        : "[agent] no OpenRouter key on this device",
    },
    { time: "now", text: `[context] ${files} file${files === 1 ? "" : "s"} in the workspace` },
    {
      time: "now",
      text: `[presence] ${ide.collaborators.length + 1} person${
        ide.collaborators.length === 0 ? "" : "s"
      } in this workspace`,
    },
    { time: "now", text: `[git] ${changes} file${changes === 1 ? "" : "s"} modified in the working tree` },
  ];

  return (
    <div>
      {lines.map((line, index) => (
        <div className="log-line" key={index}>
          <b>{line.time}</b> {line.text}
        </div>
      ))}
    </div>
  );
}
