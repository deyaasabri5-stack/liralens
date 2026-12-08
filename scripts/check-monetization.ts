#!/usr/bin/env node
// The monetization gate (Story 8.3, PRD §7.2), run by `npm run lint` and `npm run build` before
// `astro build`. It judges site.config.ts as written (CONFIGURED_ADS, CONFIGURED_DONATIONS,
// CONFIGURED_DONATION_URL: before any test-only fixture switch) and fails when:
//   - `ads` or `donations` is true while the docs/launch/checklist.md item
//     "Monetization gate passed (PRD §7.2)" is not ticked (`- [x]`): the error names the flag and the item;
//   - `donations` is true while `donationUrl` is empty or not an `https:` URL;
//   - `ads` is true while `consentTool.adapter` is "none" (fails closed: ads could never load) or "fake"
//     (test-only), or `adNetwork.scriptUrl` is not an `https:` URL, or its origin is not listed in
//     `adNetwork.origins`, or any `consentTool.origins` / `adNetwork.origins` entry is not a bare
//     `https://host[:port]` origin (Story 8.4, D6). Each error names the key.
// The donation URL check also runs on the effective value (siteConfig, which the e2e fixture build's
// PUBLIC_LL_FIXTURE_DONATIONS switch can turn on), so the fixture build cannot ship a bad link either.
//
// MONETIZATION_CHECKLIST overrides the checklist path (tests use it); the default is resolved from
// this script's location, so the working directory does not matter.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isBareHttpsOrigin } from "../src/lib/headers.ts";
import {
  CONFIGURED_ADS,
  CONFIGURED_AD_NETWORK,
  CONFIGURED_CONSENT_TOOL,
  CONFIGURED_DONATION_URL,
  CONFIGURED_DONATIONS,
  siteConfig,
  type AdNetworkConfig,
  type ConsentToolConfig,
} from "../site.config.ts";

/** The launch checklist, resolved from this file. */
export const DEFAULT_CHECKLIST = fileURLToPath(new URL("../docs/launch/checklist.md", import.meta.url));

/** The checklist item that must be ticked before either monetization flag may be true. */
export const MONETIZATION_GATE_ITEM = "Monetization gate passed (PRD §7.2)";

export interface MonetizationConfig {
  readonly ads: boolean;
  readonly donations: boolean;
  readonly donationUrl: string;
  /** Story 8.4: judged only while `ads` is on; a missing value counts as the fail-closed default. */
  readonly consentTool?: ConsentToolConfig;
  readonly adNetwork?: AdNetworkConfig;
}

const CHECKBOX = /^(\s*)[-*]\s+\[[ xX]\]\s/;
const TICKED = /^\s*[-*]\s+\[[xX]\]\s/;
const indentOf = (line: string): number => (/^\s*/.exec(line)?.[0] ?? "").length;

/**
 * Whether `checklistText` holds the gate item as a ticked checkbox (`- [x]`). Every checkbox line
 * naming the item must be ticked, there must be at least one, and every checkbox nested under it
 * (an indented `- [ ]` / `- [x]` line before the next line at the item's own indentation or less)
 * must be ticked too: the gate is passed only when all its sub-items are.
 */
export function gateItemTicked(checklistText: string): boolean {
  const lines = checklistText.split(/\r?\n/);
  let found = 0;
  for (const [i, line] of lines.entries()) {
    if (!CHECKBOX.test(line) || !line.includes(MONETIZATION_GATE_ITEM)) continue;
    found += 1;
    if (!TICKED.test(line)) return false;
    const indent = indentOf(line);
    for (const child of lines.slice(i + 1)) {
      if (child.trim() === "") continue;
      if (indentOf(child) <= indent) break;
      if (CHECKBOX.test(child) && !TICKED.test(child)) return false;
    }
  }
  return found > 0;
}

/** Hosts that can never be a real donation page: reserved TLDs (RFC 2606/6761) and localhost. */
const RESERVED_HOST = /(?:^|\.)(?:example|test|invalid|localhost)$|^(?:example\.(?:com|net|org))$/i;

/**
 * The donation URL problems of `config` (empty when donations are off or the URL is a clean,
 * non-empty `https:` URL). `label` prefixes each message, e.g. "effective (fixture) ". Unless
 * `allowReserved` (the fixture's fake `.example` address), a reserved or localhost host is rejected,
 * so a placeholder can never ship as the configured address.
 */
export function donationUrlErrors(config: MonetizationConfig, label = "", { allowReserved = false } = {}): string[] {
  if (!config.donations) return [];
  const raw = config.donationUrl;
  const url = raw.trim();
  if (url === "") {
    return [`${label}donations is on but donationUrl is empty: set site.config.ts donationUrl to the donation provider's https: address`];
  }
  if (url !== raw) return [`${label}donations is on but donationUrl ${JSON.stringify(raw)} has surrounding whitespace`];
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [`${label}donations is on but donationUrl ${JSON.stringify(raw)} is not a URL: it must be a non-empty https: address`];
  }
  if (parsed.protocol !== "https:") {
    return [`${label}donations is on but donationUrl ${JSON.stringify(raw)} is not an https: address`];
  }
  if (!allowReserved && RESERVED_HOST.test(parsed.hostname)) {
    return [`${label}donations is on but donationUrl ${JSON.stringify(raw)} is a placeholder host (${parsed.hostname}): set the donation provider's real address`];
  }
  return [];
}

/**
 * The consent gate problems of `config` (Story 8.4, D6); empty when ads are off. With ads on, the
 * consent tool must be a real adapter (not "none", which never grants, nor the test-only "fake"), and
 * `adNetwork.scriptUrl` must be an `https:` URL whose origin is listed in `adNetwork.origins` (so the
 * generated CSP allows it).
 */
export function consentConfigErrors(config: MonetizationConfig): string[] {
  if (!config.ads) return [];
  const errors: string[] = [];
  const adapter = config.consentTool?.adapter ?? "none";
  if (adapter === "none" || adapter === "fake") {
    errors.push(
      `ads is on but consentTool.adapter is ${JSON.stringify(adapter)}: set site.config.ts consentTool to a certified consent tool's registry adapter (src/lib/consent/registry.ts)`,
    );
  }
  for (const key of ["consentTool", "adNetwork"] as const) {
    for (const origin of config[key]?.origins ?? []) {
      if (!isBareHttpsOrigin(origin)) {
        errors.push(`ads is on but ${key}.origins holds ${JSON.stringify(origin)}, which is not a bare https://host[:port] origin (it goes into the CSP)`);
      }
    }
  }
  const scriptUrl = config.adNetwork?.scriptUrl ?? "";
  const origins = config.adNetwork?.origins ?? [];
  let parsed: URL | undefined;
  try {
    parsed = new URL(scriptUrl);
  } catch {
    parsed = undefined;
  }
  if (parsed === undefined || parsed.protocol !== "https:") {
    errors.push(`ads is on but adNetwork.scriptUrl ${JSON.stringify(scriptUrl)} is not an https: URL: set site.config.ts adNetwork.scriptUrl`);
  } else if (!origins.includes(parsed.origin)) {
    errors.push(
      `ads is on but the origin of adNetwork.scriptUrl (${parsed.origin}) is not in adNetwork.origins ${JSON.stringify(origins)}: add it so the CSP allows it`,
    );
  }
  return errors;
}

/**
 * Every monetization gate problem for `config` (the CONFIGURED values) and the launch checklist's
 * text (`undefined` when the file is missing); empty when all is well.
 */
export function monetizationErrors(config: MonetizationConfig, checklistText: string | undefined): string[] {
  const errors: string[] = [];
  const ticked = checklistText !== undefined && gateItemTicked(checklistText);
  for (const flag of ["ads", "donations"] as const) {
    if (config[flag] && !ticked) {
      errors.push(
        `site.config.ts ${flag} is true, but the docs/launch/checklist.md item "${MONETIZATION_GATE_ITEM}" is not ticked (- [x]): ${flag} must stay false until the monetization gate is passed`,
      );
    }
  }
  errors.push(...donationUrlErrors(config));
  errors.push(...consentConfigErrors(config));
  return errors;
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const checklist = process.env.MONETIZATION_CHECKLIST || DEFAULT_CHECKLIST;
  const text = existsSync(checklist) ? readFileSync(checklist, "utf8") : undefined;
  const configured: MonetizationConfig = {
    ads: CONFIGURED_ADS,
    donations: CONFIGURED_DONATIONS,
    donationUrl: CONFIGURED_DONATION_URL,
    consentTool: CONFIGURED_CONSENT_TOOL,
    adNetwork: CONFIGURED_AD_NETWORK,
  };
  const errors = monetizationErrors(configured, text);
  const effective: MonetizationConfig = { ads: siteConfig.ads, donations: siteConfig.donations, donationUrl: siteConfig.donationUrl };
  if (effective.donations !== configured.donations || effective.donationUrl !== configured.donationUrl) {
    errors.push(...donationUrlErrors(effective, "effective (fixture) ", { allowReserved: true }));
  }
  if (errors.length > 0) {
    console.error(`check-monetization: ${errors.length} problem(s)`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  const onOff = (v: boolean) => (v ? "on" : "off");
  console.log(
    `check-monetization: ok (configured: ads ${onOff(configured.ads)}, donations ${onOff(configured.donations)}; ` +
      `effective with test-only fixture switches: ads ${onOff(effective.ads)}, donations ${onOff(effective.donations)})`,
  );
}
