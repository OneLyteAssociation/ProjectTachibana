// The OpenRouter key belongs to the user and stays in this browser.
// It is sent to OpenRouter only, never to our server.

const KEY_STORE = "tachibana.openrouter.key";
const MODEL_STORE = "tachibana.openrouter.model";

export const MODEL_PRESETS = [
  "google/gemini-2.5-flash",
  "openai/gpt-4o-mini",
  "anthropic/claude-3.5-sonnet",
  "meta-llama/llama-3.3-70b-instruct",
  "deepseek/deepseek-chat",
];

export const DEFAULT_MODEL = MODEL_PRESETS[0];

function read(name: string) {
  try {
    return window.localStorage.getItem(name) ?? "";
  } catch {
    return "";
  }
}

export function readKey() {
  return read(KEY_STORE).trim();
}

export function readModel() {
  return read(MODEL_STORE).trim() || DEFAULT_MODEL;
}

export function writeKey(value: string) {
  try {
    if (value) window.localStorage.setItem(KEY_STORE, value);
    else window.localStorage.removeItem(KEY_STORE);
  } catch {
    // A blocked storage still keeps the key in memory for this tab.
  }
}

export function writeModel(value: string) {
  try {
    if (value) window.localStorage.setItem(MODEL_STORE, value);
    else window.localStorage.removeItem(MODEL_STORE);
  } catch {
    // Ignore: the value still lives in memory.
  }
}

export function maskKey(key: string) {
  if (key.length <= 10) return "••••";
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}
