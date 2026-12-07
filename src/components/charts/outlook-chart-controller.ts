/**
 * The Outlook chart's browser controller (Story 5.5, AD-9, AD-17). Part of the page's initial JS,
 * so it stays tiny and imports nothing at runtime: Plot lives in the lazy draw module
 * (outlook-chart-draw.ts), loaded with a dynamic `import()` only when the chart nears the viewport
 * (IntersectionObserver, about one viewport ahead; at once without IntersectionObserver).
 *
 * The data is the page's inline JSON (`script[data-outlook-data]`): never fetched, never
 * recomputed. The summary, caption and table are server-rendered, so they work without JS; this
 * file only draws the plot. The region is `aria-busy="true"` until the plot is drawn or has failed;
 * a failure (chunk or data) removes the plot area and keeps the text. Resizes redraw at the new
 * width. No fade, no transition.
 */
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
      svg = mod.renderOutlook(plot!, data);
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
