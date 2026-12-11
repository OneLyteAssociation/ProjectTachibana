import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The preview hostname is passed per process, so no host is baked into this file.
const previewHost = process.env.PREVIEW_HOST;

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: previewHost ? [previewHost] : undefined,
  },
});
