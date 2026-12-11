import { Bell, Check, GitBranch, RefreshCw, Sparkles, Users, X } from "lucide-react";
import { dirtyFiles, languageFor, useIde } from "../lib/store";

export function StatusBar() {
  const ide = useIde();
  const changes = dirtyFiles(ide).length;
  const live = ide.collaborators.length + 1;

  return (
    <footer className="statusbar">
      <button className="status-item" onClick={() => ide.setView("git")} title="Source Control">
        <GitBranch size={11} /> main*
      </button>
      <button className="status-item" onClick={() => ide.setView("git")} title="Synchronise changes">
        <RefreshCw size={10} /> 0↓ 0↑
      </button>
      <button className="status-item" onClick={() => ide.setPanelTab("problems")}>
        <X size={10} /> 0 <Bell size={10} /> 1
      </button>
      <button className="status-item" onClick={() => ide.setPanelTab("output")}>
        {changes} changed
      </button>

      <div className="status-spacer" />

      <button
        className="status-item accent"
        onClick={ide.toggleAi}
        title={ide.apiKey ? `OpenRouter · ${ide.model}` : "Add an OpenRouter key"}
      >
        <Sparkles size={11} /> {ide.apiKey ? "AI ready" : "AI: add key"}
      </button>
      <button className="status-item" onClick={() => ide.setView("git")} title="Collaborators">
        <Users size={11} /> {live} live
      </button>
      <span className="status-item" title="Cursor position">
        Ln {ide.cursor.line}, Col {ide.cursor.col}
      </span>
      <span className="status-item">Spaces: 2</span>
      <span className="status-item">UTF-8</span>
      <span className="status-item">{languageFor(ide.activeTab)}</span>
      <button className="status-item" onClick={ide.commit} title="Save all buffers">
        <Check size={11} /> Save all
      </button>
    </footer>
  );
}
