import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Story 1.14 (AD-5, NFR-P2): the Converter never imports Plot and never calls the network. Every
// source file the Converter reaches through relative imports (frontmatter and client script) is
// checked, so a new import cannot slip either in.

const root = fileURLToPath(new URL("../..", import.meta.url));
const ENTRIES = [
  "src/components/Converter.astro",
  "src/lib/converter-view.ts",
  "src/lib/data/slice.ts",
  "src/lib/analytics/derive.ts",
];
const IMPORT = /(?<![\w$.])(?:import|export)\s*(?:[^"'`();]*?\bfrom\s*)?(["'])([^"'\n]+)\1|\bimport\s*\(\s*(["'])([^"'\n]+)\3/g;

function resolveImport(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(from), spec);
  for (const candidate of [base, `${base}.ts`, `${base}.astro`, join(base, "index.ts")]) {
    if (existsSync(candidate) && !candidate.endsWith("/") && /\.(ts|astro|json|mjs|js)$/.test(candidate)) return candidate;
  }
  throw new Error(`cannot resolve ${spec} from ${relative(root, from)}`);
}

/** Every file reachable from the entries, with the bare specifiers each imports. */
function converterGraph(): Map<string, { text: string; bare: string[] }> {
  const graph = new Map<string, { text: string; bare: string[] }>();
  const queue = ENTRIES.map((e) => join(root, e));
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (graph.has(file)) continue;
    const text = readFileSync(file, "utf8");
    const bare: string[] = [];
    graph.set(file, { text, bare });
    if (file.endsWith(".json")) continue;
    for (const m of text.matchAll(IMPORT)) {
      const spec = m[2] ?? m[4]!;
      const next = resolveImport(file, spec);
      if (next === null) bare.push(spec);
      else queue.push(next);
    }
  }
  return graph;
}

describe("Converter sources", () => {
  const graph = converterGraph();

  it("reach the expected modules", () => {
    const files = [...graph.keys()].map((f) => relative(root, f).split("\\").join("/"));
    expect(files).toEqual(expect.arrayContaining([...ENTRIES, "src/lib/prefs.ts", "src/i18n/format.ts", "src/lib/rate-view.ts"]));
  });

  it("never import @observablehq/plot", () => {
    const offenders = [...graph].filter(([, { text, bare }]) => text.includes("@observablehq/plot") || bare.some((b) => b.startsWith("@observablehq/")));
    expect(offenders.map(([f]) => relative(root, f))).toEqual([]);
  });

  it("never call fetch or open other network requests", () => {
    const NETWORK = /\bfetch\s*\(|\bXMLHttpRequest\b|\bnew\s+WebSocket\b|\bnavigator\.sendBeacon\b|\bEventSource\b/;
    const offenders = [...graph].filter(([, { text }]) => NETWORK.test(text));
    expect(offenders.map(([f]) => relative(root, f))).toEqual([]);
  });
});
