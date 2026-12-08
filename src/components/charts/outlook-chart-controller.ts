/**
 * The Outlook chart's browser controller (Story 5.5, AD-9, AD-17). Part of the page's initial JS,
 * so it stays tiny: its only runtime import is the tiny src/lib/track.ts (Story 8.2). Plot lives
 * in the lazy draw module (outlook-chart-draw.ts), loaded with a dynamic `import()` only when the
 * chart nears the viewport (IntersectionObserver, about one viewport ahead; at once without
 * IntersectionObserver).
 *
 * The data is the page's inline JSON (`script[data-outlook-data]`): never fetched, never
 * recomputed. The summary, caption and table are server-rendered, so they work without JS; this
 * file only draws the plot. The region is `aria-busy="true"` until the plot is drawn or has failed;
 * a failure (chunk or data) removes the plot area and keeps the text. Resizes redraw at the new
 * width. No fade, no transition.
 *
 * Story 5.6, the Horizon chips (native radios): on `change` the summary, the explanation (one
 * prepared text per visible horizon in the section named by `data-explanation`) and the band
 * emphasis switch to the chip's horizon. Only values prepared at build time are swapped (the
 * radio's `data-summary`, the prepared explanations); nothing is recomputed or fetched, and focus
 * never moves. The plot is redrawn with the new selection when Plot is loaded, else the selection
 * is used at the first draw. A held chip (`data-held`, aria-disabled) never keeps the check: the
 * previous chip gets it back (none when there was none) and nothing else changes.
 */
import { trackChartInView } from "../../lib/track";

type DrawModule = typeof import("./outlook-chart-draw");

const loadDrawModule = (): Promise<DrawModule> => import("./outlook-chart-draw");

/** Sets up every Outlook chart in `doc`. */
export function setUpOutlookCharts(doc: Document): void {
  for (const root of doc.querySelectorAll<HTMLElement>("[data-outlook-chart]")) setUp(root);
}

function setUp(root: HTMLElement): void {
  const stage = root.querySelector<HTMLElement>("[data-outlook-stage]");
  const plot = root.querySelector<HTMLElement>("[data-outlook-plot]");
  const skeleton = root.querySelector<HTMLElement>("[data-outlook-skeleton]");
  if (!stage || !plot || !skeleton) return;

  let selectedDays: number | null = root.dataset.selectedDays ? Number(root.dataset.selectedDays) : null;
  setUpChips(root, (days) => {
    selectedDays = days;
    draw();
  });

  // Busy from the moment the script runs (never in the markup, so a page without JS is not stuck busy).
  root.setAttribute("aria-busy", "true");

  let mod: DrawModule | null = null;
  let data: ReturnType<DrawModule["readOutlookData"]> = null;
  let lastWidth = -1;
  let resizeObserver: ResizeObserver | null = null;

  function fail(): void {
    // No later redraw (a resize) may run once the plot area is gone.
    data = null;
    resizeObserver?.disconnect();
    stage!.hidden = true;
    root.removeAttribute("aria-busy");
    root.dataset.outlookState = "failed";
  }

  function draw(): void {
    if (!mod || !data) return;
    let svg: ReturnType<DrawModule["renderOutlook"]>;
    try {
      svg = mod.renderOutlook(plot!, data, selectedDays);
    } catch {
      fail();
      return;
    }
    skeleton!.hidden = true;
    plot!.querySelector("svg")?.remove();
    plot!.append(svg);
    lastWidth = plot!.clientWidth;
    root.removeAttribute("aria-busy");
    root.dataset.outlookState = "drawn";
    // Story 8.2: `chart_view` once this chart is drawn and in view (once per page load), with its pair.
    trackChartInView(root, root.dataset.pair || undefined);
  }

  async function load(): Promise<void> {
    try {
      mod = await loadDrawModule();
    } catch {
      fail();
      return;
    }
    data = mod.readOutlookData(root);
    if (!data) {
      fail();
      return;
    }
    draw();
  }

  if (typeof ResizeObserver === "function") {
    let frame = 0;
    resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (data && plot.clientWidth !== lastWidth) draw();
      });
    });
    resizeObserver.observe(plot);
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

/**
 * Wires the Horizon chips of `root`: a held chip's check is put back on the previous chip; any
 * other chip swaps the prepared summary and explanation and calls `onSelect` with its days.
 */
function setUpChips(root: HTMLElement, onSelect: (days: number) => void): void {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[data-outlook-horizon]")];
  if (radios.length === 0) return;
  const summary = root.querySelector<HTMLElement>("[data-outlook-summary]");
  const explanationId = root.dataset.explanation;
  const explanation = explanationId ? root.ownerDocument.getElementById(explanationId) : null;
  let current = radios.find((r) => r.checked && !r.hasAttribute("data-held")) ?? null;

  for (const radio of radios) {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      if (radio.hasAttribute("data-held")) {
        // Put the check back; focus stays on the held chip (it is still reachable and described).
        if (current) current.checked = true;
        else radio.checked = false;
        return;
      }
      current = radio;
      const days = Number(radio.dataset.outlookHorizon);
      const text = radio.dataset.summary;
      if (summary && text !== undefined) summary.textContent = text;
      if (explanation) {
        for (const el of explanation.querySelectorAll<HTMLElement>("[data-outlook-explanation-days]")) {
          el.hidden = el.dataset.outlookExplanationDays !== String(days);
        }
      }
      root.dataset.selectedDays = String(days);
      onSelect(days);
    });
  }
}
