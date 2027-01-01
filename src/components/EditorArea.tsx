import { ChevronRight, Code, Eye, X } from "lucide-react";
import { assetUrl } from "../lib/collab";
import { MARKDOWN_PREVIEW } from "../lib/extensions";
import { isMarkdownPath } from "../lib/languages";
import { toggleTask } from "../lib/markdown";
import { dirtyFiles, useIde } from "../lib/store";
import { AssetPreview } from "./AssetPreview";
import { CodeEditor } from "./CodeEditor";
import { MarkdownPreview } from "./MarkdownPreview";
import { BottomPanel } from "./BottomPanel";

export function EditorArea() {
  const ide = useIde();
  const path = ide.activeTab;
  const dirty = dirtyFiles(ide);
  const canPreview =
    path !== null &&
    isMarkdownPath(path) &&
    ide.extensions.includes(MARKDOWN_PREVIEW);
  const previewing = canPreview && ide.previewTab === path;
  const isAsset = path !== null && ide.assets.includes(path);

  const guests = path
    ? ide.collaborators.filter((person) => person.file === path)
    : [];

  return (
    <section className="editor-area">
      <div className="tabstrip">
        {ide.openTabs.map((tab) => {
          const isActive = tab === ide.activeTab;
          const isDirty = dirty.includes(tab);
          const here = ide.collaborators.filter((person) => person.file === tab);
          return (
            <div
              key={tab}
              className="tab"
              data-active={isActive}
              onClick={() => ide.openFile(tab)}
              onAuxClick={(event) => {
                if (event.button === 1) ide.closeTab(tab);
              }}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              onKeyDown={(event) => event.key === "Enter" && ide.openFile(tab)}
            >
              {here.length > 0 && (
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 99,
                    background: here[0].color,
                    flexShrink: 0,
                  }}
                />
              )}
              <span className="tab-title">{tab.split("/").pop()}</span>
              {isDirty && !here.length && <span className="tab-dirty" />}
              <button
                className="tab-close"
                title={isDirty ? "Unsaved changes" : "Close"}
                onClick={(event) => {
                  event.stopPropagation();
                  ide.closeTab(tab);
                }}
              >
                <X size={11} />
              </button>
            </div>
          );
        })}
      </div>

      {path ? (
        <>
          <div className="breadcrumbs">
            <div className="crumb-path">
              {path.split("/").map((part, index) => (
                <span key={part + index} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                  {index > 0 && <ChevronRight size={10} className="crumb-sep" />}
                  <span>{part}</span>
                </span>
              ))}
            </div>
            {guests.length > 0 && (
              <span style={{ marginLeft: 10, color: guests[0].color }}>
                {guests.map((person) => person.name.split(" ")[0]).join(", ")} here
              </span>
            )}
            {canPreview && (
              <button
                className="btn btn-ghost md-toggle"
                data-on={previewing}
                aria-pressed={previewing}
                title={previewing ? "Show the Markdown source (Ctrl+Shift+V)" : "Preview the rendered Markdown (Ctrl+Shift+V)"}
                onClick={() => ide.togglePreview(path)}
              >
                {previewing ? <Code size={12} /> : <Eye size={12} />}
                {previewing ? "Source" : "Preview"}
              </button>
            )}
          </div>

          {isAsset ? (
            <AssetPreview
              key={`asset-${path}`}
              path={path}
              src={ide.workspace ? assetUrl(ide.workspace.id, path) : ""}
            />
          ) : previewing ? (
            <MarkdownPreview
              key={`preview-${path}`}
              path={path}
              source={ide.files[path] ?? ""}
              files={ide.files}
              assets={ide.assets}
              workspaceId={ide.workspace?.id ?? ""}
              onOpenFile={ide.openFile}
              onToggleTask={(line, column) =>
                ide.updateFile(
                  path,
                  toggleTask(ide.files[path] ?? "", line, column)
                )
              }
            />
          ) : (
            <CodeEditor
              key={path}
              path={path}
              value={ide.files[path] ?? ""}
              collaborators={guests}
              onChange={(value) => ide.updateFile(path, value)}
              onCursor={ide.setCursor}
            />
          )}
        </>
      ) : Object.keys(ide.files).length === 0 && ide.assets.length === 0 ? (
        <div className="editor-empty">
          <div className="logo">⌘</div>
          <p>This workspace is empty</p>
          <p>
            Create the first file. Everyone signed in sees it at once, and you
            can edit it together.
          </p>
          <button className="btn btn-primary" onClick={ide.openNewFile}>
            New file
          </button>
        </div>
      ) : (
        <div className="editor-empty">
          <div className="logo">⌘</div>
          <p>No editor open</p>
          <p>
            Press <kbd className="k">Ctrl</kbd> <kbd className="k">P</kbd> to
            pick a file, or ask the assistant.
          </p>
        </div>
      )}

      <BottomPanel />
    </section>
  );
}
