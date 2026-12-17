#!/usr/bin/env node
/**
 * PrismFox Chromium Engine — Automated Commercial Compliance Verifier
 *
 * Verifies GN build arguments, policies.json, and (when --dir is provided)
 * the packaged Chromium artifact directory against Zero-GPL / Zero-Patent /
 * Zero-DRM / Zero-Google-Trademark rules.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");

function arg(name, fallback = "") {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const checks = [];
function check(name, pass, detail) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "[PASS]" : "[FAIL]"} ${name}: ${detail}`);
}

// 1. Verify GN common compliance profile
const commonGn = readFileSync(join(REPO_ROOT, "gn", "prismfox-common.gn"), "utf8");
const mustHave = [
  "is_chrome_branded = false",
  "proprietary_codecs = false",
  'ffmpeg_branding = "Chromium"',
  "enable_widevine = false",
  "bundle_widevine_cdm = false",
  "use_official_google_api_keys = false",
  "enable_reporting = false",
  "safe_browsing_use_unrar = false",
];
const missingGn = mustHave.filter((line) => !commonGn.includes(line));
check(
  "GN Commercial Flags",
  missingGn.length === 0,
  missingGn.length === 0 ? `${mustHave.length}/${mustHave.length} flags strictly enforced` : `missing: ${missingGn.join(", ")}`,
);

// 2. Verify policies.json disables telemetry, sign-in, sync, and Safe Browsing pings
const policies = JSON.parse(readFileSync(join(REPO_ROOT, "config", "policies.json"), "utf8"));
const policyOk =
  policies.MetricsReportingEnabled === false &&
  policies.CloudReportingEnabled === false &&
  policies.SyncDisabled === true &&
  policies.BrowserSignin === 0 &&
  policies.SafeBrowsingEnabled === false;
check(
  "Enterprise policies.json",
  policyOk,
  policyOk ? "telemetry, cloud reporting, sync, sign-in & safe browsing disabled" : "incomplete policy locks",
);

// 3. Optional staged/unpacked artifact directory audit
const targetDir = arg("dir", "");
if (targetDir) {
  const root = resolve(targetDir);
  if (!existsSync(root)) {
    check("Artifact Directory", false, `directory not found: ${root}`);
  } else {
    const allFiles = [];
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else allFiles.push(p);
      }
    };
    walk(root);

    const forbidden = allFiles.filter((f) => /widevine|google-chrome|google_chrome|sing-box|cloakbrowser/i.test(f));
    check(
      "Zero DRM / Trademark / GPL Binaries",
      forbidden.length === 0,
      forbidden.length === 0 ? `scanned ${allFiles.length} files cleanly` : `forbidden files: ${forbidden.join(", ")}`,
    );

    const hasNotice = existsSync(join(root, "NOTICE.txt"));
    const hasPolicy = existsSync(join(root, "distribution", "policies.json"));
    const hasEngine =
      existsSync(join(root, "prismfox-chromium.exe")) ||
      existsSync(join(root, "prismfox-chromium")) ||
      existsSync(join(root, "PrismFoxChromium.app"));

    check("Attribution NOTICE.txt", hasNotice, hasNotice ? "present" : "missing NOTICE.txt");
    check("Distribution policies.json", hasPolicy, hasPolicy ? "present" : "missing distribution/policies.json");
    check("De-branded Chromium Executable", hasEngine, hasEngine ? "present" : "missing prismfox-chromium executable");
  }
}

const failed = checks.filter((c) => !c.pass);
console.log(`\nSummary: ${checks.length - failed.length}/${checks.length} checks passed.`);
if (failed.length > 0) process.exit(1);
