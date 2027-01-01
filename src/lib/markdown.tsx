// A small Markdown renderer for the preview pane. It turns Markdown text into
// React nodes and never injects raw HTML, so a file cannot run scripts here.

import { Fragment, type ReactNode } from "react";
import { highlightTree } from "@lezer/highlight";
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark";
import { codeLanguage } from "./languages";

export type MarkdownOptions = {
  currentPath?: string;
  files?: Record<string, string>;
  // Paths of PNG and JPEG files in the workspace. Their bytes stay out of the
  // text state and load from assetUrl() when the picture is shown.
  assets?: string[];
  assetUrl?: (path: string) => string | null;
  openFile?: (path: string) => void;
  onToggleTask?: (line: number, column: number) => void;
};

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[ \t]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const HR = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const QUOTE = /^ {0,3}> ?(.*)$/;
const LIST_ITEM = /^(\s*)([-+*]|\d{1,9}[.)])(?:[ \t]+(.*)|[ \t]*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/;
const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;

export function renderMarkdown(
  source: string,
  options: MarkdownOptions = {}
): ReactNode {
  return <Fragment>{parseBlocks(source, options)}</Fragment>;
}

// Flip one task marker in the source text. The line and column point at the
// "[" of the marker, so quotes and indentation around it stay the same.
export function toggleTask(source: string, line: number, column: number): string {
  const parts = source.split(/(\r\n|\n|\r)/);
  const index = line * 2;
  const text = parts[index];
  if (text === undefined) return source;
  if (text[column] !== "[" || text[column + 2] !== "]") return source;
  const mark = text[column + 1];
  if (mark !== " " && mark !== "x" && mark !== "X") return source;
  const next = mark === " " ? "x" : " ";
  parts[index] = text.slice(0, column + 1) + next + text.slice(column + 2);
  return parts.join("");
}

// Very long blocks stay plain text so the page does not freeze.
const MAX_HIGHLIGHT = 20000;

// Color a fenced code block with the editor's One Dark highlight style.
// MarkdownPreview mounts the style's CSS rules for these spans.
function highlightCode(code: string, tag: string): ReactNode {
  const language = tag ? codeLanguage(tag) : null;
  if (!language || code.length > MAX_HIGHLIGHT) return code;
  try {
    const tree = language.parser.parse(code);
    const parts: ReactNode[] = [];
    let pos = 0;
    let key = 0;
    highlightTree(tree, oneDarkHighlightStyle, (from, to, classes) => {
      if (from > pos) parts.push(code.slice(pos, from));
      parts.push(
        <span key={`tok-${key++}`} className={classes}>
          {code.slice(from, to)}
        </span>
      );
      pos = to;
    });
    if (pos < code.length) parts.push(code.slice(pos));
    return parts;
  } catch {
    return code;
  }
}

function isBlockStart(line: string): boolean {
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    HR.test(line) ||
    QUOTE.test(line) ||
    LIST_ITEM.test(line)
  );
}

type LineOrigin = { line: number; column: number };

// Some blocks (lists, blockquotes) build their text from other lines. This
// origin marks lines that cannot be tied back to a place in the file.
const NO_ORIGIN: LineOrigin = { line: -1, column: -1 };

function parseBlocks(
  source: string,
  options: MarkdownOptions,
  origin?: LineOrigin[]
): ReactNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;

  // Where a line of this block sits in the file. A blockquote line keeps the
  // columns it had before the quote mark was removed.
  const at = (index: number): LineOrigin =>
    origin ? origin[index] ?? NO_ORIGIN : { line: index, column: 0 };

  const push = (node: ReactNode) => {
    out.push(<Fragment key={`b${key++}`}>{node}</Fragment>);
  };

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1];
      const lang = fence[2];
      const char = marker[0] === "`" ? "`" : "~";
      const closer = new RegExp(`^ {0,3}${char}{${marker.length},}[ \\t]*$`);
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        if (closer.test(lines[i])) {
          i++;
          break;
        }
        body.push(lines[i]);
        i++;
      }
      push(
        <div className="md-code">
          {lang && <span className="md-code-lang">{lang}</span>}
          <pre>
            <code>{highlightCode(body.join("\n"), lang)}</code>
          </pre>
        </div>
      );
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      push(headingNode(heading[1].length, (heading[2] ?? "").trim(), options));
      i++;
      continue;
    }

    if (HR.test(line)) {
      push(<hr />);
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      const map: LineOrigin[] = [];
      while (i < lines.length) {
        const match = QUOTE.exec(lines[i]);
        if (!match) break;
        const start = at(i);
        body.push(match[1]);
        map.push({
          line: start.line,
          column: start.column + (lines[i].length - match[1].length),
        });
        i++;
      }
      push(
        <blockquote>{parseBlocks(body.join("\n"), options, map)}</blockquote>
      );
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const header = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map(cellAlign);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        if (isBlockStart(lines[i]) && !lines[i].trim().startsWith("|")) break;
        rows.push(splitRow(lines[i]));
        i++;
      }
      push(
        <div className="md-table-wrap">
          <table>
            <thead>
              <tr>
                {header.map((cell, column) => (
                  <th key={column} style={alignStyle(aligns[column])}>
                    {inline(cell, options, `th-${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            {rows.length > 0 && (
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r}>
                    {header.map((_, column) => (
                      <td key={column} style={alignStyle(aligns[column])}>
                        {inline(row[column] ?? "", options, `td-${r}-${column}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
      );
      continue;
    }

    if (matchListItem(line)) {
      const parsed = parseList(lines, i, options, at);
      parsed.nodes.forEach((node) => out.push(node));
      i = parsed.next;
      continue;
    }

    // A paragraph, or a heading underlined with === or ---.
    const para: string[] = [];
    let setext = 0;
    while (i < lines.length) {
      const cur = lines[i];
      if (!cur.trim()) break;
      if (para.length > 0) {
        const underline = SETEXT.exec(cur);
        if (underline) {
          setext = underline[1][0] === "=" ? 1 : 2;
          i++;
          break;
        }
        if (isBlockStart(cur)) break;
      }
      para.push(cur);
      i++;
    }
    if (para.length === 0) {
      i++;
      continue;
    }

    const text = para.join(" ").trim();
    if (setext > 0) {
      push(headingNode(setext, text, options));
    } else {
      const content: ReactNode[] = [];
      para.forEach((raw, index) => {
        if (index > 0) {
          const previous = para[index - 1];
          const hard = / {2,}$/.test(previous) || /\\$/.test(previous);
          content.push(hard ? <br key={`br-${key}-${index}`} /> : " ");
        }
        const clean = raw.replace(/\\$/, "").replace(/[ \t]+$/, "");
        content.push(...inline(clean.trim(), options, `p${key}-${index}`));
      });
      push(<p>{content}</p>);
    }
  }

  return out;
}

function headingNode(level: number, text: string, options: MarkdownOptions): ReactNode {
  const id = `md-${slugify(plainText(text))}`;
  const inner = inline(text, options, `h${level}-${id}`);
  switch (level) {
    case 1:
      return (
        <h1 id={id} className="md-heading">
          {inner}
        </h1>
      );
    case 2:
      return (
        <h2 id={id} className="md-heading">
          {inner}
        </h2>
      );
    case 3:
      return (
        <h3 id={id} className="md-heading">
          {inner}
        </h3>
      );
    case 4:
      return (
        <h4 id={id} className="md-heading">
          {inner}
        </h4>
      );
    case 5:
      return (
        <h5 id={id} className="md-heading">
          {inner}
        </h5>
      );
    default:
      return (
        <h6 id={id} className="md-heading">
          {inner}
        </h6>
      );
  }
}

/* ── Lists ──────────────────────────────────────────────────────────── */

type ListFrame = {
  ordered: boolean;
  start: number;
  indent: number;
  items: ListItem[];
};

type ListItem = {
  lines: string[];
  task: boolean;
  checked: boolean;
  line: number;
  column: number;
  lists: ListFrame[];
};

type ListMatch = {
  indent: number;
  ordered: boolean;
  start: number;
  text: string;
  textStart: number;
};

function indentWidth(prefix: string): number {
  let width = 0;
  for (const ch of prefix) width += ch === "\t" ? 4 : 1;
  return width;
}

function leadingWidth(line: string): number {
  const match = /^\s*/.exec(line);
  return indentWidth(match ? match[0] : "");
}

function matchListItem(line: string): ListMatch | null {
  const match = LIST_ITEM.exec(line);
  if (!match) return null;
  const marker = match[2];
  const ordered = /\d/.test(marker);
  const text = match[3] ?? "";
  return {
    indent: indentWidth(match[1]),
    ordered,
    start: ordered ? parseInt(marker, 10) : 1,
    text,
    textStart: line.length - text.length,
  };
}

function readTask(line: string): { task: boolean; checked: boolean; text: string } {
  const match = /^\[([ xX])\][ \t]+(.*)$/.exec(line);
  if (!match) return { task: false, checked: false, text: line };
  return { task: true, checked: match[1].toLowerCase() === "x", text: match[2] };
}

function parseList(
  lines: string[],
  start: number,
  options: MarkdownOptions,
  lineAt: (index: number) => LineOrigin
): { nodes: ReactNode[]; next: number } {
  const tops: ListFrame[] = [];
  const stack: ListFrame[] = [];
  let current: ListItem | null = null;
  let i = start;

  const newFrame = (match: ListMatch): ListFrame => ({
    ordered: match.ordered,
    start: match.start,
    indent: match.indent,
    items: [],
  });

  const addItem = (frame: ListFrame, match: ListMatch, index: number): ListItem => {
    const task = readTask(match.text);
    const start = lineAt(index);
    const item: ListItem = {
      lines: [task.text],
      task: task.task,
      checked: task.checked,
      line: start.line,
      column: start.column + match.textStart,
      lists: [],
    };
    frame.items.push(item);
    return item;
  };

  while (i < lines.length) {
    const line = lines[i];
    const top = stack[stack.length - 1];

    if (!line.trim()) {
      // A blank line keeps the list open when more items follow.
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j >= lines.length) break;
      const nextItem = matchListItem(lines[j]);
      if (top && nextItem && nextItem.indent >= top.indent) {
        i++;
        continue;
      }
      if (top && current && leadingWidth(lines[j]) > top.indent) {
        i++;
        continue;
      }
      break;
    }

    const match = matchListItem(line);
    if (match) {
      if (stack.length === 0) {
        const frame = newFrame(match);
        tops.push(frame);
        stack.push(frame);
        current = addItem(frame, match, i);
        i++;
        continue;
      }

      while (stack.length > 0 && match.indent < stack[stack.length - 1].indent) {
        stack.pop();
      }

      if (stack.length === 0) {
        const frame = newFrame(match);
        tops.push(frame);
        stack.push(frame);
        current = addItem(frame, match, i);
        i++;
        continue;
      }

      const frame = stack[stack.length - 1];
      if (match.indent > frame.indent) {
        // A nested list under the last item.
        const child = newFrame(match);
        const owner = frame.items[frame.items.length - 1];
        owner.lists.push(child);
        stack.push(child);
        current = addItem(child, match, i);
        i++;
        continue;
      }

      if (match.ordered !== frame.ordered) {
        // The other list kind starts at this level.
        stack.pop();
        const next = newFrame(match);
        const parent = stack[stack.length - 1];
        if (parent) {
          const owner = parent.items[parent.items.length - 1];
          owner.lists.push(next);
        } else {
          tops.push(next);
        }
        stack.push(next);
        current = addItem(next, match, i);
        i++;
        continue;
      }

      current = addItem(frame, match, i);
      i++;
      continue;
    }

    // Not a list line: continuation text of the current item.
    if (current && top && leadingWidth(line) > top.indent) {
      current.lines.push(line.trim());
      i++;
      continue;
    }
    if (current && top && !isBlockStart(line) && !SETEXT.test(line)) {
      current.lines.push(line.trim());
      i++;
      continue;
    }
    break;
  }

  const renderFrame = (frame: ListFrame, key: string): ReactNode => {
    const Tag = frame.ordered ? "ol" : "ul";
    return (
      <Tag key={key} start={frame.ordered && frame.start !== 1 ? frame.start : undefined}>
        {frame.items.map((item, index) => {
          const itemKey = `${key}-i${index}`;
          const toggle =
            item.task && item.line >= 0 ? options.onToggleTask : undefined;
          return (
            <li key={itemKey} className={item.task ? "md-task" : undefined}>
              {item.task && (
                <input
                  type="checkbox"
                  checked={item.checked}
                  readOnly={!toggle}
                  tabIndex={toggle ? undefined : -1}
                  aria-label={item.checked ? "Done" : "To do"}
                  onChange={
                    toggle ? () => toggle(item.line, item.column) : undefined
                  }
                />
              )}
              {item.lines.length === 1
                ? inline(item.lines[0], options, `${itemKey}-t`)
                : parseBlocks(item.lines.join("\n"), options, [])}
              {item.lists.map((child, childIndex) =>
                renderFrame(child, `${itemKey}-l${childIndex}`)
              )}
            </li>
          );
        })}
      </Tag>
    );
  };

  const nodes: ReactNode[] = tops.map((frame, index) =>
    renderFrame(frame, `list-${start}-${index}`)
  );

  return { nodes, next: i };
}

/* ── Tables ─────────────────────────────────────────────────────────── */

function splitRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  return text
    .replace(/\\\|/g, "\u0000")
    .split("|")
    .map((cell) => cell.trim().replace(/\u0000/g, "|"));
}

function cellAlign(cell: string): "left" | "center" | "right" | undefined {
  const value = cell.trim();
  if (/^:-+:$/.test(value)) return "center";
  if (/^-+:$/.test(value)) return "right";
  if (/^:-+$/.test(value)) return "left";
  return undefined;
}

function alignStyle(align?: "left" | "center" | "right") {
  return align ? { textAlign: align } : undefined;
}

/* ── Inline text ────────────────────────────────────────────────────── */

function inline(text: string, options: MarkdownOptions, prefix = "i"): ReactNode[] {
  const nodes: ReactNode[] = [];
  let plain = "";
  let seq = 0;

  const key = () => `${prefix}-${seq++}`;
  const flush = () => {
    if (plain) {
      nodes.push(plain);
      plain = "";
    }
  };
  const add = (node: ReactNode) => {
    flush();
    nodes.push(node);
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // Backslash escape.
    if (ch === "\\" && i + 1 < text.length && /[\\`*_{}\[\]()#+\-.!~|<>]/.test(text[i + 1])) {
      plain += text[i + 1];
      i += 2;
      continue;
    }

    // Inline code.
    if (ch === "`") {
      let run = 1;
      while (text[i + run] === "`") run++;
      const ticks = "`".repeat(run);
      const end = text.indexOf(ticks, i + run);
      if (end !== -1) {
        let code = text.slice(i + run, end);
        if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) {
          code = code.slice(1, -1);
        }
        add(<code key={key()}>{code}</code>);
        i = end + run;
        continue;
      }
      plain += ticks;
      i += run;
      continue;
    }

    // Image.
    if (ch === "!" && text[i + 1] === "[") {
      const parsed = parseLinkAt(text, i + 1);
      if (parsed) {
        const alt = plainText(parsed.label);
        const src = parsed.url.trim();
        const image = imageNode(src, alt, key(), options);
        if (image) add(image);
        else plain += alt || src;
        i = parsed.end;
        continue;
      }
    }

    // Link.
    if (ch === "[") {
      const parsed = parseLinkAt(text, i);
      if (parsed) {
        add(renderLink(parsed.label, parsed.url, key(), options));
        i = parsed.end;
        continue;
      }
    }

    // Autolink: <https://…> or <name@example.com>.
    if (ch === "<") {
      const match =
        /^<([a-zA-Z][a-zA-Z0-9+.-]{1,20}:[^<>\s]+|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/.exec(
          text.slice(i)
        );
      if (match) {
        const href = /^[a-z][a-z0-9+.-]*:/i.test(match[1]) ? match[1] : `mailto:${match[1]}`;
        add(
          <a key={key()} href={href} target="_blank" rel="noreferrer">
            {match[1]}
          </a>
        );
        i += match[0].length;
        continue;
      }
    }

    // Bare http(s) link.
    if ((ch === "h" || ch === "H") && /^https?:\/\//i.test(text.slice(i, i + 8))) {
      const prev = i === 0 ? "" : text[i - 1];
      if (!prev || /[\s(]/.test(prev)) {
        let j = i;
        let depth = 0;
        while (j < text.length && !/[\s<>]/.test(text[j])) {
          if (text[j] === "(") depth++;
          else if (text[j] === ")") {
            if (depth === 0) break;
            depth--;
          }
          j++;
        }
        let raw = text.slice(i, j);
        while (/[.,;:!?]$/.test(raw)) raw = raw.slice(0, -1);
        if (/^https?:\/\/\S+$/i.test(raw)) {
          add(
            <a key={key()} href={raw} target="_blank" rel="noreferrer">
              {raw}
            </a>
          );
          i += raw.length;
          continue;
        }
      }
    }

    // Strikethrough.
    if (ch === "~" && text[i + 1] === "~") {
      const end = text.indexOf("~~", i + 2);
      if (end > i + 2) {
        add(<del key={key()}>{inline(text.slice(i + 2, end), options, key())}</del>);
        i = end + 2;
        continue;
      }
    }

    // Bold, italic, and both.
    if (ch === "*" || ch === "_") {
      const before = i > 0 ? text[i - 1] : "";
      const triple = text[i + 1] === ch && text[i + 2] === ch;
      const double = !triple && text[i + 1] === ch;
      const marker = triple ? ch.repeat(3) : double ? ch + ch : ch;
      const after = text[i + marker.length] ?? "";
      const intraword = ch === "_" && /\w/.test(before);
      if (!intraword && after && !/\s/.test(after)) {
        const end = findClosing(text, i + marker.length, marker);
        if (end > i + marker.length) {
          const inner = inline(text.slice(i + marker.length, end), options, key());
          const elementKey = key();
          if (triple) {
            add(
              <strong key={elementKey}>
                <em>{inner}</em>
              </strong>
            );
          } else if (double) {
            add(<strong key={elementKey}>{inner}</strong>);
          } else {
            add(<em key={elementKey}>{inner}</em>);
          }
          i = end + marker.length;
          continue;
        }
      }
      plain += ch;
      i++;
      continue;
    }

    plain += ch;
    i++;
  }

  flush();
  return nodes;
}

function findClosing(text: string, from: number, marker: string): number {
  const char = marker[0];
  let at = from;
  while (at < text.length) {
    const found = text.indexOf(marker, at);
    if (found < 0) return -1;
    // A single marker must not land inside a run of the same character.
    if (
      marker.length === 1 &&
      (text[found + 1] === char || text[found - 1] === char)
    ) {
      at = found + 1;
      continue;
    }
    const before = text[found - 1] ?? "";
    const after = text[found + marker.length] ?? "";
    if (before && !/\s/.test(before)) {
      if (char === "_" && /\w/.test(after)) {
        at = found + 1;
        continue;
      }
      return found;
    }
    at = found + 1;
  }
  return -1;
}

type ParsedLink = { label: string; url: string; end: number };

function parseLinkAt(text: string, start: number): ParsedLink | null {
  if (text[start] !== "[") return null;

  let depth = 0;
  let close = -1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close < 0 || text[close + 1] !== "(") return null;

  let i = close + 2;
  while (i < text.length && /\s/.test(text[i])) i++;

  let url = "";
  let end = -1;

  if (text[i] === "<") {
    const gt = text.indexOf(">", i + 1);
    if (gt < 0) return null;
    url = text.slice(i + 1, gt);
    const paren = text.indexOf(")", gt + 1);
    if (paren < 0) return null;
    end = paren + 1;
  } else {
    let depthParen = 0;
    let j = i;
    for (; j < text.length; j++) {
      const c = text[j];
      if (c === "\\") {
        j++;
        continue;
      }
      if (c === "(") depthParen++;
      else if (c === ")") {
        if (depthParen === 0) break;
        depthParen--;
      } else if (/\s/.test(c) && depthParen === 0) {
        break;
      }
    }
    url = text.slice(i, j).replace(/\\([()])/g, "$1");
    let k = j;
    while (k < text.length && /\s/.test(text[k])) k++;
    if (text[k] === '"' || text[k] === "'") {
      const quote = text[k];
      const quoteEnd = text.indexOf(quote, k + 1);
      if (quoteEnd > 0) k = quoteEnd + 1;
    }
    while (k < text.length && /\s/.test(text[k])) k++;
    if (text[k] !== ")") {
      const fallback = text.indexOf(")", j);
      if (fallback < 0) return null;
      end = fallback + 1;
    } else {
      end = k + 1;
    }
  }

  return { label: text.slice(start + 1, close), url, end };
}

function safeUrl(raw: string): string | null {
  if (!raw) return null;
  if (/^(https?:|mailto:)/i.test(raw)) return raw;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  return raw;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolvePath(currentPath: string | undefined, target: string): string {
  const clean = target.split("#")[0].split("?")[0];
  const parts =
    clean.startsWith("/") || !currentPath ? [] : currentPath.split("/").slice(0, -1);
  for (const part of clean.replace(/^\/+/, "").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

/* ── Images ─────────────────────────────────────────────────────────── */

// Very large pictures stay as plain alt text so the page does not freeze.
const MAX_SVG = 500_000;

// A web image, or an SVG, PNG or JPEG file in the workspace by relative
// path. SVG text becomes a data URL; PNG and JPEG bytes load from their own
// same-origin URL. Either way the browser draws an <img> tag, and the page
// never gets raw HTML.
function imageNode(
  raw: string,
  alt: string,
  key: string,
  options: MarkdownOptions
): ReactNode | null {
  if (/^https?:\/\//i.test(raw)) {
    return <img key={key} src={raw} alt={alt} loading="lazy" decoding="async" />;
  }
  // Other schemes (data:, javascript:, file:) and empty paths do not load.
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  const target = resolvePath(options.currentPath, decode(raw));
  if (/\.svg$/i.test(target)) {
    if (
      !options.files ||
      !Object.prototype.hasOwnProperty.call(options.files, target)
    ) {
      return null;
    }
    const url = svgDataUrl(options.files[target]);
    if (!url) return null;
    return <img key={key} src={url} alt={alt} loading="lazy" decoding="async" />;
  }
  if (
    /\.(png|jpe?g)$/i.test(target) &&
    options.assets?.includes(target) &&
    options.assetUrl
  ) {
    const url = options.assetUrl(target);
    if (!url) return null;
    return <img key={key} src={url} alt={alt} loading="lazy" decoding="async" />;
  }
  return null;
}

// Turn one SVG file into a data URL. Anything that is not a plain SVG
// picture, or that carries script, stays as alt text.
function svgDataUrl(source: string): string | null {
  const text = source.replace(/^\uFEFF/, "").trim();
  if (!text || text.length > MAX_SVG) return null;
  const start =
    /^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i;
  if (!start.test(text)) return null;
  if (
    /<script[\s>]/i.test(text) ||
    /<foreignObject[\s>]/i.test(text) ||
    /javascript:/i.test(text)
  ) {
    return null;
  }
  try {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  } catch {
    return null;
  }
}

function renderLink(
  label: string,
  rawUrl: string,
  key: string,
  options: MarkdownOptions
): ReactNode {
  const url = rawUrl.trim();
  const content = inline(label, options, `${key}-l`);
  const safe = safeUrl(url);

  if (!safe) {
    return (
      <span key={key} className="md-link-missing" title="This link is not allowed">
        {content}
      </span>
    );
  }

  if (/^(https?:|mailto:)/i.test(safe)) {
    return (
      <a key={key} href={safe} target="_blank" rel="noreferrer">
        {content}
      </a>
    );
  }

  if (safe.startsWith("#")) {
    return (
      <a
        key={key}
        href={safe}
        onClick={(event) => {
          event.preventDefault();
          const id = `md-${slugify(decode(safe.slice(1)))}`;
          const root = event.currentTarget.closest(".markdown-preview");
          const target = root?.querySelector(`[id="${id}"]`);
          target?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      >
        {content}
      </a>
    );
  }

  const target = resolvePath(options.currentPath, decode(safe));
  if (
    options.files &&
    Object.prototype.hasOwnProperty.call(options.files, target) &&
    options.openFile
  ) {
    const open = options.openFile;
    return (
      <a
        key={key}
        href={`#${target}`}
        className="md-file-link"
        title={`Open ${target} in the editor`}
        onClick={(event) => {
          event.preventDefault();
          open(target);
        }}
      >
        {content}
      </a>
    );
  }

  return (
    <span
      key={key}
      className="md-link-missing"
      title={`${target} is not in this workspace`}
    >
      {content}
    </span>
  );
}

/* ── Small helpers ──────────────────────────────────────────────────── */

function plainText(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .trim();
}

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return slug || "section";
}
