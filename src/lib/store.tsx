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
import { languageOf } from "./files";
import { DEFAULT_MODEL, readKey, readModel, writeKey, writeModel } from "./settings";
import {
  createFile as createFileRequest,
  loadState,
  reportPresence,
  saveFile,
  type Me,
  type PresenceRow,
} from "./collab";

export type ViewId = "explorer" | "search" | "git" | "extensions";
export type PanelTab = "terminal" | "problems" | "output";

type IdeState = {
  files: Record<string, string>;
  baseline: Record<string, string>;
  openTabs: string[];
  activeTab: string | null;
  view: ViewId;
  sidebarOpen: boolean;
  aiOpen: boolean;
  panelOpen: boolean;
  panelTab: PanelTab;
  chat: ChatMessage[];
  collaborators: Collaborator[];
  cursor: { line: number; col: number };
  paletteOpen: boolean;
  aboutOpen: boolean;
  shareOpen: boolean;
  newFileOpen: boolean;
  me: Me | null;
  configured: boolean;
  loading: boolean;
  error: string | null;
  apiKey: string;
  model: string;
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
};

const IdeContext = createContext<(IdeState & IdeActions) | null>(null);

export function IdeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKeyState] = useState(() => readKey());
  const [model, setModelState] = useState(() => readModel());

  const [files, setFiles] = useState<Record<string, string>>({});
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<PresenceRow[]>([]);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewId>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [aiOpen, setAiOpen] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTabState] = useState<PanelTab>("terminal");
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [cursor, setCursorState] = useState({ line: 1, col: 1 });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);

  const pending = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, number>());
  const activity = useRef(0);
  const abort = useRef<AbortController | null>(null);

  // Sign in with Freebuff, then load the shared workspace.
  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const sessionRes = await fetch("/auth/freebuff/session", { cache: "no-store" });
        const session = await sessionRes.json().catch(() => null);
        if (!alive) return;
        if (session?.configured === false) setConfigured(false);
        if (!session?.user?.sub) {
          setLoading(false);
          return;
        }

        const state = await loadState();
        if (!alive) return;
        if (!state) {
          setError("The workspace did not answer. Reload the page.");
          setLoading(false);
          return;
        }

        setFiles(state.files);
        setBaseline(state.files);
        setPeople(state.presence);
        setMe(state.you);
        setChat([welcomeMessage(state.you.name)]);
        setLoading(false);
      } catch {
        if (!alive) return;
        setError("The workspace did not answer. Reload the page.");
        setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  // Pull the workspace so files and cursors from other people arrive.
  // A local edit that is not saved yet wins over the copy on the server.
  useEffect(() => {
    if (!me) return;
    let alive = true;

    const pull = async () => {
      const state = await loadState();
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
      setBaseline(merge);
    };

    void pull();
    const id = window.setInterval(() => void pull(), 3000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [me]);

  // Tell the other people where the cursor is.
  useEffect(() => {
    if (!me) return;
    const send = () => {
      const status = Date.now() - activity.current < 5000 ? "editing" : "viewing";
      void reportPresence(activeTab ?? "", cursor.line, status).catch(() => {});
    };
    send();
    const id = window.setInterval(send, 30000);
    return () => window.clearInterval(id);
  }, [me, activeTab, cursor.line]);

  useEffect(() => {
    const saved = timers.current;
    return () => saved.forEach((id) => window.clearTimeout(id));
  }, []);

  const openFile = useCallback((path: string) => {
    setOpenTabs((tabs) => (tabs.includes(path) ? tabs : [...tabs, path]));
    setActiveTab(path);
  }, []);

  const closeTab = useCallback(
    (path: string) => {
      const remaining = openTabs.filter((tab) => tab !== path);
      setOpenTabs(remaining);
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
    pending.current.set(path, content);
    activity.current = Date.now();

    const waiting = timers.current.get(path);
    if (waiting) window.clearTimeout(waiting);

    const id = window.setTimeout(async () => {
      timers.current.delete(path);
      try {
        const response = await saveFile(path, content);
        if (!response.ok) return;
        pending.current.delete(path);
        setBaseline((all) => (all[path] === content ? all : { ...all, [path]: content }));
      } catch {
        // The buffer keeps the text. The next edit tries again.
      }
    }, 180);
    timers.current.set(path, id);
  }, []);

  const createFile = useCallback(
    async (raw: string) => {
      const name = raw.trim().replace(/^\/+/, "");
      if (!name) return "Enter a file name";
      try {
        const response = await createFileRequest(name);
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
      configured,
      loading,
      error,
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
    }),
    [
      files,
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
      configured,
      loading,
      error,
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
