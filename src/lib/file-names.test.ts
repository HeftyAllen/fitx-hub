import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Windows and Macs see Figure.tsx and figure.ts as one name when something imports "./Figure", and open the wrong file.
it("has no two files whose names differ only in capitals", () => {
  const seen = new Map<string, string>(), clashes: string[] = [];
  const look = (folder: string) => { for (const item of readdirSync(folder, { withFileTypes: true })) { const path = join(folder, item.name); if (item.isDirectory()) { look(path); continue; } if (!/\.(ts|tsx|js|jsx|mjs)$/.test(item.name) || item.name.endsWith(".d.ts")) continue; const key = path.replace(/\.\w+$/, "").toLowerCase(), other = seen.get(key); if (other) clashes.push(`${other} and ${path}`); else seen.set(key, path); } };
  look("src"); expect(clashes).toEqual([]);
});
