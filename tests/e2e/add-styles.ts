import type { Page } from "@playwright/test";

/** Adds test-only CSS. Every page's CSP blocks inline `<style>` tags (addStyleTag); a constructed sheet is allowed. */
export async function addStyles(page: Page, css: string): Promise<void> {
  await page.evaluate((text) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    document.adoptedStyleSheets.push(sheet);
  }, css);
}
