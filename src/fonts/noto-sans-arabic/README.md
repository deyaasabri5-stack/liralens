# Noto Sans Arabic (vendored)

- Source: `@fontsource/noto-sans-arabic@5.3.1` (npm), files `files/noto-sans-arabic-arabic-{400,700}-normal.woff2`,
  the pre-built Arabic-range subset (Arabic letters, Arabic punctuation، ؛ ؟ and Arabic-Indic digits).
- Font: Noto Sans Arabic, Copyright 2022 The Noto Project Authors (https://github.com/notofonts/arabic).
- License: SIL Open Font License 1.1, see `OFL.txt` (copied unchanged from the package's `LICENSE`).
- Weights: 400 and 700 only. CSS weight 500 resolves to 400 and 600 to 700 by standard font matching.

Served from the site origin by `src/pages/fonts/[file].ts` (Story 7.5) only when Arabic is enabled (with `OFL.txt` at `/fonts/OFL.txt`), and
linked only from `lang="ar"` pages (`src/layouts/Base.astro`). The `@font-face` rules and the
`unicode-range` live in `src/lib/arabic-font.ts`. Do not edit the font files; replace them from a
newer package version instead, and update this note.
