/**
 * The Learn chart's browser controller (Story 6.5, SeriesChart, AD-9, AD-17). Part of the page's
 * initial JS, so it stays tiny: its only runtime import is the tiny src/lib/track.ts (Story 8.2).
 * Plot, Zod and the labels live in the lazy draw module (series-chart-draw.ts), loaded with a
 * dynamic `import()` only when the chart nears the viewport (IntersectionObserver, about one
 * viewport ahead; at once without it).
 *
 * One fetch of `/data/series/{id}.json` per load attempt; resizes redraw from the parsed
 * Observations. A failure (chunk, network, status, JSON, schema or series) shows "Chart data
 * couldn't load." and "Try again", which retries; the summary, caption, keys note, toggle and table
 * are hidden then. An empty file shows the empty text in place of the plot (no axes, no table
 * toggle). The region is `aria-busy="true"` (set here, never in the markup) until the chart is
 * drawn, empty or has failed. The crosshair is wired once by the lazy `attachSeriesCrosshair`.
 */
import { trackChartInView } from "../../lib/track";

type DrawModule = typeof import("./series-chart-draw");
type History = Awaited<ReturnType<DrawModule["loadSeries"]>>;
type SeriesId = Parameters<DrawModule["loadSeries"]>[1];
type Range = Parameters<DrawModule["renderSeries"]>[3];
type Lang = Parameters<DrawModule["renderSeries"]>[4];

const loadDrawModule = (): Promise<DrawModule> => import("./series-chart-draw");

/** Sets up every Learn chart in `doc`. */
export function setUpSeriesCharts(doc: Document): void {
  for (const root of doc.querySelectorAll<HTMLElement>("[data-series-chart]")) setUp(root);
}

function setUp(root: HTMLElement): void {
  const url = root.dataset.url ?? "";
  const id = (root.dataset.series ?? "") as SeriesId;
  const range = (root.dataset.range ?? "all") as Range;
  const lang = (root.dataset.lang ?? "") as Lang;
  const q = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-series-${name}]`);
  const plot = q("plot");
  const skeleton = q("skeleton");
  const empty = q("empty");
  const error = q("error");
  const retry = q<HTMLButtonElement>("retry");
  const summary = q("summary");
  const caption = q("caption");
  const keysNote = q("keys");
  const toggle = q<HTMLButtonElement>("table-toggle");
  const tableBox = q("table");
  const overlay = q("crosshair");
  const rule = q("crosshair-rule");
  const dot = q("crosshair-dot");
  const label = q("label");
  const live = q("live");
  if (!plot || !skeleton || !empty || !error || !retry || !summary || !caption || !keysNote || !toggle || !tableBox) return;
  if (!overlay || !rule || !dot || !label || !live) return;

  // Busy from the moment the script runs (never in the markup, so a page without JS is not stuck busy).
  root.setAttribute("aria-busy", "true");

  let mod: DrawModule | null = null;
  let history: History | null = null;
  let loading = false;
  let lastWidth = -1;
  let drawn: ReturnType<DrawModule["renderSeries"]> | null = null;
  let crosshair: ReturnType<DrawModule["attachSeriesCrosshair"]> | null = null;

  const tableOpen = (): boolean => toggle!.getAttribute("aria-expanded") === "true";

  /** Shows (building it from the latest draw) or hides the table, and syncs `aria-expanded`. */
  function setTable(open: boolean): void {
    toggle!.setAttribute("aria-expanded", String(open));
    if (open && drawn && !drawn.empty) tableBox!.replaceChildren(drawn.table());
    else tableBox!.replaceChildren();
    tableBox!.hidden = !open;
  }

  /** Hides everything a draw fills (summary, caption, keys note, toggle, table, crosshair, SVG). */
  function clearDrawn(): void {
    drawn = null;
    crosshair?.reset();
    live!.textContent = "";
    summary!.hidden = true;
    caption!.hidden = true;
    keysNote!.hidden = true;
    toggle!.hidden = true;
    setTable(false);
    plot!.querySelector("svg")?.remove();
  }

  function showError(): void {
    clearDrawn();
    skeleton!.hidden = true;
    empty!.hidden = true;
    plot!.hidden = true;
    error!.hidden = false;
    root.removeAttribute("aria-busy");
    root.dataset.seriesState = "failed";
  }

  function draw(): void {
    if (!mod || !history) return;
    let next: ReturnType<DrawModule["renderSeries"]>;
    try {
      plot!.hidden = false;
      next = mod.renderSeries(plot!, history, id, range, lang);
    } catch {
      showError();
      return;
    }
    skeleton!.hidden = true;
    error!.hidden = true;
    if (next.empty) {
      clearDrawn();
      drawn = next;
      plot!.hidden = true;
      empty!.textContent = next.summary;
      empty!.hidden = false;
      root.removeAttribute("aria-busy");
      root.dataset.seriesState = "empty";
      return;
    }
    drawn = next;
    empty!.hidden = true;
    plot!.querySelector("svg")?.remove();
    plot!.append(next.svg);
    lastWidth = plot!.clientWidth;
    plot!.dataset.windowStart = next.start;
    plot!.dataset.windowEnd = next.end;
    plot!.dataset.segments = String(next.segments);
    plot!.setAttribute("aria-label", next.name);
    summary!.textContent = next.summary;
    summary!.hidden = false;
    caption!.textContent = next.caption;
    caption!.hidden = false;
    keysNote!.hidden = false;
    toggle!.hidden = false;
    setTable(tableOpen());
    crosshair ??= mod.attachSeriesCrosshair({ plot: plot!, overlay: overlay!, rule: rule!, dot: dot!, label: label!, live: live! }, id, lang);
    crosshair.update(next);
    root.removeAttribute("aria-busy");
    root.dataset.seriesState = "drawn";
    // Story 8.2: `chart_view` once this chart is drawn and in view (once per page load); no pair.
    trackChartInView(root);
  }

  async function load(): Promise<void> {
    if (loading) return;
    loading = true;
    // Hiding the focused "Try again" would drop focus to <body>: keep it in the region, on its heading.
    if (retry!.contains(document.activeElement)) root.querySelector<HTMLElement>("h2")?.focus();
    error!.hidden = true;
    plot!.hidden = false;
    skeleton!.hidden = false;
    root.setAttribute("aria-busy", "true");
    delete root.dataset.seriesState;
    try {
      mod = await loadDrawModule();
      history = await mod.loadSeries(url, id);
    } catch {
      history = null;
      loading = false;
      showError();
      return;
    }
    loading = false;
    draw();
  }

  toggle.addEventListener("click", () => {
    setTable(!tableOpen());
  });

  retry.addEventListener("click", () => {
    void load();
  });

  if (typeof ResizeObserver === "function") {
    let frame = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (history && !loading && !plot.hidden && plot.clientWidth !== lastWidth) draw();
      });
    }).observe(plot);
  }

  if (typeof IntersectionObserver === "function") {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          void load();
        }
      },
      { rootMargin: "100% 0% 100% 0%" },
    );
    io.observe(root);
  } else {
    void load();
  }
}
