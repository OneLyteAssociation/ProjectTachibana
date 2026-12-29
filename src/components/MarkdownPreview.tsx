import { useMemo } from "react";
import { renderMarkdown } from "../lib/markdown";

type Props = {
  path: string;
  source: string;
  files: Record<string, string>;
  onOpenFile: (path: string) => void;
};

// The rendered page for one Markdown file. It reads the live buffer, so
// edits from you and from collaborators show up at once.
export function MarkdownPreview({ path, source, files, onOpenFile }: Props) {
  const content = useMemo(
    () => renderMarkdown(source, { currentPath: path, files, openFile: onOpenFile }),
    [path, source, files, onOpenFile]
  );

  return (
    <div className="markdown-preview">
      <article className="md-body" aria-label={`Preview of ${path}`}>
        {source.trim() ? content : <p className="md-empty">This file is empty.</p>}
      </article>
    </div>
  );
}
