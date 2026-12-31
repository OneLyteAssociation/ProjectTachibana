// What each file is, and which ones this app can run.

import { EditorState, type Extension } from "@codemirror/state";
import { language, StreamLanguage, type Language } from "@codemirror/language";
import { javascript } from "@codemirror/lang-javascript";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { html } from "@codemirror/lang-html";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { cpp } from "@codemirror/lang-cpp";
import { php } from "@codemirror/lang-php";
import { sql } from "@codemirror/lang-sql";
import { xml } from "@codemirror/lang-xml";
import { rust } from "@codemirror/lang-rust";
import { yaml } from "@codemirror/lang-yaml";
import { go } from "@codemirror/lang-go";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";

export type RunKind = "script" | "python" | null;

export type LanguageInfo = {
  label: string;
  run: RunKind;
  extension: () => Extension;
};

const stream = (mode: Parameters<typeof StreamLanguage.define>[0]): Extension =>
  StreamLanguage.define(mode);

const PLAIN: LanguageInfo = { label: "Plain Text", run: null, extension: () => [] };

const BY_EXTENSION: Record<string, LanguageInfo> = {
  ts: { label: "TypeScript", run: "script", extension: () => javascript({ typescript: true }) },
  tsx: { label: "TypeScript React", run: "script", extension: () => javascript({ jsx: true, typescript: true }) },
  js: { label: "JavaScript", run: "script", extension: () => javascript() },
  jsx: { label: "JavaScript React", run: "script", extension: () => javascript({ jsx: true }) },
  mjs: { label: "JavaScript", run: "script", extension: () => javascript() },
  cjs: { label: "JavaScript", run: "script", extension: () => javascript() },
  py: { label: "Python", run: "python", extension: () => python() },
  pyw: { label: "Python", run: "python", extension: () => python() },
  html: { label: "HTML", run: null, extension: () => html() },
  htm: { label: "HTML", run: null, extension: () => html() },
  css: { label: "CSS", run: null, extension: () => css() },
  scss: { label: "SCSS", run: null, extension: () => css() },
  less: { label: "Less", run: null, extension: () => css() },
  json: { label: "JSON", run: null, extension: () => json() },
  jsonc: { label: "JSON", run: null, extension: () => json() },
  md: { label: "Markdown", run: null, extension: () => markdown() },
  mdx: { label: "Markdown", run: null, extension: () => markdown() },
  markdown: { label: "Markdown", run: null, extension: () => markdown() },
  java: { label: "Java", run: null, extension: () => java() },
  c: { label: "C", run: null, extension: () => cpp() },
  h: { label: "C", run: null, extension: () => cpp() },
  cpp: { label: "C++", run: null, extension: () => cpp() },
  cc: { label: "C++", run: null, extension: () => cpp() },
  cxx: { label: "C++", run: null, extension: () => cpp() },
  hpp: { label: "C++", run: null, extension: () => cpp() },
  rs: { label: "Rust", run: null, extension: () => rust() },
  go: { label: "Go", run: null, extension: () => go() },
  php: { label: "PHP", run: null, extension: () => php() },
  sql: { label: "SQL", run: null, extension: () => sql() },
  xml: { label: "XML", run: null, extension: () => xml() },
  svg: { label: "XML", run: null, extension: () => xml() },
  yml: { label: "YAML", run: null, extension: () => yaml() },
  yaml: { label: "YAML", run: null, extension: () => yaml() },
  sh: { label: "Shell", run: null, extension: () => stream(shell) },
  bash: { label: "Shell", run: null, extension: () => stream(shell) },
  zsh: { label: "Shell", run: null, extension: () => stream(shell) },
  rb: { label: "Ruby", run: null, extension: () => stream(ruby) },
  lua: { label: "Lua", run: null, extension: () => stream(lua) },
  toml: { label: "TOML", run: null, extension: () => stream(toml) },
  txt: PLAIN,
};

const BY_NAME: Record<string, LanguageInfo> = {
  Dockerfile: { label: "Dockerfile", run: null, extension: () => stream(dockerFile) },
  Makefile: { label: "Makefile", run: null, extension: () => [] },
};

export function languageInfo(path: string | null): LanguageInfo {
  if (!path) return PLAIN;
  const name = path.split("/").pop() ?? path;
  const byName = BY_NAME[name];
  if (byName) return byName;
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return BY_EXTENSION[ext] ?? PLAIN;
}

export function languageExtension(path: string): Extension {
  return languageInfo(path).extension();
}

export function languageLabel(path: string | null): string {
  return languageInfo(path).label;
}

export function runKind(path: string | null): RunKind {
  return languageInfo(path).run;
}

export function canRun(path: string | null): boolean {
  return runKind(path) !== null;
}

export function isMarkdownPath(path: string | null): boolean {
  if (!path) return false;
  const name = path.split("/").pop() ?? path;
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return ext === "md" || ext === "mdx" || ext === "markdown";
}

// Fence info strings (```ts) to the file extensions this app can parse.
// Names the app has no parser for stay plain text.
const CODE_TAGS: Record<string, string> = {
  js: "js",
  javascript: "js",
  node: "js",
  mjs: "js",
  cjs: "js",
  jsx: "jsx",
  ts: "ts",
  typescript: "ts",
  tsx: "tsx",
  py: "py",
  python: "py",
  python3: "py",
  html: "html",
  htm: "html",
  xml: "xml",
  svg: "xml",
  css: "css",
  scss: "scss",
  less: "less",
  json: "json",
  jsonc: "json",
  md: "md",
  markdown: "md",
  mdx: "mdx",
  java: "java",
  c: "c",
  h: "h",
  cpp: "cpp",
  "c++": "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "hpp",
  rs: "rs",
  rust: "rs",
  go: "go",
  golang: "go",
  php: "php",
  sql: "sql",
  mysql: "sql",
  postgres: "sql",
  postgresql: "sql",
  sqlite: "sql",
  yaml: "yaml",
  yml: "yml",
  sh: "sh",
  bash: "bash",
  zsh: "zsh",
  shell: "sh",
  console: "sh",
  rb: "rb",
  ruby: "rb",
  lua: "lua",
  toml: "toml",
};

const codeParsers = new Map<string, Language | null>();

// The parser for a fenced code block, from its info string.
export function codeLanguage(tag: string): Language | null {
  const name = tag.trim().toLowerCase();
  if (codeParsers.has(name)) return codeParsers.get(name) ?? null;
  const path =
    name === "dockerfile" || name === "docker"
      ? "Dockerfile"
      : CODE_TAGS[name]
        ? `block.${CODE_TAGS[name]}`
        : null;
  const lang = path
    ? EditorState.create({
        doc: "",
        extensions: [languageExtension(path)],
      }).facet(language)
    : null;
  codeParsers.set(name, lang);
  return lang;
}
