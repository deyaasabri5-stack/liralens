/**
 * The published Events, read by the pipeline for the marker-owed alerts (Story 2.5).
 *
 * An Event is `{dir}/{id}/meta.yaml` plus `{lang}.md` files. It is published when at least one
 * `{lang}.md` passes the review gate (`isPublishable`, no legal review for Events), exactly as on
 * the site (src/lib/content/events.ts). An Event whose meta.yaml cannot be read or fails its schema
 * is reported in `problems` and ignored; an invalid `{lang}.md` is reported, and the Event is still
 * kept when another language is published (`npm run lint` is where content errors fail). A missing
 * directory means no Events. Plain, erasable TypeScript only: Node runs this file with type stripping.
 */
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { EVENT_LANGS, eventMetaSchema, eventTextSchema, type EventMeta } from "../src/lib/content/event-schemas.ts";
import { isPublishable } from "../src/lib/content/gate.ts";

/** What the alerts need of a published Event (the fields `explainingEvent` matches on). */
export interface PublishedEvent {
  readonly id: string;
  readonly rateDate: string;
  readonly scope: EventMeta["scope"];
  readonly pairs?: readonly string[];
}

export interface PublishedEvents {
  readonly events: PublishedEvent[];
  /** One line per ignored Event, naming its id and file. */
  readonly problems: string[];
}

const NO_LEGAL = { requiresLegal: false, legalReviewed: false } as const;

/** Parses YAML the way Astro's content loaders do (core schema, timestamps, merge keys), as scripts/check-events.ts. */
function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { customTags: ["timestamp"], merge: true, schema: "core" });
  if (doc.errors.length > 0) throw doc.errors[0];
  return doc.toJS();
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

const firstIssue = (issues: readonly { path: readonly PropertyKey[]; message: string }[]): string => {
  const i = issues[0];
  return i ? `${i.path.map(String).join(".") || "(root)"}: ${i.message}` : "invalid";
};

/** The problem with one `{lang}.md`, or whether it is publishable. */
function readLanguage(id: string, file: string, full: string): boolean | string {
  if (lstatSync(full).isSymbolicLink() || !lstatSync(full).isFile()) return `${id}/${file}: not a regular file`;
  const fm = FRONTMATTER.exec(readFileSync(full, "utf8"));
  if (!fm) return `${id}/${file}: missing frontmatter`;
  const text = eventTextSchema.safeParse(parseYaml(fm[1] ?? ""));
  if (!text.success) return `${id}/${file}: frontmatter ${firstIssue(text.error.issues)}`;
  return isPublishable(text.data, NO_LEGAL);
}

/**
 * Reads one Event directory: the Event when it is published (`null` when not), plus a problem
 * line per invalid file. An invalid language file is reported but does not hide another
 * language that is published.
 */
function readEvent(id: string, eventDir: string): { event: PublishedEvent | null; problems: string[] } {
  const metaPath = join(eventDir, "meta.yaml");
  if (!existsSync(metaPath) || lstatSync(metaPath).isSymbolicLink()) return { event: null, problems: [`${id}/meta.yaml: missing`] };
  const meta = eventMetaSchema.safeParse(parseYaml(readFileSync(metaPath, "utf8")));
  if (!meta.success) return { event: null, problems: [`${id}/meta.yaml: ${firstIssue(meta.error.issues)}`] };

  const problems: string[] = [];
  let published = false;
  for (const file of readdirSync(eventDir).sort()) {
    const lang = /^([^.]+)\.md$/.exec(file)?.[1];
    if (lang === undefined || !EVENT_LANGS.includes(lang)) continue;
    try {
      const read = readLanguage(id, file, join(eventDir, file));
      if (typeof read === "string") problems.push(read);
      else if (read) published = true;
    } catch (e) {
      problems.push(`${id}/${file}: unreadable (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  if (!published) return { event: null, problems };
  const { rateDate, scope, pairs } = meta.data;
  return { event: pairs === undefined ? { id, rateDate, scope } : { id, rateDate, scope, pairs }, problems };
}

/** The published Events under `dir` (by id), and a line for each Event that was ignored as invalid. */
export function readPublishedEvents(dir: string): PublishedEvents {
  const events: PublishedEvent[] = [];
  const problems: string[] = [];
  if (!existsSync(dir) || !lstatSync(dir).isDirectory()) return { events, problems };
  for (const id of readdirSync(dir).sort()) {
    if (id.startsWith(".")) continue;
    const full = join(dir, id);
    if (lstatSync(full).isSymbolicLink() || !lstatSync(full).isDirectory()) continue;
    try {
      const read = readEvent(id, full);
      problems.push(...read.problems);
      if (read.event !== null) events.push(read.event);
    } catch (e) {
      problems.push(`${id}: unreadable (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  return { events, problems };
}
