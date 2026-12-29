// The extension list and which ones this browser turned on.

export type ExtensionInfo = {
  name: string;
  glyph: string;
  color: string;
  desc: string;
};

export const MARKDOWN_PREVIEW = "Markdown Preview";

export const EXTENSIONS: ExtensionInfo[] = [
  {
    name: "Tachibana Agent",
    glyph: "T",
    color: "var(--accent)",
    desc: "Inline proposals, review and apply without leaving the buffer.",
  },
  {
    name: "Live Presence",
    glyph: "P",
    color: "var(--green)",
    desc: "Shared cursors, follow mode and a room for every workspace.",
  },
  {
    name: MARKDOWN_PREVIEW,
    glyph: "MD",
    color: "var(--violet)",
    desc: "Render Markdown files as formatted pages that update as you edit.",
  },
  {
    name: "Typescript Fast",
    glyph: "TS",
    color: "var(--blue)",
    desc: "Type checks on save, inline diagnostics in the gutter.",
  },
  {
    name: "Citrus Theme",
    glyph: "C",
    color: "var(--yellow)",
    desc: "The warm dark theme that ships with Project Tachibana.",
  },
];

const STORE = "tachibana.extensions";

const DEFAULT_INSTALLED = ["Tachibana Agent", "Live Presence", MARKDOWN_PREVIEW];

export function readExtensions(): string[] {
  try {
    const raw = window.localStorage.getItem(STORE);
    if (raw === null) return [...DEFAULT_INSTALLED];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_INSTALLED];
    const known = new Set(EXTENSIONS.map((ext) => ext.name));
    return parsed.filter(
      (item): item is string => typeof item === "string" && known.has(item)
    );
  } catch {
    return [...DEFAULT_INSTALLED];
  }
}

export function writeExtensions(list: string[]) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(list));
  } catch {
    // A blocked storage still keeps the list for this tab.
  }
}
