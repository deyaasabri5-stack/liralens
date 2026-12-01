// Content collections (AD-6, Story 1.11). Reviewed fixed texts live in
// src/content/fixed/{id}/{lang}.md (Markdown body, review flags in the frontmatter) next to
// src/content/fixed/{id}/meta.yaml. The schemas and the tr/en/ar/ru file-name rule are in
// src/lib/content/schemas.ts. No MDX.
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { eventMetaId, eventMetaSchema, eventTextId, eventTextSchema } from "./lib/content/event-schemas";
import { fixedMetaId, fixedMetaSchema, fixedTextId, fixedTextSchema } from "./lib/content/schemas";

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
const EVENTS_BASE = "./src/content/events";

const events = defineCollection({
  loader: glob({ pattern: "*/*.md", base: EVENTS_BASE, generateId: eventTextId }),
  schema: eventTextSchema,
});

const eventMeta = defineCollection({
  loader: glob({ pattern: "*/meta.yaml", base: EVENTS_BASE, generateId: eventMetaId }),
  schema: eventMetaSchema,
});

export const collections = { fixed, fixedMeta, events, eventMeta };
