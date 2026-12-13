// Run the active file in the browser. No server runs user code.

import { transform } from "sucrase";
import { languageLabel, runKind } from "./languages";

export type RunLine = { text: string; tone?: "dim" | "ok" | "err" | "ai" };

const LIMIT_MS = 5000;

const WORKER_SOURCE = `
const format = (value) => {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message || String(value);
  try { return JSON.stringify(value); } catch (error) { return String(value); }
};
["log", "info", "warn", "error", "debug"].forEach((level) => {
  console[level] = (...args) => self.postMessage({ level, text: args.map(format).join(" ") });
});
self.addEventListener("error", (event) => {
  self.postMessage({ level: "error", text: event.message || "Script error" });
});
self.addEventListener("unhandledrejection", (event) => {
  self.postMessage({ level: "error", text: "Unhandled rejection: " + format(event.reason) });
});
self.addEventListener("message", (event) => {
  try {
    const run = new Function(event.data.code);
    const result = run();
    if (result && typeof result.then === "function") {
      result.then(
        () => self.postMessage({ done: true }),
        (error) => {
          self.postMessage({ level: "error", text: format(error) });
          self.postMessage({ done: true });
        }
      );
    } else {
      self.postMessage({ done: true });
    }
  } catch (error) {
    self.postMessage({ level: "error", text: format(error) });
    self.postMessage({ done: true });
  }
});
`;

// TypeScript and JSX lose their extra syntax before they reach the sandbox.
function scriptFor(path: string, code: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  try {
    if (ext === "ts") return transform(code, { transforms: ["typescript"] }).code;
    if (ext === "tsx") return transform(code, { transforms: ["typescript", "jsx"] }).code;
    if (ext === "jsx") return transform(code, { transforms: ["jsx"] }).code;
  } catch (problem) {
    throw new Error(
      problem instanceof Error ? problem.message : "The script did not compile."
    );
  }
  return code;
}

function runScript(path: string, code: string): Promise<RunLine[]> {
  return new Promise((resolve) => {
    const lines: RunLine[] = [];
    let settled = false;
    let timer = 0;
    let quiet = 0;
    let worker: Worker | null = null;

    let blobUrl = "";
    let compiled = "";
    try {
      compiled = scriptFor(path, code);
      blobUrl = URL.createObjectURL(
        new Blob([WORKER_SOURCE], { type: "text/javascript" })
      );
      worker = new Worker(blobUrl);
    } catch (problem) {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      resolve([
        {
          text: problem instanceof Error ? problem.message : "The script did not compile.",
          tone: "err",
        },
      ]);
      return;
    }

    const finish = (note?: RunLine) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.clearTimeout(quiet);
      worker?.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve(note ? [...lines, note] : lines);
    };

    // A script can print again after a timer. Give it a short quiet moment
    // before the sandbox closes.
    const settleAfter = () => {
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => finish(), 350);
    };

    worker.onmessage = (event: MessageEvent) => {
      const data = (event.data ?? {}) as { done?: boolean; level?: string; text?: string };
      if (data.done) {
        settleAfter();
        return;
      }
      if (typeof data.text !== "string") return;
      lines.push({
        text: data.text,
        tone: data.level === "error" ? "err" : data.level === "warn" ? "dim" : undefined,
      });
      settleAfter();
    };
    worker.onerror = (event: ErrorEvent) => {
      finish({ text: event.message || "The script failed.", tone: "err" });
    };

    timer = window.setTimeout(
      () => finish({ text: `Stopped after ${LIMIT_MS / 1000} s.`, tone: "err" }),
      LIMIT_MS
    );
    worker.postMessage({ code: compiled });
  });
}

const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";

let python: Promise<{ run: (code: string, lines: RunLine[]) => Promise<void> }> | null = null;

// Python comes from a CDN the first time someone runs it.
function loadPython() {
  if (!python) {
    python = (async () => {
      const module = await import(/* @vite-ignore */ `${PYODIDE_URL}pyodide.mjs`);
      const runtime = await module.loadPyodide({ indexURL: PYODIDE_URL });
      return {
        run: async (code: string, lines: RunLine[]) => {
          runtime.setStdout({ batched: (text: string) => lines.push({ text }) });
          runtime.setStderr({ batched: (text: string) => lines.push({ text, tone: "err" }) });
          const result = await runtime.runPythonAsync(code);
          if (result !== undefined && result !== null) {
            lines.push({ text: String(result), tone: "dim" });
            result.destroy?.();
          }
        },
      };
    })();
    python.catch(() => {
      python = null;
    });
  }
  return python;
}

async function runPython(code: string): Promise<RunLine[]> {
  const lines: RunLine[] = [
    { text: "Python runs in your browser. The first run downloads the runtime.", tone: "dim" },
  ];
  let runtime: Awaited<ReturnType<typeof loadPython>>;
  try {
    runtime = await loadPython();
  } catch {
    return [
      { text: "Python did not load. Check your network, then run the file again.", tone: "err" },
    ];
  }
  try {
    await runtime.run(code, lines);
  } catch (problem) {
    const message = problem instanceof Error ? problem.message : String(problem);
    const tail = message.trim().split("\n").slice(-4).join("\n");
    lines.push({ text: tail || "The script failed.", tone: "err" });
  }
  return lines;
}

export async function runSource(path: string, code: string): Promise<RunLine[]> {
  const kind = runKind(path);
  if (kind === "script") return runScript(path, code);
  if (kind === "python") return runPython(code);
  return [
    {
      text: `${languageLabel(path)} has no runtime in this app. JavaScript, TypeScript and Python run here.`,
      tone: "err",
    },
  ];
}
