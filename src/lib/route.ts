// A very small router: "/" is the workspace list, "/w/<id>" is the editor.

export type Route = { kind: "list" } | { kind: "workspace"; id: string };

export function workspacePath(id: string) {
  return `/w/${encodeURIComponent(id)}`;
}

export function readRoute(): Route {
  if (typeof window === "undefined") return { kind: "list" };
  const match = /^\/w\/([^/]+)\/?$/.exec(window.location.pathname);
  if (!match) return { kind: "list" };
  try {
    return { kind: "workspace", id: decodeURIComponent(match[1]) };
  } catch {
    return { kind: "list" };
  }
}

function announce() {
  window.dispatchEvent(new Event("tachibana:route"));
}

export function navigate(path: string) {
  if (window.location.pathname === path) {
    announce();
    return;
  }
  window.history.pushState({}, "", path);
  announce();
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", announce);
}
