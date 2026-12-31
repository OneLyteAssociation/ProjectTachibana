import { useMemo, useRef } from "react";
import { oneDarkHighlightStyle } from "@codemirror/theme-one-dark";
import { renderMarkdown } from "../lib/markdown";

// The editor mounts these rules itself. When the preview replaces the editor,
// the page needs the same One Dark rules for the colored code tokens.
const CODE_THEME_CSS = oneDarkHighlightStyle.module?.getRules() ?? "";

type Props = {
  path: string;
  source: string;
  files: Record<string, string>;
  onOpenFile: (path: string) => void;
  onToggleTask: (line: number, column: number) => void;
};

// The rendered page for one Markdown file. It reads the live buffer, so
// edits from you and from collaborators show up at once.
export function MarkdownPreview({
  path,
  source,
  files,
  onOpenFile,
  onToggleTask,
}: Props) {
  // Keep the latest task handler, so the page stays cached until the text
  // changes.
  const toggleRef = useRef(onToggleTask);
  toggleRef.current = onToggleTask;

  const content = useMemo(
    () =>
      renderMarkdown(source, {
        currentPath: path,
        files,
        openFile: onOpenFile,
        onToggleTask: (line, column) => toggleRef.current(line, column),
      }),
    [path, source, files, onOpenFile]
  );

  return (
    <div className="markdown-preview">
      {CODE_THEME_CSS && <style>{CODE_THEME_CSS}</style>}
      <article className="md-body" aria-label={`Preview of ${path}`}>
        {source.trim() ? content : <p className="md-empty">This file is empty.</p>}
      </article>
    </div>
  );
}
