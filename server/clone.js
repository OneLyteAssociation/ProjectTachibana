// Copy a public GitHub repository into workspace files.
// This module runs in Node for local dev and in the deployed Worker.

const MAX_DOWNLOAD = 8_000_000;
const MAX_UNPACKED = 20_000_000;
const MAX_FILE = 300_000;
const MAX_IMAGE = 1_000_000;
const MAX_ASSETS = 4_000_000;
const MAX_TOTAL = 2_500_000;
const MAX_FILES = 300;
const MAX_PATH = 200;

const decoder = new TextDecoder();

// Accept "owner/repo", "https://github.com/owner/repo", "github.com/owner/repo"
// and "git@github.com:owner/repo.git".
export function parseRepo(input) {
  if (typeof input !== "string") return null;
  let text = input.trim();
  if (!text) return null;
  text = text
    .replace(/^git@github\.com:/i, "")
    .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "");
  const match = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(text);
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  if (owner === "." || owner === ".." || repo === "." || repo === "..") return null;
  return { owner, repo, slug: `${owner}/${repo}` };
}

async function readLimited(body, limit) {
  const reader = body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

async function gunzip(bytes, limit) {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return readLimited(stream, limit);
}

function cstr(bytes) {
  let end = bytes.indexOf(0);
  if (end < 0) end = bytes.length;
  return decoder.decode(bytes.subarray(0, end));
}

// Pax records look like "30 path=long/name\n".
function parsePax(data) {
  const out = {};
  let at = 0;
  while (at < data.length) {
    let space = -1;
    for (let i = at; i < Math.min(data.length, at + 10); i++) {
      if (data[i] === 32) {
        space = i;
        break;
      }
    }
    if (space < 0) break;
    const length = parseInt(decoder.decode(data.subarray(at, space)), 10);
    if (!Number.isFinite(length) || length <= 0) break;
    const end = at + length;
    if (end > data.length) break;
    const record = decoder
      .decode(data.subarray(space + 1, end))
      .replace(/\n$/, "");
    const eq = record.indexOf("=");
    if (eq > 0) out[record.slice(0, eq)] = record.slice(eq + 1);
    at = end;
  }
  return out;
}

function readTar(view) {
  const entries = [];
  let offset = 0;
  let nextPath = null;
  while (offset + 512 <= view.length) {
    const header = view.subarray(offset, offset + 512);
    if (header[0] === 0) break;
    const name = cstr(header.subarray(0, 100));
    const size = parseInt(cstr(header.subarray(124, 136)).trim() || "0", 8);
    const type = String.fromCharCode(header[156] || 48);
    const prefix = cstr(header.subarray(345, 500));
    const start = offset + 512;
    const end = start + (Number.isFinite(size) && size > 0 ? size : 0);
    if (end > view.length) break;
    const data = view.subarray(start, end);
    offset = start + Math.ceil((end - start) / 512) * 512;

    if (type === "x") {
      const pax = parsePax(data);
      if (pax.path) nextPath = pax.path;
      continue;
    }
    if (type === "g" || type === "K") continue;
    if (type === "L") {
      nextPath = cstr(data).replace(/\n$/, "");
      continue;
    }
    const full = nextPath ?? (prefix ? `${prefix}/${name}` : name);
    nextPath = null;
    // Only regular files. Folders, links and devices are skipped.
    if (type !== "0") continue;
    entries.push({ path: full, data });
  }
  return entries;
}

function cleanPath(raw) {
  if (!raw || raw.length > MAX_PATH) return null;
  const path = raw.replace(/^\/+/, "");
  if (!path || path.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(path)) return null;
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return null;
  if (parts[0] === ".git") return null;
  return path;
}

function looksBinary(data) {
  const end = Math.min(data.length, 8000);
  for (let i = 0; i < end; i++) if (data[i] === 0) return true;
  return false;
}

// PNG and JPEG pictures keep their bytes. The name and the first bytes must
// agree, so a text file with a .png name stays out.
function imageMime(path, data) {
  const lower = path.toLowerCase();
  if (
    lower.endsWith(".png") &&
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) &&
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  ) {
    return "image/jpeg";
  }
  return null;
}

function toBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function fetchRepoFiles(repo) {
  const url = `https://codeload.github.com/${encodeURIComponent(
    repo.owner
  )}/${encodeURIComponent(repo.repo)}/tar.gz/HEAD`;

  let response;
  try {
    response = await fetch(url, { redirect: "follow" });
  } catch {
    return { ok: false, status: 502, error: "Could not reach GitHub. Try again." };
  }

  if (response.status === 404) {
    return {
      ok: false,
      status: 404,
      error: "Repository not found. Check the link. Private repositories are not supported yet.",
    };
  }
  if (!response.ok) {
    return { ok: false, status: 502, error: "GitHub did not send the repository. Try again later." };
  }

  const tooLarge = {
    ok: false,
    status: 413,
    error: "This repository is too large to clone here.",
  };
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_DOWNLOAD) {
    await response.body?.cancel().catch(() => {});
    return tooLarge;
  }

  let packed;
  if (response.body) packed = await readLimited(response.body, MAX_DOWNLOAD);
  else packed = new Uint8Array(await response.arrayBuffer());
  if (!packed) return tooLarge;

  let raw;
  try {
    raw = await gunzip(packed, MAX_UNPACKED);
  } catch {
    return { ok: false, status: 400, error: "GitHub sent a file this app cannot open." };
  }
  if (!raw) return tooLarge;

  const entries = readTar(raw);
  const files = [];
  const assets = [];
  let skipped = 0;
  let total = 0;
  let assetBytes = 0;

  for (const entry of entries) {
    const clean = cleanPath(entry.path);
    if (!clean) {
      skipped++;
      continue;
    }
    // GitHub stores every file under one top folder: owner-repo-sha/.
    const slash = clean.indexOf("/");
    if (slash < 0) {
      skipped++;
      continue;
    }
    const path = clean.slice(slash + 1);
    if (!path || path.length > MAX_PATH) {
      skipped++;
      continue;
    }
    const mime = imageMime(path, entry.data);
    if (mime) {
      if (
        entry.data.length > MAX_IMAGE ||
        assetBytes + entry.data.length > MAX_ASSETS ||
        files.length + assets.length >= MAX_FILES
      ) {
        skipped++;
        continue;
      }
      assetBytes += entry.data.length;
      assets.push({ path, mime, data: toBase64(entry.data) });
      continue;
    }
    if (entry.data.length > MAX_FILE || looksBinary(entry.data)) {
      skipped++;
      continue;
    }
    let content;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(entry.data);
    } catch {
      skipped++;
      continue;
    }
    if (
      files.length + assets.length >= MAX_FILES ||
      total + content.length > MAX_TOTAL
    ) {
      skipped++;
      continue;
    }
    total += content.length;
    files.push({ path, content });
  }

  if (files.length === 0 && assets.length === 0) {
    return { ok: false, status: 422, error: "This repository has no files to clone." };
  }
  return { ok: true, files, assets, skipped, slug: repo.slug };
}
