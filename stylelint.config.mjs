// Style lints (AD-8, Story 1.8). Run by `npm run lint` over src/**/*.{css,astro}.
// Core rules only. src/styles/tokens.css is the only file allowed raw colors and px sizes.
// Physical properties are rejected everywhere so RTL (Epic 7) needs no CSS changes.
// Reflow and elevation guards (Story 1.9): no clipping overflow, no text-overflow (text wraps, never
// truncates, no line-clamp) and no box-shadow other than none or var(--shadow-overlay), no drop-shadow
// filter and no text-shadow (the design is flat).

/** Hex, named colors and color functions: use var(--color-…) from tokens.css. */
const COLOR_RULES = {
  "color-no-hex": [true, { message: "Raw hex color: use a var(--color-…) token from tokens.css" }],
  "color-named": ["never", { message: "Named color: use a var(--color-…) token from tokens.css" }],
  "function-disallowed-list": [
    ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color", "color-mix", "light-dark", "device-cmyk"],
    { message: (fn) => `Color function "${fn}()": use a var(--color-…) token from tokens.css` },
  ],
};

/** No px for spacing, sizes, font size or radius. Border/outline widths and media queries may use px. */
const PX_RULES = {
  "declaration-property-unit-disallowed-list": [
    {
      "/^(margin|padding|inset|scroll-margin|scroll-padding)/": ["px"],
      "/gap$/": ["px"],
      "/size$/": ["px"],
      "/radius$/": ["px"],
      "/^(font|line-height|letter-spacing|flex|flex-basis|text-indent)$/": ["px"],
      "/^grid-template-(columns|rows)$/": ["px"],
    },
    { message: (prop, unit) => `Raw ${unit} in "${prop}": use a var(--space-…), var(--type-…) or var(--radius-…) token` },
  ],
};

// One level of nested parentheses is enough for calc(var(--x) * 2): spaces inside (...) do not count.
const MULTI_VALUE = "/^(?:[^\\s(]|\\((?:[^()]|\\([^()]*\\))*\\))+\\s+\\S/";

// Any box-shadow value except exactly `none` or `var(--shadow-overlay)` (sheets, menus, Toast).
const BOX_SHADOW_NOT_ALLOWED = "/^(?!\\s*(?:none|var\\(\\s*--shadow-overlay\\s*\\))\\s*$)/i";

export default {
  // Every disable must say why, cover a real rule and actually be needed.
  reportDescriptionlessDisables: true,
  reportInvalidScopeDisables: true,
  reportNeedlessDisables: true,
  rules: {
    ...COLOR_RULES,
    ...PX_RULES,
    "property-disallowed-list": [
      [
        "/^(margin|padding|border|scroll-margin|scroll-padding)-(top|right|bottom|left)(-.+)?$/",
        "/^(top|right|bottom|left)$/",
        "/^(min-|max-)?(width|height)$/",
        "/^border-(top|bottom)-(left|right)-radius$/",
        "/^overflow-(x|y)$/",
        "/^overscroll-behavior-(x|y)$/",
        "/^contain-intrinsic-(width|height)$/",
        "/^background-position-(x|y)$/",
        "text-overflow",
        "line-clamp",
        "-webkit-line-clamp",
      ],
      {
        message: (prop) =>
          /^(text-overflow|(-webkit-)?line-clamp)$/.test(prop)
            ? `${prop} is not allowed: text wraps and is never truncated (reflow, WCAG 1.4.10/1.4.12)`
            : `Physical property "${prop}": use the logical form (inline/block, start/end)`,
      },
    ],
    "declaration-property-value-disallowed-list": [
      {
        "/^(text-align|float|clear)$/": ["/^(left|right)$/i"],
        "/^(background-position|transform-origin|object-position|text-align-last|justify-content|justify-items|justify-self)$/":
          ["/\\b(left|right)\\b/i"],
        "/^(margin|padding|inset|scroll-margin|scroll-padding|border-width|border-style|border-color|border-radius)$/": [
          MULTI_VALUE,
        ],
        "text-transform": ["/uppercase/i"],
        "/^overflow(-inline|-block)?$/": ["/\\b(hidden|clip)\\b/i"],
        "box-shadow": [BOX_SHADOW_NOT_ALLOWED],
        filter: ["/drop-shadow/i"],
        "text-shadow": ["/^(?!\\s*none\\s*$)/i"],
      },
      {
        message: (prop, value) => {
          if (prop === "text-transform") return "text-transform: uppercase is not allowed: keep casing in the reviewed text";
          if (/^overflow/.test(prop)) {
            return `"${prop}: ${value}" clips content: text must reflow and never be cut off (WCAG 1.4.10/1.4.12)`;
          }
          if (prop === "box-shadow") return `"box-shadow: ${value}": the design is flat; use none or var(--shadow-overlay)`;
          if (prop === "filter" || prop === "text-shadow") return `"${prop}: ${value}": the design is flat; no shadows`;
          return `"${prop}: ${value}" is physical: use start/end or the -inline/-block longhands`;
        },
      },
    ],
  },
  overrides: [
    {
      files: ["**/*.astro"],
      customSyntax: "postcss-html",
    },
    {
      files: ["src/styles/tokens.css"],
      rules: {
        "color-no-hex": null,
        "color-named": null,
        "function-disallowed-list": null,
        "declaration-property-unit-disallowed-list": null,
      },
    },
  ],
};
