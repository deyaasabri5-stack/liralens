// Content collections (AD-6, Story 1.11). Reviewed fixed texts live in
// src/content/fixed/{id}/{lang}.md (Markdown body, review flags in the frontmatter) next to
// src/content/fixed/{id}/meta.yaml. The schemas and the tr/en/ar/ru file-name rule are in
// src/lib/content/schemas.ts. No MDX.
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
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

export const collections = { fixed, fixedMeta };
