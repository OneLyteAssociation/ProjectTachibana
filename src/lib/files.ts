// These helpers only read what the server sends, or turn a path into a
// label and a tree.

import { languageLabel } from "./languages";

export type TreeNode = {
  name: string;
  path: string;
  kind: "file" | "folder";
  children: TreeNode[];
};

export function languageOf(path: string): string {
  return languageLabel(path);
}

export function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: "", path: "", kind: "folder", children: [] };

  for (const path of [...paths].sort()) {
    const parts = path.split("/");
    let cursor = root;
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;
      const full = parts.slice(0, index + 1).join("/");
      let next = cursor.children.find((child) => child.name === part);
      if (!next) {
        next = {
          name: part,
          path: full,
          kind: isFile ? "file" : "folder",
          children: [],
        };
        cursor.children.push(next);
      }
      cursor = next;
    });
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] =>
    nodes
      .map((node) => ({ ...node, children: sortNodes(node.children) }))
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

  return sortNodes(root.children);
}
