import { useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  FileCode2,
  GitBranch,
  MessageSquarePlus,
  PanelBottom,
  Search,
  Sparkles,
  Terminal,
} from "lucide-react";
import { MARKDOWN_PREVIEW } from "../lib/extensions";
import { isMarkdownPath } from "../lib/languages";
import { useIde } from "../lib/store";
import { FileIcon } from "./FileIcon";

type Command = {
  label: string;
  hint?: string;
  icon: "file" | "panel" | "ai" | "git" | "search" | "terminal" | "chat" | "preview";
  run: () => void;
};

export function CommandPalette() {
  const ide = useIde();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  const commands = useMemo<Command[]>(() => {
    const close = () => ide.setPalette(false);

    const base: Command[] = [
      {
        label: "File: New File…",
        icon: "file",
        run: ide.openNewFile,
      },
      {
        label: "View: Toggle Panel",
        hint: "Ctrl+J",
        icon: "panel",
        run: () => ide.togglePanel(),
      },
      {
        label: "View: Toggle Sidebar",
        hint: "Ctrl+B",
        icon: "panel",
        run: ide.toggleSidebar,
      },
      {
        label: "View: Toggle AI Panel",
        hint: "Ctrl+Shift+A",
        icon: "ai",
        run: ide.toggleAi,
      },
      {
        label: "View: Show Explorer",
        hint: "Ctrl+Shift+E",
        icon: "file",
        run: () => ide.setView("explorer"),
      },
      {
        label: "View: Search in Files",
        hint: "Ctrl+Shift+F",
        icon: "search",
        run: () => ide.setView("search"),
      },
      {
        label: "View: Show Source Control",
        hint: "Ctrl+Shift+G",
        icon: "git",
        run: () => ide.setView("git"),
      },
      {
        label: "Terminal: Focus Terminal",
        hint: "Ctrl+`",
        icon: "terminal",
        run: () => ide.togglePanel("terminal"),
      },
      {
        label: "AI: Explain Active File",
        icon: "ai",
        run: () => {
          if (!ide.aiOpen) ide.toggleAi();
          ide.sendPrompt("Explain this file");
        },
      },
      {
        label: "AI: Review Active File",
        icon: "ai",
        run: () => {
          if (!ide.aiOpen) ide.toggleAi();
          ide.sendPrompt("Review this file for bugs");
        },
      },
      {
        label: "AI: Write a Test",
        icon: "ai",
        run: () => {
          if (!ide.aiOpen) ide.toggleAi();
          ide.sendPrompt("Write a test for this file");
        },
      },
      {
        label: "AI: Ask About Presence",
        icon: "ai",
        run: () => {
          if (!ide.aiOpen) ide.toggleAi();
          ide.sendPrompt("Why do collaborator cursors drift?");
        },
      },
      {
        label: "AI: New Chat",
        icon: "chat",
        run: ide.newChat,
      },
      {
        label: "Git: Commit All Changes",
        icon: "git",
        run: ide.commit,
      },
      {
        label: "Help: About Project Tachibana",
        icon: "chat",
        run: () => ide.setAbout(true),
      },
    ];

    const paths = [...new Set([...Object.keys(ide.files), ...ide.assets])];
    const files = paths.map<Command>((path) => ({
      label: `Go to File: ${path}`,
      icon: "file",
      hint: "file",
      run: () => ide.openFile(path),
    }));

    const tab = ide.activeTab;
    const markdown: Command[] = [];
    if (tab && isMarkdownPath(tab) && ide.extensions.includes(MARKDOWN_PREVIEW)) {
      markdown.push({
        label: ide.previewTab === tab ? "Markdown: Show Source" : "Markdown: Show Preview",
        hint: "Ctrl+Shift+V",
        icon: "preview",
        run: () => ide.togglePreview(tab),
      });
    }

    void close;
    return [...base, ...markdown, ...files];
  }, [ide]);

  const filtered = commands.filter((command) =>
    command.label.toLowerCase().includes(query.trim().toLowerCase())
  );
  const shown = filtered.slice(0, 40);

  const run = (command?: Command) => {
    if (!command) return;
    command.run();
    ide.setPalette(false);
  };

  const iconFor = (command: Command) => {
    switch (command.icon) {
      case "ai":
        return <Sparkles size={13} color="var(--accent)" />;
      case "git":
        return <GitBranch size={13} color="var(--ink-dim)" />;
      case "search":
        return <Search size={13} color="var(--ink-dim)" />;
      case "terminal":
        return <Terminal size={13} color="var(--ink-dim)" />;
      case "panel":
        return <PanelBottom size={13} color="var(--ink-dim)" />;
      case "chat":
        return <MessageSquarePlus size={13} color="var(--ink-dim)" />;
      case "preview":
        return <Eye size={13} color="var(--ink-dim)" />;
      default:
        if (command.label.startsWith("Go to File:")) {
          const name = command.label.replace("Go to File: ", "");
          return <FileIcon name={name} size={13} />;
        }
        return <FileCode2 size={13} color="var(--ink-dim)" />;
    }
  };

  return (
    <div className="overlay" onMouseDown={() => ide.setPalette(false)}>
      <div className="palette" onMouseDown={(event) => event.stopPropagation()}>
        <input
          ref={input}
          className="palette-input"
          placeholder="Type a command or a file name…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setIndex((i) => Math.min(i + 1, shown.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              run(shown[index]);
            } else if (event.key === "Escape") {
              event.preventDefault();
              ide.setPalette(false);
            }
          }}
        />
        <div className="palette-list" ref={listRef}>
          {shown.map((command, at) => (
            <button
              key={command.label}
              className="palette-row"
              data-sel={at === index}
              onMouseEnter={() => setIndex(at)}
              onClick={() => run(command)}
            >
              {iconFor(command)}
              <span>{command.label}</span>
              {command.hint && <span className="kbd">{command.hint}</span>}
            </button>
          ))}
          {shown.length === 0 && (
            <div className="palette-hint">No command matches “{query}”.</div>
          )}
        </div>
        <div className="palette-hint">
          ↑↓ to move · Enter to run · Esc to close
        </div>
      </div>
    </div>
  );
}
