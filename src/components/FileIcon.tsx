import { Braces, FileCode2, FileJson, FileText, Image as ImageIcon, Settings } from "lucide-react";

const MAP: Record<string, { icon: typeof FileText; color: string }> = {
  ts: { icon: FileCode2, color: "var(--blue)" },
  tsx: { icon: FileCode2, color: "var(--blue)" },
  js: { icon: FileCode2, color: "var(--yellow)" },
  jsx: { icon: FileCode2, color: "var(--yellow)" },
  css: { icon: Braces, color: "var(--violet)" },
  json: { icon: FileJson, color: "var(--yellow)" },
  md: { icon: FileText, color: "var(--blue)" },
  png: { icon: ImageIcon, color: "var(--accent)" },
  jpg: { icon: ImageIcon, color: "var(--accent)" },
  jpeg: { icon: ImageIcon, color: "var(--accent)" },
};

export function FileIcon({ name, size = 14 }: { name: string; size?: number }) {
  const ext = name.split(".").pop() ?? "";
  const entry = MAP[ext] ?? { icon: FileText, color: "var(--ink-dim)" };
  const Icon = name.startsWith(".tachibana") ? Settings : entry.icon;
  const color = name.startsWith(".tachibana") ? "var(--ink-dim)" : entry.color;
  return <Icon size={size} color={color} className="file-icon" strokeWidth={1.7} />;
}
