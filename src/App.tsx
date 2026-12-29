import { useEffect } from "react";
import { useIde } from "./lib/store";
import { TitleBar } from "./components/TitleBar";
import { ActivityBar } from "./components/ActivityBar";
import { Sidebar } from "./components/Sidebar";
import { EditorArea } from "./components/EditorArea";
import { AIPanel } from "./components/AIPanel";
import { StatusBar } from "./components/StatusBar";
import { CommandPalette } from "./components/CommandPalette";
import { AboutModal } from "./components/AboutModal";
import { Landing } from "./components/Landing";
import { WorkspaceGrid } from "./components/WorkspaceGrid";

export function App() {
  const ide = useIde();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && event.shiftKey && key === "p") {
        event.preventDefault();
        ide.setPalette(!ide.paletteOpen);
        return;
      }
      if (mod && key === "k") {
        event.preventDefault();
        ide.setPalette(true);
        return;
      }
      if (mod && event.shiftKey && key === "v") {
        event.preventDefault();
        ide.togglePreview(ide.activeTab);
        return;
      }
      if (mod && event.key === "Enter") {
        event.preventDefault();
        ide.runActiveFile();
        return;
      }
      if (mod && key === "b") {
        event.preventDefault();
        ide.toggleSidebar();
        return;
      }
      if (mod && key === "j") {
        event.preventDefault();
        ide.togglePanel();
        return;
      }
      if (mod && event.shiftKey && key === "a") {
        event.preventDefault();
        ide.toggleAi();
        return;
      }
      if (mod && event.shiftKey && key === "e") {
        event.preventDefault();
        ide.setView("explorer");
        return;
      }
      if (mod && event.shiftKey && key === "f") {
        event.preventDefault();
        ide.setView("search");
        return;
      }
      if (mod && event.shiftKey && key === "g") {
        event.preventDefault();
        ide.setView("git");
        return;
      }
      if (mod && event.shiftKey && key === "x") {
        event.preventDefault();
        ide.setView("extensions");
        return;
      }
      if (mod && event.key === "`") {
        event.preventDefault();
        ide.togglePanel("terminal");
        return;
      }
      if (mod && key === "w" && ide.activeTab) {
        event.preventDefault();
        ide.closeTab(ide.activeTab);
        return;
      }
      if (event.key === "Escape") {
        ide.setPalette(false);
        ide.setAbout(false);
        ide.setShare(false);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ide]);

  if (ide.loading) {
    return (
      <div className="boot">
        <img className="brand-icon boot-icon" src="/favicon.svg" alt="" />
        <p>Opening your workspaces…</p>
      </div>
    );
  }

  if (!ide.me) {
    return (
      <Landing
        configured={ide.configured}
        providers={ide.providers}
        githubRedirectUri={ide.githubRedirectUri}
      />
    );
  }

  if (!ide.workspace) {
    return <WorkspaceGrid />;
  }

  return (
    <div className="app">
      <TitleBar />
      <div className="workbench">
        <ActivityBar />
        <Sidebar />
        <EditorArea />
        <AIPanel />
      </div>
      <StatusBar />
      {ide.paletteOpen && <CommandPalette />}
      {ide.aboutOpen && <AboutModal />}
    </div>
  );
}
