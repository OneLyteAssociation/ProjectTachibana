import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  askOpenRouter,
  welcomeMessage,
  type ChatMessage,
  type Collaborator,
  type Proposal,
} from "./ai";
import { MARKDOWN_PREVIEW, readExtensions, writeExtensions } from "./extensions";
import { languageOf } from "./files";
import { isMarkdownPath } from "./languages";
import { runSource } from "./run";
import { DEFAULT_MODEL, readKey, readModel, writeKey, writeModel } from "./settings";
import {
  cloneRepository,
  createFile as createFileRequest,
  createWorkspace as createWorkspaceRequest,
  linkAccounts,
  loadState,
  loadWorkspaces,
  meFromSession,
  reportPresence,
  saveFile,
  saveFileKeepalive,
  unlinkAccount,
  type Me,
  type PresenceRow,
  type SignInProvider,
  type SignInProviders,
  type WorkspaceInfo,
  type WorkspaceSummary,
  type WorkspaceState,
} from "./collab";
import { navigate, readRoute, workspacePath } from "./route";

export type ViewId = "explorer" | "search" | "git" | "extensions";
export type PanelTab = "terminal" | "problems" | "output";
export type TerminalLine = { text: string; tone?: "dim" | "ok" | "err" | "ai" };

type IdeState = {
  files: Record<string, string>;
  assets: string[];
  baseline: Record<string, string>;
  openTabs: string[];
  activeTab: string | null;
  view: ViewId;
  sidebarOpen: boolean;
  aiOpen: boolean;
  panelOpen: boolean;
  panelTab: PanelTab;
  termLines: TerminalLine[];
  running: boolean;
  chat: ChatMessage[];
  collaborators: Collaborator[];
  cursor: { line: number; col: number };
  paletteOpen: boolean;
  aboutOpen: boolean;
  shareOpen: boolean;
  newFileOpen: boolean;
  me: Me | null;
  workspace: WorkspaceInfo | null;
  workspaces: WorkspaceSummary[];
  workspacesLoading: boolean;
  missing: boolean;
  configured: boolean;
  providers: SignInProviders;
  githubRedirectUri: string;
  provider: SignInProvider | null;
  linked: SignInProvider[];
  linkNotice: { ok: boolean; text: string } | null;
  loading: boolean;
  error: string | null;
  apiKey: string;
  model: string;
  extensions: string[];
  previewTab: string | null;
};

type IdeActions = {
  openFile: (path: string) => void;
  closeTab: (path: string) => void;
  updateFile: (path: string, content: string) => void;
  createFile: (path: string) => Promise<string | null>;
  openNewFile: () => void;
  closeNewFile: () => void;
  setView: (view: ViewId) => void;
  toggleSidebar: () => void;
  toggleAi: () => void;
  togglePanel: (tab?: PanelTab) => void;
  setPanelTab: (tab: PanelTab) => void;
  pushTermLines: (lines: TerminalLine[]) => void;
  clearTermLines: () => void;
  runActiveFile: (path?: string) => void;
  setCursor: (line: number, col: number) => void;
  sendPrompt: (text: string) => void;
  resolveProposal: (id: string, accept: boolean) => void;
  commit: () => void;
  setPalette: (open: boolean) => void;
  setAbout: (open: boolean) => void;
  setShare: (open: boolean) => void;
  newChat: () => void;
  setApiKey: (value: string) => void;
  setModel: (value: string) => void;
  enterWorkspace: (id: string) => void;
  leaveWorkspace: () => void;
  createWorkspace: (name: string) => Promise<string | null>;
  cloneWorkspace: (url: string) => Promise<string | null>;
  refreshWorkspaces: () => void;
  unlinkProvider: (provider: SignInProvider) => Promise<string | null>;
  toggleExtension: (name: string) => void;
  togglePreview: (path: string | null) => void;
};

type SessionPayload = {
  configured?: boolean;
  providers?: { freebuff?: boolean; github?: boolean };
  github?: { redirectUri?: string };
  provider?: string | null;
  linked?: unknown;
  user?: { sub: string; name?: string; email?: string; picture?: string } | null;
};

async function readSession(): Promise<SessionPayload | null> {
  try {
    const res = await fetch("/auth/session", { cache: "no-store" });
    return (await res.json().catch(() => null)) as SessionPayload | null;
  } catch {
    return null;
  }
}

const IdeContext = createContext<(IdeState & IdeActions) | null>(null);

export function IdeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [configured, setConfigured] = useState(true);
  const [providers, setProviders] = useState<SignInProviders>({
    freebuff: true,
    github: false,
  });
  const [githubRedirectUri, setGithubRedirectUri] = useState("");
  const [provider, setProvider] = useState<SignInProvider | null>(null);
  const [linked, setLinked] = useState<SignInProvider[]>([]);
  const [linkNotice, setLinkNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKeyState] = useState(() => readKey());
  const [model, setModelState] = useState(() => readModel());
  const [extensions, setExtensions] = useState<string[]>(() => readExtensions());
  const [previewTab, setPreviewTab] = useState<string | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [missing, setMissing] = useState(false);

  const [files, setFiles] = useState<Record<string, string>>({});
  const [assets, setAssets] = useState<string[]>([]);
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<PresenceRow[]>([]);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewId>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [aiOpen, setAiOpen] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTabState] = useState<PanelTab>("terminal");
  const [termLines, setTermLines] = useState<TerminalLine[]>([]);
  const [running, setRunning] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [cursor, setCursorState] = useState({ line: 1, col: 1 });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);

  const applySession = useCallback((session: SessionPayload | null) => {
    if (!session || typeof session !== "object") return;
    if (typeof session.configured === "boolean") setConfigured(session.configured);
    if (session.providers && typeof session.providers === "object") {
      setProviders({
        freebuff: Boolean(session.providers.freebuff),
        github: Boolean(session.providers.github),
      });
    }
    if (typeof session.github?.redirectUri === "string") {
      setGithubRedirectUri(session.github.redirectUri);
    }
    setProvider(
      session.provider === "github" || session.provider === "freebuff"
        ? session.provider
        : null
    );
    setLinked(
      Array.isArray(session.linked)
        ? session.linked.filter(
            (item: unknown): item is SignInProvider =>
              item === "github" || item === "freebuff"
          )
        : []
    );
  }, []);

  // Edits that wait for the save timer. Each one remembers its workspace,
  // so a flush can still reach the right one after a move.
  const pending = useRef(new Map<string, { workspace: string; content: string }>());
  const timers = useRef(new Map<string, number>());
  // The text of each save that is on its way now, so one edit goes out once.
  const inFlight = useRef(new Map<string, string>());
  const activity = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const workspaceRef = useRef<string | null>(null);

  useEffect(() => {
    workspaceRef.current = workspace?.id ?? null;
  }, [workspace]);

  // One save at a time for a file. The same text never goes out twice.
  const sendSave = useCallback(async (workspace: string, path: string, content: string) => {
    const key = `${workspace}\u0000${path}`;
    if (inFlight.current.get(key) === content) return true;
    inFlight.current.set(key, content);
    try {
      const response = await saveFile(workspace, path, content);
      if (!response.ok) return false;
      setBaseline((all) => (all[path] === content ? all : { ...all, [path]: content }));
      return true;
    } catch {
      return false;
    } finally {
      if (inFlight.current.get(key) === content) inFlight.current.delete(key);
    }
  }, []);

  // Send every waiting edit now, and let the timers go. Call this before
  // the workspace closes, or the last keystrokes are lost.
  const flushSaves = useCallback(async () => {
    const entries = [...pending.current.entries()];
    if (entries.length === 0) return;
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
    // Take the entries away first, so a save timer that already started
    // sees that its work is done.
    for (const [path, entry] of entries) {
      if (pending.current.get(path)?.content === entry.content) pending.current.delete(path);
    }
    await Promise.all(
      entries.map(async ([path, entry]) => {
        const sent = await sendSave(entry.workspace, path, entry.content);
        // Put the text back when it did not arrive, so a later try keeps it.
        if (!sent && !pending.current.has(path)) pending.current.set(path, entry);
      })
    );
  }, [sendSave]);

  const applyState = useCallback((state: WorkspaceState) => {
    setWorkspace(state.workspace);
    setMe(state.you);
    setFiles(state.files);
    setAssets(state.assets ?? []);
    setBaseline(state.files);
    setPeople(state.presence);
    setMissing(false);
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    setWorkspacesLoading(true);
    const data = await loadWorkspaces();
    setWorkspacesLoading(false);
    if (!data) return;
    setMe(data.you);
    setWorkspaces(data.workspaces);
  }, []);

  const unlinkProvider = useCallback(
    async (target: SignInProvider): Promise<string | null> => {
      await flushSaves();
      const result = await unlinkAccount(target);
      if (!result.ok) return result.error;
      const session = await readSession();
      applySession(session);
      const targetLabel = target === "github" ? "GitHub" : "Freebuff";
      const otherLabel = target === "github" ? "Freebuff" : "GitHub";
      const text = `${targetLabel} unlinked. ${otherLabel} keeps the workspaces.`;
      if (!session?.user?.sub) {
        setMe(null);
        setWorkspace(null);
        setWorkspaces([]);
        setFiles({});
        setAssets([]);
        setBaseline({});
        setPeople([]);
        setOpenTabs([]);
        setActiveTab(null);
        pending.current.clear();
        timers.current.forEach((timer) => window.clearTimeout(timer));
        timers.current.clear();
        setLinkNotice({ ok: true, text });
        return null;
      }
      setMe(meFromSession(session.user));
      await refreshWorkspaces();
      setLinkNotice({ ok: true, text });
      return null;
    },
    [applySession, flushSaves, refreshWorkspaces]
  );

  const openWorkspace = useCallback(
    async (id: string) => {
      // Finish the edits of the workspace we are on before we swap it out.
      await flushSaves();
      const state = await loadState(id);
      if (!state) {
        setWorkspace(null);
        setMissing(true);
        void refreshWorkspaces();
        return;
      }
      pending.current.clear();
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
      applyState(state);
      setOpenTabs([]);
      setActiveTab(null);
      setPreviewTab(null);
      setNewFileOpen(false);
      setPaletteOpen(false);
      setChat([welcomeMessage(state.you.name)]);
    },
    [applyState, flushSaves, refreshWorkspaces]
  );

  // Sign in with GitHub or Freebuff, then open the route: the list or one workspace.
  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        let session = await readSession();
        if (!alive) return;

        // Back from the second provider's sign-in: join the two accounts.
        const url = new URL(window.location.href);
        const link = url.searchParams.get("link");
        if (session?.user?.sub && (link === "github" || link === "freebuff")) {
          url.searchParams.delete("link");
          window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
          const result = await linkAccounts();
          if (!alive) return;
          setLinkNotice(
            result.ok
              ? {
                  ok: true,
                  text: "Accounts linked. Sign in with either account to open the same workspaces.",
                }
              : { ok: false, text: result.error }
          );
          session = await readSession();
          if (!alive) return;
        }

        applySession(session);
        if (!session?.user?.sub) {
          setLoading(false);
          return;
        }
        // Show the person at once, so a broken workspace link still lands
        // on the grid instead of the sign-in card.
        setMe(meFromSession(session.user));

        const route = readRoute();
        if (route.kind === "workspace") {
          await openWorkspace(route.id);
        } else {
          await refreshWorkspaces();
        }
        if (!alive) return;
        setLoading(false);
      } catch {
        if (!alive) return;
        setError("The server did not answer. Reload the page.");
        setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [applySession, openWorkspace, refreshWorkspaces]);

  // Follow browser back and forward, and the links inside the app.
  useEffect(() => {
    const onRoute = () => {
      const route = readRoute();
      if (route.kind === "workspace") {
        void openWorkspace(route.id);
        return;
      }
      void flushSaves();
      setWorkspace(null);
      setMissing(false);
      setFiles({});
      setAssets([]);
      setBaseline({});
      setPeople([]);
      setOpenTabs([]);
      setActiveTab(null);
      setPreviewTab(null);
      setChat([]);
      void refreshWorkspaces();
    };
    window.addEventListener("tachibana:route", onRoute);
    return () => window.removeEventListener("tachibana:route", onRoute);
  }, [flushSaves, openWorkspace, refreshWorkspaces]);

  const enterWorkspace = useCallback(
    (id: string) => {
      navigate(workspacePath(id));
    },
    []
  );

  const leaveWorkspace = useCallback(async () => {
    // Wait for the last edits, then show the list.
    await flushSaves();
    navigate("/");
  }, [flushSaves]);

  const createWorkspace = useCallback(async (raw: string) => {
    const name = raw.trim();
    if (!name) return "Give the workspace a name";
    const result = await createWorkspaceRequest(name);
    if (!result.ok) return result.error;
    setWorkspaces((list) => [
      result.workspace,
      ...list.filter((item) => item.id !== result.workspace.id),
    ]);
    navigate(workspacePath(result.workspace.id));
    return null;
  }, []);

  // Copy a public GitHub repository into a new workspace, then open it.
  const cloneWorkspace = useCallback(async (raw: string) => {
    const url = raw.trim();
    if (!url) return "Paste a GitHub repository link";
    const result = await cloneRepository(url);
    if (!result.ok) return result.error;
    setWorkspaces((list) => [
      result.workspace,
      ...list.filter((item) => item.id !== result.workspace.id),
    ]);
    const count = result.workspace.files;
    const lines: TerminalLine[] = [
      {
        text: `Cloned ${result.repo}: ${count} file${count === 1 ? "" : "s"}`,
        tone: "ok",
      },
    ];
    if (result.skipped > 0) {
      lines.push({
        text: `${result.skipped} file${result.skipped === 1 ? "" : "s"} skipped (too big or binary).`,
        tone: "dim",
      });
    }
    setTermLines(lines);
    navigate(workspacePath(result.workspace.id));
    return null;
  }, []);

  // Pull the workspace so files and cursors from other people arrive.
  // A local edit that is not saved yet wins over the copy on the server.
  useEffect(() => {
    const id = workspace?.id;
    if (!me || !id) return;
    let alive = true;

    const pull = async () => {
      const state = await loadState(id);
      if (!alive || !state) return;
      setPeople(state.presence);
      const merge = (current: Record<string, string>) => {
        const next = { ...current };
        for (const [path, content] of Object.entries(state.files)) {
          if (pending.current.has(path)) continue;
          next[path] = content;
        }
        return next;
      };
      setFiles(merge);
      setAssets(state.assets ?? []);
      setBaseline(merge);
    };

    void pull();
    const id2 = window.setInterval(() => void pull(), 3000);
    return () => {
      alive = false;
      window.clearInterval(id2);
    };
  }, [me, workspace?.id]);

  // Tell the other people where the cursor is.
  useEffect(() => {
    const id = workspace?.id;
    if (!me || !id) return;
    const send = () => {
      const status = Date.now() - activity.current < 5000 ? "editing" : "viewing";
      void reportPresence(id, activeTab ?? "", cursor.line, status).catch(() => {});
    };
    send();
    const timer = window.setInterval(send, 30000);
    return () => window.clearInterval(timer);
  }, [me, workspace?.id, activeTab, cursor.line]);

  useEffect(() => {
    const saved = timers.current;
    return () => saved.forEach((id) => window.clearTimeout(id));
  }, []);

  // The tab itself is closing: hand the waiting edits to the browser, which
  // finishes them after the page is gone.
  useEffect(() => {
    const flush = () => {
      if (pending.current.size === 0) return;
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
      for (const [path, entry] of pending.current) {
        void saveFileKeepalive(entry.workspace, path, entry.content).catch(() => {});
      }
      pending.current.clear();
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  const openFile = useCallback((path: string) => {
    setOpenTabs((tabs) => (tabs.includes(path) ? tabs : [...tabs, path]));
    setActiveTab(path);
  }, []);

  const closeTab = useCallback(
    (path: string) => {
      const remaining = openTabs.filter((tab) => tab !== path);
      setOpenTabs(remaining);
      setPreviewTab((current) => (current === path ? null : current));
      setActiveTab((current) => {
        if (current !== path) return current;
        const index = openTabs.indexOf(path);
        return remaining[Math.min(index, remaining.length - 1)] ?? null;
      });
    },
    [openTabs]
  );

  const updateFile = useCallback((path: string, content: string) => {
    setFiles((all) => ({ ...all, [path]: content }));
    activity.current = Date.now();

    const target = workspaceRef.current;
    if (!target) return;
    pending.current.set(path, { workspace: target, content });

    const waiting = timers.current.get(path);
    if (waiting) window.clearTimeout(waiting);

    const id = window.setTimeout(async () => {
      timers.current.delete(path);
      // A flush already sent this text.
      if (pending.current.get(path)?.content !== content) return;
      const sent = await sendSave(target, path, content);
      // Keep the text when the save failed. The next edit tries again.
      if (sent && pending.current.get(path)?.content === content) pending.current.delete(path);
    }, 180);
    timers.current.set(path, id);
  }, [sendSave]);

  const createFile = useCallback(
    async (raw: string) => {
      const name = raw.trim().replace(/^\/+/, "");
      const target = workspaceRef.current;
      if (!name) return "Enter a file name";
      if (!target) return "Open a workspace first";
      try {
        const response = await createFileRequest(target, name);
        if (response.status === 409) return "That file already exists";
        if (response.status === 400) return "Use a name like src/hello.ts";
        if (!response.ok) return "The server refused the file";
        setFiles((all) => ({ ...all, [name]: all[name] ?? "" }));
        setBaseline((all) => ({ ...all, [name]: all[name] ?? "" }));
        setNewFileOpen(false);
        openFile(name);
        return null;
      } catch {
        return "The server did not answer";
      }
    },
    [openFile]
  );

  const setView = useCallback(
    (next: ViewId) => {
      if (next === view && sidebarOpen) {
        setSidebarOpen(false);
        return;
      }
      setViewState(next);
      setSidebarOpen(true);
    },
    [view, sidebarOpen]
  );

  // Extensions: the list is small and lives in this browser.
  const toggleExtension = useCallback(
    (name: string) => {
      const removing = extensions.includes(name);
      const next = removing
        ? extensions.filter((item) => item !== name)
        : [...extensions, name];
      writeExtensions(next);
      setExtensions(next);
      if (removing && name === MARKDOWN_PREVIEW) setPreviewTab(null);
    },
    [extensions]
  );

  // Markdown preview works only while its extension is on.
  const togglePreview = useCallback(
    (path: string | null) => {
      if (!path || !isMarkdownPath(path) || !extensions.includes(MARKDOWN_PREVIEW)) return;
      setPreviewTab((current) => (current === path ? null : path));
    },
    [extensions]
  );

  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);
  const toggleAi = useCallback(() => setAiOpen((v) => !v), []);

  const togglePanel = useCallback((tab?: PanelTab) => {
    if (tab) {
      setPanelTabState(tab);
      setPanelOpen(true);
      return;
    }
    setPanelOpen((open) => !open);
  }, []);

  const setPanelTab = useCallback((tab: PanelTab) => {
    setPanelTabState(tab);
    setPanelOpen(true);
  }, []);

  const setCursor = useCallback((line: number, col: number) => {
    setCursorState({ line, col });
  }, []);

  const openNewFile = useCallback(() => {
    setViewState("explorer");
    setSidebarOpen(true);
    setNewFileOpen(true);
  }, []);

  const closeNewFile = useCallback(() => setNewFileOpen(false), []);

  const settle = useCallback((id: string, patch: Partial<ChatMessage>) => {
    setChat((all) =>
      all.map((message) => (message.id === id ? { ...message, ...patch } : message))
    );
  }, []);

  const sendPrompt = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const userId = `u-${Date.now()}`;
      const aiId = `a-${Date.now()}`;
      const file = activeTab ?? "";
      const history = chat;

      setChat((all) => [
        ...all,
        { id: userId, role: "user", text: trimmed },
        { id: aiId, role: "assistant", text: "", thinking: true },
      ]);

      if (!apiKey) {
        settle(aiId, {
          thinking: false,
          text: "",
          error: "Add an OpenRouter key to use the assistant.",
        });
        return;
      }

      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;

      void askOpenRouter({
        key: apiKey,
        model,
        prompt: trimmed,
        history,
        files,
        activeFile: file,
        signal: controller.signal,
      })
        .then((reply) =>
          settle(aiId, {
            thinking: false,
            text: reply.text,
            proposal: reply.proposal,
          })
        )
        .catch((problem: unknown) => {
          if (controller.signal.aborted) {
            settle(aiId, { thinking: false, text: "", error: "Request cancelled." });
            return;
          }
          settle(aiId, {
            thinking: false,
            text: "",
            error:
              problem instanceof Error
                ? problem.message
                : "The request to OpenRouter failed.",
          });
        });
    },
    [activeTab, files, chat, apiKey, model, settle]
  );

  const resolveProposal = useCallback(
    (id: string, accept: boolean) => {
      const target = chat.find((message) => message.proposal?.id === id);
      const proposal = target?.proposal;
      if (!proposal || proposal.status !== "pending") return;

      setChat((all) =>
        all.map((message) =>
          message.proposal?.id === id
            ? {
                ...message,
                proposal: {
                  ...message.proposal,
                  status: accept ? "applied" : "rejected",
                } as Proposal,
              }
            : message
        )
      );

      if (!accept) return;

      updateFile(proposal.file, proposal.content);
      openFile(proposal.file);
    },
    [chat, openFile, updateFile]
  );

  const commit = useCallback(() => {
    setBaseline(files);
    setPanelTabState("output");
    setPanelOpen(true);
  }, [files]);

  const newChat = useCallback(() => {
    abort.current?.abort();
    setChat([welcomeMessage(me?.name)]);
  }, [me]);

  const setApiKey = useCallback((value: string) => {
    const next = value.trim();
    writeKey(next);
    setApiKeyState(next);
  }, []);

  const setModel = useCallback((value: string) => {
    const next = value.trim() || DEFAULT_MODEL;
    writeModel(next);
    setModelState(next);
  }, []);
  const setPalette = useCallback((open: boolean) => setPaletteOpen(open), []);
  const setAbout = useCallback((open: boolean) => setAboutOpen(open), []);
  const setShare = useCallback((open: boolean) => setShareOpen(open), []);

  const pushTermLines = useCallback((lines: TerminalLine[]) => {
    setTermLines((all) => [...all, ...lines]);
  }, []);

  const clearTermLines = useCallback(() => setTermLines([]), []);

  // Run the open file in the browser and print what it says in the terminal.
  const runActiveFile = useCallback(
    async (target?: string) => {
      const path = target ?? activeTab;
      setPanelTabState("terminal");
      setPanelOpen(true);
      if (!path) {
        setTermLines((all) => [...all, { text: "Open a file first, then run it.", tone: "err" }]);
        return;
      }
      if (running) return;
      setRunning(true);
      setTermLines((all) => [...all, { text: `▶ ${path}`, tone: "dim" }]);
      let lines: TerminalLine[] = [];
      try {
        lines = await runSource(path, files[path] ?? "");
      } catch {
        lines = [{ text: "The run stopped. Try again.", tone: "err" }];
      }
      const failed = lines.some((line) => line.tone === "err");
      setTermLines((all) => [
        ...all,
        ...lines,
        { text: `■ ${path} ${failed ? "ended with an error" : "finished"}`, tone: failed ? "err" : "ok" },
      ]);
      setRunning(false);
    },
    [activeTab, files, running]
  );

  const collaborators = useMemo<Collaborator[]>(
    () =>
      people
        .filter((person) => !person.isYou && person.id !== me?.id)
        .map((person) => ({
          id: person.id,
          name: person.name,
          initials: person.initials,
          color: person.color,
          file: person.file,
          line: person.line,
          status: person.status,
        })),
    [people, me]
  );

  const value = useMemo(
    () => ({
      files,
      assets,
      baseline,
      openTabs,
      activeTab,
      view,
      sidebarOpen,
      aiOpen,
      panelOpen,
      panelTab,
      chat,
      collaborators,
      cursor,
      paletteOpen,
      aboutOpen,
      shareOpen,
      newFileOpen,
      me,
      workspace,
      workspaces,
      workspacesLoading,
      missing,
      configured,
      providers,
      githubRedirectUri,
      provider,
      linked,
      linkNotice,
      loading,
      error,
      apiKey,
      model,
      extensions,
      previewTab,
      openFile,
      closeTab,
      updateFile,
      createFile,
      openNewFile,
      closeNewFile,
      setView,
      toggleSidebar,
      toggleAi,
      togglePanel,
      setPanelTab,
      termLines,
      running,
      pushTermLines,
      clearTermLines,
      runActiveFile,
      setCursor,
      sendPrompt,
      resolveProposal,
      commit,
      setPalette,
      setAbout,
      setShare,
      newChat,
      setApiKey,
      setModel,
      enterWorkspace,
      leaveWorkspace,
      createWorkspace,
      cloneWorkspace,
      refreshWorkspaces,
      unlinkProvider,
      toggleExtension,
      togglePreview,
    }),
    [
      files,
      assets,
      baseline,
      openTabs,
      activeTab,
      view,
      sidebarOpen,
      aiOpen,
      panelOpen,
      panelTab,
      chat,
      collaborators,
      cursor,
      paletteOpen,
      aboutOpen,
      shareOpen,
      newFileOpen,
      me,
      workspace,
      workspaces,
      workspacesLoading,
      missing,
      configured,
      providers,
      githubRedirectUri,
      provider,
      linked,
      linkNotice,
      loading,
      error,
      apiKey,
      model,
      extensions,
      previewTab,
      openFile,
      closeTab,
      updateFile,
      createFile,
      openNewFile,
      closeNewFile,
      setView,
      toggleSidebar,
      toggleAi,
      togglePanel,
      setPanelTab,
      termLines,
      running,
      pushTermLines,
      clearTermLines,
      runActiveFile,
      setCursor,
      sendPrompt,
      resolveProposal,
      commit,
      setPalette,
      setAbout,
      setShare,
      newChat,
      apiKey,
      model,
      setApiKey,
      setModel,
      enterWorkspace,
      leaveWorkspace,
      createWorkspace,
      cloneWorkspace,
      refreshWorkspaces,
      unlinkProvider,
      toggleExtension,
      togglePreview,
    ]
  );

  return <IdeContext.Provider value={value}>{children}</IdeContext.Provider>;
}

export function useIde() {
  const ctx = useContext(IdeContext);
  if (!ctx) throw new Error("useIde must be used inside IdeProvider");
  return ctx;
}

export function dirtyFiles(state: {
  files: Record<string, string>;
  baseline: Record<string, string>;
}) {
  return Object.keys(state.files).filter(
    (path) => state.files[path] !== state.baseline[path]
  );
}

export function languageFor(path: string | null) {
  return path ? languageOf(path) : "Plain Text";
}
