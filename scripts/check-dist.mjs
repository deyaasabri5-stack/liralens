#!/usr/bin/env node
// Post-build check (Story 1.11), run by `npm run build` after `astro build`. Fails, listing each file,
// when a built page (dist/**/*.html) does not end with the Disclaimer: exactly one [data-disclaimer]
// element, containing a lang="tr" block, as the last element of the page's site <footer> (the one
// directly inside <body>).
// Later stories add more built-page checks here.
//
// Usage: node scripts/check-dist.mjs [path/to/dist]
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VOID = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr",
]);
/** Elements whose content is raw text, never tags. */
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);

const TAG = /<(\/?)([A-Za-z][A-Za-z0-9:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/**
 * @typedef {{ tag: string, attrs: Record<string, string>, children: Node[], parent: Node | null }} Node
 */

/** Parses an attribute string into a lowercase-keyed map (a bare attribute has the value ""). */
function parseAttrs(text) {
  /** @type {Record<string, string>} */
  const attrs = {};
  for (const m of text.matchAll(ATTR)) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return attrs;
}

/**
 * A minimal element tree of `html`: enough for the checks below on Astro's well-formed output.
 * Comments and raw-text contents are skipped; a stray end tag closes back to its matching element.
 * @param {string} html
 * @returns {Node}
 */
export function parseHtml(html) {
  /** @type {Node} */
  const root = { tag: "#root", attrs: {}, children: [], parent: null };
  const src = html.replace(/<!--[\s\S]*?-->/g, "");
  let current = root;
  TAG.lastIndex = 0;
  let m;
  while ((m = TAG.exec(src)) !== null) {
    const [, closing, rawName, attrText, selfClosing] = m;
    const tag = rawName.toLowerCase();
    if (closing) {
      let node = current;
      while (node !== root && node.tag !== tag) node = /** @type {Node} */ (node.parent);
      if (node !== root) current = /** @type {Node} */ (node.parent);
      continue;
    }
    /** @type {Node} */
    const node = { tag, attrs: parseAttrs(attrText), children: [], parent: current };
    current.children.push(node);
    if (VOID.has(tag) || selfClosing) continue;
    if (RAW_TEXT.has(tag)) {
      // Searched case-insensitively in the original string: lowercasing it first can change its
      // length ("İ" lowercases to two code units) and shift every index after it.
      const endTag = new RegExp(`</${tag}`, "gi");
      endTag.lastIndex = TAG.lastIndex;
      const end = endTag.exec(src)?.index ?? -1;
      TAG.lastIndex = end === -1 ? src.length : end;
      continue;
    }
    current = node;
  }
  return root;
}

/** Every element under `node` (depth first, document order). */
function* descendants(node) {
  for (const child of node.children) {
    yield child;
    yield* descendants(child);
  }
}

/**
 * The Disclaimer problems in one built page; empty when it passes.
 * @param {string} html
 * @returns {string[]}
 */
export function disclaimerErrors(html) {
  const root = parseHtml(html);
  const all = [...descendants(root)];
  const disclaimers = all.filter((n) => Object.hasOwn(n.attrs, "data-disclaimer"));
  if (disclaimers.length !== 1) return [`expected exactly one [data-disclaimer], found ${disclaimers.length}`];
  const [disclaimer] = disclaimers;
  const errors = [];
  if (![...descendants(disclaimer)].some((n) => n.attrs.lang === "tr")) {
    errors.push('the Disclaimer has no lang="tr" block');
  }
  // The site footer is a direct child of <body>; footers inside articles or quotes do not count.
  const footers = all.filter((n) => n.tag === "footer" && n.parent?.tag === "body");
  if (footers.length !== 1) {
    errors.push(`expected exactly one site <footer> (a child of <body>), found ${footers.length}`);
  } else if (disclaimer.parent !== footers[0] || footers[0].children.at(-1) !== disclaimer) {
    errors.push("the Disclaimer is not the last element of the <footer>");
  }
  return errors;
}

/** Every `.html` file under `dir`, sorted. */
function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".html"))
    .map((e) => join(e.parentPath, e.name))
    .sort();
}

/**
 * Checks every built page under `distDir`.
 * @param {string} distDir
 * @returns {{ files: number, failures: { file: string, errors: string[] }[] }}
 */
export function checkDist(distDir) {
  const files = htmlFiles(distDir);
  const failures = [];
  for (const file of files) {
    const errors = disclaimerErrors(readFileSync(file, "utf8"));
    if (errors.length > 0) failures.push({ file: relative(distDir, file), errors });
  }
  return { files: files.length, failures };
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const distDir = resolve(process.argv[2] ?? fileURLToPath(new URL("../dist", import.meta.url)));
  const { files, failures } = checkDist(distDir);
  if (files === 0) {
    console.error(`check-dist: no .html files under ${distDir}`);
    process.exit(1);
  }
  if (failures.length > 0) {
    console.error(`check-dist: ${failures.length} of ${files} built pages fail the Disclaimer check:`);
    for (const { file, errors } of failures) console.error(`  ${file}: ${errors.join("; ")}`);
    process.exit(1);
  }
  console.log(`check-dist: all ${files} built pages end with the Disclaimer`);
}
