import { useEffect, useRef } from "react";
import { EditorState, StateField, StateEffect, Compartment } from "@codemirror/state";
import {
  EditorView,
  Decoration,
  WidgetType,
  type DecorationSet,
} from "@codemirror/view";
import { basicSetup } from "codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { oneDark } from "@codemirror/theme-one-dark";
import type { Extension } from "@codemirror/state";
import type { Collaborator } from "../lib/ai";

/* ── remote cursors ─────────────────────────────────────────────────── */

class NameTag extends WidgetType {
  constructor(private name: string, private color: string, private status: string) {
    super();
  }
  toDOM() {
    const tag = document.createElement("span");
    tag.className = "cm-remote-tag";
    tag.textContent = this.name;
    tag.style.background = this.color;
    tag.title = `${this.name} · ${this.status}`;
    return tag;
  }
  ignoreEvent() {
    return true;
  }
}

const setPresence = StateEffect.define<Collaborator[]>();

function tint(hex: string, alpha: number) {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function presenceDecorations(state: EditorState, people: Collaborator[]): DecorationSet {
  const marks = [];
  for (const person of people) {
    const lineNo = Math.min(Math.max(person.line, 1), state.doc.lines);
    const line = state.doc.line(lineNo);
    marks.push(
      Decoration.line({
        attributes: {
          style: `background:${tint(person.color, 0.08)}; box-shadow: inset 2px 0 0 ${person.color};`,
        },
      }).range(line.from)
    );
    marks.push(
      Decoration.widget({
        widget: new NameTag(person.name.split(" ")[0], person.color, person.status),
        side: -1,
      }).range(line.from)
    );
  }
  return Decoration.set(marks, true);
}

const presenceField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setPresence)) next = presenceDecorations(tr.state, effect.value);
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/* ── language ───────────────────────────────────────────────────────── */

function languageFor(path: string): Extension {
  const ext = path.split(".").pop() ?? "";
  if (ext === "tsx") return javascript({ jsx: true, typescript: true });
  if (ext === "ts") return javascript({ typescript: true });
  if (ext === "jsx") return javascript({ jsx: true });
  if (ext === "js") return javascript();
  if (ext === "css") return css();
  if (ext === "json") return json();
  if (ext === "md") return markdown();
  return [];
}

const theme = EditorView.theme({
  "&": { backgroundColor: "var(--shell)", color: "var(--ink)" },
  ".cm-content": { caretColor: "var(--accent)" },
  "&.cm-focused .cm-matchingBracket": {
    backgroundColor: "rgba(18, 238, 180, 0.18)",
    outline: "1px solid rgba(18, 238, 180, 0.35)",
  },
});

const highlight = EditorView.theme({
  ".cm-selectionMatch": { backgroundColor: "rgba(18, 238, 180, 0.12)" },
});

/* ── component ──────────────────────────────────────────────────────── */

type Props = {
  path: string;
  value: string;
  collaborators: Collaborator[];
  onChange: (value: string) => void;
  onCursor: (line: number, col: number) => void;
};

export function CodeEditor({ path, value, collaborators, onChange, onCursor }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const language = useRef(new Compartment());
  const handlers = useRef({ onChange, onCursor });
  const applying = useRef(false);

  useEffect(() => {
    handlers.current = { onChange, onCursor };
  }, [onChange, onCursor]);

  useEffect(() => {
    if (!host.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        language.current.of(languageFor(path)),
        oneDark,
        theme,
        highlight,
        presenceField,
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applying.current) {
            handlers.current.onChange(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            handlers.current.onCursor(line.number, head - line.from + 1);
          }
        }),
      ],
    });
    const instance = new EditorView({ state, parent: host.current });
    view.current = instance;
    return () => {
      instance.destroy();
      view.current = null;
    };
    // The parent re-mounts this component when the file changes (key={path}).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconfigure the language without rebuilding the editor.
  useEffect(() => {
    view.current?.dispatch({
      effects: language.current.reconfigure(languageFor(path)),
    });
  }, [path]);

  // Push changes that come from outside (AI proposals, reset).
  useEffect(() => {
    const instance = view.current;
    if (!instance) return;
    if (instance.state.doc.toString() === value) return;
    applying.current = true;
    instance.dispatch({
      changes: { from: 0, to: instance.state.doc.length, insert: value },
      selection: { anchor: Math.min(instance.state.selection.main.head, value.length) },
    });
    applying.current = false;
    instance.focus();
  }, [value]);

  // Move collaborator markers.
  useEffect(() => {
    view.current?.dispatch({ effects: setPresence.of(collaborators) });
  }, [collaborators]);

  return <div className="editor-host" ref={host} />;
}
