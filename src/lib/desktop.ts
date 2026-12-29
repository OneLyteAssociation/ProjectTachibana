export const DESKTOP_DOWNLOAD_URL =
  "https://github.com/OneLyteAssociation/ProjectTachibanaWin/releases/tag/v0.1.0";

// The desktop app is Electron. Its preload script sets window.tachibanaDesktop
// on every page. The Electron user agent is a fallback when that script fails.
export function isDesktopApp(): boolean {
  if (typeof window === "undefined") return false;
  const desktop = window as Window & { tachibanaDesktop?: unknown };
  if (desktop.tachibanaDesktop) return true;
  return /\bElectron\//.test(window.navigator.userAgent);
}
