import { ChevronRight, X } from "lucide-react";
import { dirtyFiles, useIde } from "../lib/store";
import { CodeEditor } from "./CodeEditor";
import { BottomPanel } from "./BottomPanel";

export function EditorArea() {
  const ide = useIde();
  const path = ide.activeTab;
  const dirty = dirtyFiles(ide);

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
            {path.split("/").map((part, index) => (
              <span key={part + index} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                {index > 0 && <ChevronRight size={10} className="crumb-sep" />}
                <span>{part}</span>
              </span>
            ))}
            {guests.length > 0 && (
              <span style={{ marginLeft: 10, color: guests[0].color }}>
                {guests.map((person) => person.name.split(" ")[0]).join(", ")} here
              </span>
            )}
          </div>

          <CodeEditor
            key={path}
            path={path}
            value={ide.files[path] ?? ""}
            collaborators={guests}
            onChange={(value) => ide.updateFile(path, value)}
            onCursor={ide.setCursor}
          />
        </>
      ) : Object.keys(ide.files).length === 0 ? (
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
