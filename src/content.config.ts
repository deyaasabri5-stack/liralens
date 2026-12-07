// Content collections (AD-6, Story 1.11). Reviewed fixed texts live in
// src/content/fixed/{id}/{lang}.md (Markdown body, review flags in the frontmatter) next to
// src/content/fixed/{id}/meta.yaml. The schemas and the tr/en/ar/ru file-name rule are in
// src/lib/content/schemas.ts. No MDX.
import { existsSync, readdirSync } from "node:fs";
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { eventMetaId, eventMetaSchema, eventTextId, eventTextSchema } from "./lib/content/event-schemas";
import {
  fixedMetaId,
  fixedMetaSchema,
  fixedTextId,
  fixedTextSchema,
  pageMetaId,
  pageMetaSchema,
  pageTextId,
  pageTextSchema,
} from "./lib/content/schemas";
import { learnMetaId, learnMetaSchema, learnTextId, learnTextSchema } from "./lib/content/learn-schemas";
import { upcomingMetaId, upcomingMetaSchema, upcomingTextId, upcomingTextSchema } from "./lib/content/upcoming-schemas";

const FIXED_BASE = "./src/content/fixed";

const fixed = defineCollection({
  loader: glob({ pattern: "*/*.md", base: FIXED_BASE, generateId: fixedTextId }),
  schema: fixedTextSchema,
});

const fixedMeta = defineCollection({
  loader: glob({ pattern: "*/meta.yaml", base: FIXED_BASE, generateId: fixedMetaId }),
  schema: fixedMetaSchema,
});

// Events (Story 2.4): src/content/events/{id}/meta.yaml + {lang}.md. Schemas and the id rule are in
// src/lib/content/event-schemas.ts; the cross-file rules and the editorial lint run in
// scripts/check-events.ts (npm run lint and npm run build). The gate is applied in src/lib/content/events.ts.
// LL_EVENTS_DIR (Story 2.6) points both collections at another directory: the e2e fixture build uses
// the synthetic Events in tests/fixtures/site-events. Default (unset or empty): src/content/events.
// It is refused unless LL_OUT_DIR names another output than dist/, so the synthetic (reviewed) fixture
// Events can never be built into the deployable site.
const EVENTS_DIR = process.env.LL_EVENTS_DIR;
const OUT_DIR = (process.env.LL_OUT_DIR ?? "").replace(/^\.\//, "").replace(/\/+$/, "");
if (EVENTS_DIR && (OUT_DIR === "" || OUT_DIR === "dist")) {
  throw new Error("LL_EVENTS_DIR is set but LL_OUT_DIR is not (or is dist): fixture Events must never build into dist/");
}
const EVENTS_BASE = EVENTS_DIR || "./src/content/events";

// Fixed-text fixtures (Story 5.5): LL_FIXED_DIR points the overlay collections at another directory
// (the e2e fixture build uses tests/fixtures/site-fixed). A fixed text there replaces the one with the
// same id from src/content/fixed (src/lib/content/fixed.ts merges them); every other id is unchanged.
// Refused, like LL_EVENTS_DIR, unless LL_OUT_DIR names another output than dist/. Default (unset or
// empty): src/content/fixed itself, so the overlay changes nothing.
const FIXED_OVERLAY_DIR = process.env.LL_FIXED_DIR;
if (FIXED_OVERLAY_DIR && (OUT_DIR === "" || OUT_DIR === "dist")) {
  throw new Error("LL_FIXED_DIR is set but LL_OUT_DIR is not (or is dist): fixture fixed texts must never build into dist/");
}
const FIXED_OVERLAY_BASE = FIXED_OVERLAY_DIR || FIXED_BASE;

const fixedOverlay = defineCollection({
  loader: glob({ pattern: "*/*.md", base: FIXED_OVERLAY_BASE, generateId: fixedTextId }),
  schema: fixedTextSchema,
});

const fixedOverlayMeta = defineCollection({
  loader: glob({ pattern: "*/meta.yaml", base: FIXED_OVERLAY_BASE, generateId: fixedMetaId }),
  schema: fixedMetaSchema,
});


const events = defineCollection({
  loader: glob({ pattern: "*/*.md", base: EVENTS_BASE, generateId: eventTextId }),
  schema: eventTextSchema,
});

const eventMeta = defineCollection({
  loader: glob({ pattern: "*/meta.yaml", base: EVENTS_BASE, generateId: eventMetaId }),
  schema: eventMetaSchema,
});

// Trust pages (Story 3.1): src/content/pages/{id}/meta.yaml + {lang}.md (About & İletişim; later
// Privacy, Terms, Sources & Method). The gate and the fallback are applied in src/lib/content/pages.ts.
// LL_PAGES_DIR points both collections at another directory (the e2e fixture build uses the reviewed
// fixture pages in tests/fixtures/site-pages); refused, like LL_EVENTS_DIR, unless LL_OUT_DIR names
// another output than dist/. Default (unset or empty): src/content/pages.
const PAGES_DIR = process.env.LL_PAGES_DIR;
if (PAGES_DIR && (OUT_DIR === "" || OUT_DIR === "dist")) {
  throw new Error("LL_PAGES_DIR is set but LL_OUT_DIR is not (or is dist): fixture pages must never build into dist/");
}
const PAGES_BASE = PAGES_DIR || "./src/content/pages";

const pages = defineCollection({
  loader: glob({ pattern: "*/*.md", base: PAGES_BASE, generateId: pageTextId }),
  schema: pageTextSchema,
});

const pageMeta = defineCollection({
  loader: glob({ pattern: "*/meta.yaml", base: PAGES_BASE, generateId: pageMetaId }),
  schema: pageMetaSchema,
});

// Upcoming Event notes (Story 4.2): src/content/upcoming/{id}/meta.yaml + {lang}.md, where {id} is a
// calendar id from data/calendar/events.json. Schemas in src/lib/content/upcoming-schemas.ts; the
// calendar join, the gate and the no-prediction lint run in scripts/check-upcoming.ts (npm run lint
// and npm run build). LL_UPCOMING_DIR points both collections at another directory; refused, like
// LL_EVENTS_DIR, unless LL_OUT_DIR names another output than dist/. Default: src/content/upcoming.
const UPCOMING_DIR = process.env.LL_UPCOMING_DIR;
if (UPCOMING_DIR && (OUT_DIR === "" || OUT_DIR === "dist")) {
  throw new Error("LL_UPCOMING_DIR is set but LL_OUT_DIR is not (or is dist): fixture notes must never build into dist/");
}
const UPCOMING_BASE = UPCOMING_DIR || "./src/content/upcoming";

const upcoming = defineCollection({
  loader: glob({ pattern: "*/*.md", base: UPCOMING_BASE, generateId: upcomingTextId }),
  schema: upcomingTextSchema,
});

const upcomingMeta = defineCollection({
  loader: glob({ pattern: "*/meta.yaml", base: UPCOMING_BASE, generateId: upcomingMetaId }),
  schema: upcomingMetaSchema,
});

// Learn Articles (Story 6.1): src/content/learn/{id}/meta.yaml + {lang}.md, Markdown only. Schemas
// and the id rule are in src/lib/content/learn-schemas.ts; the citation rules run in
// scripts/check-learn.ts (npm run lint and npm run build). The gate is applied in src/lib/content/learn.ts.
// LL_LEARN_DIR points both collections at another directory (the e2e fixture build uses the synthetic
// Articles in tests/fixtures/site-learn/learn); refused, like LL_EVENTS_DIR, unless LL_OUT_DIR names
// another output than dist/. Default (unset or empty): src/content/learn.
const LEARN_DIR = process.env.LL_LEARN_DIR;
if (LEARN_DIR && (OUT_DIR === "" || OUT_DIR === "dist")) {
  throw new Error("LL_LEARN_DIR is set but LL_OUT_DIR is not (or is dist): fixture Articles must never build into dist/");
}
const LEARN_BASE = LEARN_DIR || "./src/content/learn";
// Until the first Article exists (only a .gitkeep), an empty inline loader keeps the build free of the
// glob loader's "No files found" warnings. Adding the first Article needs a dev-server restart.
const LEARN_EMPTY = !existsSync(LEARN_BASE) || readdirSync(LEARN_BASE).every((f) => f.startsWith("."));

const learn = defineCollection({
  loader: LEARN_EMPTY ? async () => [] : glob({ pattern: "*/*.md", base: LEARN_BASE, generateId: learnTextId }),
  schema: learnTextSchema,
});

const learnMeta = defineCollection({
  loader: LEARN_EMPTY ? async () => [] : glob({ pattern: "*/meta.yaml", base: LEARN_BASE, generateId: learnMetaId }),
  schema: learnMetaSchema,
});

export const collections = {
  fixed,
  fixedMeta,
  fixedOverlay,
  fixedOverlayMeta,
  events,
  eventMeta,
  pages,
  pageMeta,
  upcoming,
  upcomingMeta,
  learn,
  learnMeta,
};
