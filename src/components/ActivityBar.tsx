import { Blocks, Files, GitBranch, Search, Settings, Sparkles } from "lucide-react";
import { dirtyFiles, useIde } from "../lib/store";

export function ActivityBar() {
  const ide = useIde();
  const changes = dirtyFiles(ide).length;

  const items = [
    { id: "explorer" as const, icon: Files, label: "Explorer (Ctrl+Shift+E)" },
    { id: "search" as const, icon: Search, label: "Search (Ctrl+Shift+F)" },
    { id: "git" as const, icon: GitBranch, label: "Source Control (Ctrl+Shift+G)", badge: changes },
    { id: "extensions" as const, icon: Blocks, label: "Extensions (Ctrl+Shift+X)" },
  ];

  return (
    <nav className="activitybar" aria-label="Activity bar">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            className="activity-btn"
            data-on={ide.sidebarOpen && ide.view === item.id}
            onClick={() => ide.setView(item.id)}
            title={item.label}
            aria-label={item.label}
          >
            <Icon size={21} strokeWidth={1.5} />
            {!!item.badge && <span className="activity-badge">{item.badge}</span>}
          </button>
        );
      })}

      <div className="activity-spacer" />

      <button
        className="activity-btn"
        data-on={ide.aiOpen}
        onClick={ide.toggleAi}
        title="AI assistant (Ctrl+Shift+A)"
        aria-label="AI assistant"
      >
        <Sparkles size={21} strokeWidth={1.5} />
      </button>

      <button
        className="activity-btn"
        onClick={() => ide.setAbout(true)}
        title="Settings & shortcuts"
        aria-label="Settings"
      >
        <Settings size={20} strokeWidth={1.5} />
      </button>
    </nav>
  );
}
