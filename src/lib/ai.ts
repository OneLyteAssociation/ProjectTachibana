// The assistant talks to OpenRouter with the key the user pasted.
// There is no key on the server and no key in this source.

export type Proposal = {
  id: string;
  file: string;
  summary: string;
  added: string[];
  removed: string[];
  content: string;
  status: "pending" | "applied" | "rejected";
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  proposal?: Proposal;
  thinking?: boolean;
  error?: string;
};

export type Collaborator = {
  id: string;
  name: string;
  initials: string;
  color: string;
  file: string;
  line: number;
  status: "editing" | "viewing" | "idle";
};

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

const SYSTEM_PROMPT = `You are Tachibana, an AI pair programmer inside a shared code editor.

Write brief, plain sentences. No preamble, no apology.

If the user asks for a change to a file, answer in two parts:
1. One or two sentences that say what you would change and why.
2. One fenced block with a single JSON object, like this:
\`\`\`json
{"file": "src/example.ts", "summary": "one short line", "content": "the complete new file, with \\n for line breaks"}
\`\`\`

Rules for the JSON block:
- "file" is a path in the workspace. Use the active file unless the user names another.
- "content" is the whole file after your change, not a patch or a snippet.
- Keep the change small and keep the existing style.
- Never add a key, a token or a secret to a file.

If the user asks a question or no edit is needed, answer in prose and add no block.`;

let proposalSeed = 0;
const nextId = () => `p-${Date.now()}-${++proposalSeed}`;

/* ── line diff ───────────────────────────────────────────────────────── */

export function lineDiff(before: string, after: string) {
  const a = before.split("\n");
  const b = after.split("\n");

  if (a.length * b.length > 400_000) {
    return {
      removed: a.filter((line) => line.trim()),
      added: b.filter((line) => line.trim()),
    };
  }

  const table: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0)
  );
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const removed: string[] = [];
  const added: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      removed.push(a[i]);
      i += 1;
    } else {
      added.push(b[j]);
      j += 1;
    }
  }
  while (i < a.length) {
    removed.push(a[i]);
    i += 1;
  }
  while (j < b.length) {
    added.push(b[j]);
    j += 1;
  }

  return { removed, added };
}

/* ── reply parsing ───────────────────────────────────────────────────── */

function safePath(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/^\/+/, "");
  if (!trimmed || trimmed.length > 200) return null;
  if (!/^[\w@.\-/ ]+$/.test(trimmed)) return null;
  if (trimmed.split("/").some((part) => !part || part === "." || part === "..")) {
    return null;
  }
  return trimmed;
}

export function readAnswer(
  answer: string,
  files: Record<string, string>,
  activeFile: string
): { text: string; proposal?: Proposal } {
  const fences = [...answer.matchAll(/```json\s*([\s\S]*?)```/gi)];
  let proposal: Proposal | undefined;

  for (const fence of fences.reverse()) {
    try {
      const value = JSON.parse(fence[1]);
      const file = safePath(value.file);
      if (!file || typeof value.content !== "string") continue;
      const before = files[file] ?? "";
      if (before === value.content) continue;
      const diff = lineDiff(before, value.content);
      proposal = {
        id: nextId(),
        file,
        summary:
          typeof value.summary === "string" && value.summary.trim()
            ? value.summary.trim()
            : `Change ${file}`,
        added: diff.added,
        removed: diff.removed,
        content: value.content,
        status: "pending",
      };
      break;
    } catch {
      // Not JSON: leave it in the prose.
    }
  }

  const text = answer
    .replace(/```json\s*[\s\S]*?```/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    text:
      text ||
      (proposal
        ? `I prepared a change to ${activeFile || proposal.file}.`
        : "I have nothing to add."),
    proposal,
  };
}

/* ── the request ─────────────────────────────────────────────────────── */

function contextFor(files: Record<string, string>, activeFile: string) {
  const lines: string[] = [];
  lines.push(`Workspace files: ${Object.keys(files).join(", ") || "(empty)"}`);
  if (activeFile && files[activeFile] !== undefined) {
    const body = files[activeFile].slice(0, 12000);
    lines.push(`Active file: ${activeFile}`);
    lines.push("```");
    lines.push(body);
    lines.push("```");
  } else {
    lines.push("No file is open.");
  }
  return lines.join("\n");
}

function statusError(status: number) {
  if (status === 401 || status === 403) {
    return "OpenRouter refused this key. Check it in the key panel and try again.";
  }
  if (status === 402) return "This OpenRouter key has no credit left.";
  if (status === 429) return "OpenRouter is rate limiting. Wait a moment and retry.";
  return `OpenRouter returned ${status}. Try again.`;
}

export type AskInput = {
  key: string;
  model: string;
  prompt: string;
  history: ChatMessage[];
  files: Record<string, string>;
  activeFile: string;
  signal?: AbortSignal;
};

export async function askOpenRouter(input: AskInput) {
  const history = input.history
    .filter((message) => message.text && !message.thinking && !message.error)
    .slice(-8)
    .map((message) => ({ role: message.role, content: message.text }));

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${input.key}`,
      "HTTP-Referer": window.location.origin,
      "X-Title": "Project Tachibana",
    },
    body: JSON.stringify({
      model: input.model,
      temperature: 0.2,
      max_tokens: 1600,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...history,
        {
          role: "user",
          content: `${input.prompt}\n\n<workspace>\n${contextFor(
            input.files,
            input.activeFile
          )}\n</workspace>`,
        },
      ],
    }),
    signal: input.signal,
  });

  if (!response.ok) throw new Error(statusError(response.status));

  const data = await response.json();
  const answer = data?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    throw new Error("OpenRouter sent an empty answer.");
  }

  return readAnswer(answer, input.files, input.activeFile);
}

export const suggestedPrompts = [
  "Review this file for bugs",
  "Add cancellation to this request",
  "Why do collaborator cursors drift?",
  "Write a test for this file",
];

export function welcomeMessage(name?: string) {
  return {
    id: "seed-1",
    role: "assistant" as const,
    text: `Session ready${name ? `, ${name.split(" ")[0]}` : ""}. Ask about a file, or describe a change. My edits wait for your review, and they appear for everyone in the workspace.`,
  };
}
