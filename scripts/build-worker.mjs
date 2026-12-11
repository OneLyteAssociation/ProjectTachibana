// Bundle the Worker for Freebuff Sites and write the deploy manifest.
import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";

await mkdir("worker/dist", { recursive: true });

await build({
  entryPoints: ["worker/index.js"],
  outfile: "worker/dist/worker.js",
  bundle: true,
  format: "esm",
  target: "es2022",
  platform: "neutral",
  mainFields: ["module", "main"],
  conditions: ["worker", "browser"],
  logLevel: "info",
});

// Paths in the manifest are relative to the manifest file, so it lives at
// the workspace root next to dist/ and worker/.
await writeFile(
  "deploy.json",
  `${JSON.stringify(
    {
      entrypoint: "worker.js",
      compatibilityDate: "2025-06-01",
      modules: [{ name: "worker.js", type: "esm", path: "worker/dist/worker.js" }],
      assetsDirectory: "dist",
      spa: true,
    },
    null,
    2
  )}\n`
);
