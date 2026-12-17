#!/usr/bin/env node
/**
 * PrismFox Chromium Engine — Compliant Artifact Packager
 *
 * Packages a compiled Chromium `out/Release` build into a clean, de-branded,
 * BSD-3-Clause compliant archive with SHA-256 checksums, enterprise policies.json,
 * CREDITS.html, and NOTICE.txt.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");

function arg(name, fallback = "") {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const srcDir = resolve(arg("src", "."));
const outDir = resolve(arg("out", join(srcDir, "out", "Release")));
const distDir = resolve(arg("dist", join(REPO_ROOT, "dist")));
const platform = arg("platform", process.platform === "win32" ? "win" : process.platform === "darwin" ? "macos" : "linux");
const arch = arg("arch", process.arch === "arm64" ? "arm64" : "x64");
const chromiumVersion = arg("version", "160.0.8195.45");
const releaseVersion = arg("release-version", "3.0.0");

function sha256File(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

mkdirSync(distDir, { recursive: true });
const stageDir = join(distDir, `stage-${platform}-${arch}`);
rmSync(stageDir, { recursive: true, force: true });
mkdirSync(stageDir, { recursive: true });

// 1. Copy runtime files (excluding debug symbols, Widevine, unit tests, and build-time code generators)
const FORBIDDEN_PATTERNS = [
  /widevine/i,
  /\.pdb$/i,
  /\.dSYM$/i,
  /\.lib$/i,
  /\.exp$/i,
  /\.ilk$/i,
  /^obj$/i,
  /^gen$/i,
  /^thinlto-cache$/i,
  /_unittests/i,
  /_browsertests/i,
  /chromedriver/i,
  /^VkLayer_khronos_validation\.dll$/i,
  /^VkICD_mock_icd\.dll$/i,
  /^msdia140\.dll$/i,
  /^symsrv\.dll$/i,
];

// On Windows, out/Release also contains build-time host tools (protoc.exe, mksnapshot.exe, torque.exe, etc.).
// Only ship actual Chromium browser runtime executables.
const ALLOWED_WIN_EXES = new Set([
  "chrome.exe",
  "chrome_proxy.exe",
  "notification_helper.exe",
]);
const ALLOWED_WIN_BIN_FILES = new Set([
  "v8_context_snapshot.bin",
  "snapshot_blob.bin",
  "natives_blob.bin",
]);
const ALLOWED_WIN_JSON_FILES = new Set([
  "vk_swiftshader_icd.json",
  "initial_preferences",
]);

let copiedCount = 0;
for (const entry of readdirSync(outDir, { withFileTypes: true })) {
  if (FORBIDDEN_PATTERNS.some((re) => re.test(entry.name))) continue;
  const from = join(outDir, entry.name);
  const to = join(stageDir, entry.name);
  if (entry.isDirectory()) {
    // Only keep runtime resource folders (locales, resources, Frameworks, .app)
    if (!/^(locales|resources|MEIPreload|swiftshader|vk_swiftshader|.*\.app)$/i.test(entry.name)) continue;
    cpSync(from, to, { recursive: true });
    copiedCount++;
  } else if (entry.isFile()) {
    const lower = entry.name.toLowerCase();
    if (platform === "win") {
      const keep =
        ALLOWED_WIN_EXES.has(lower) ||
        /\.(dll|pak|dat|manifest|ico|png|svg)$/i.test(lower) ||
        ALLOWED_WIN_BIN_FILES.has(lower) ||
        ALLOWED_WIN_JSON_FILES.has(lower);
      if (!keep) continue;
    } else {
      if (!/\.(so|dylib|pak|dat|bin|json|manifest|ico|png|svg|html|txt)$/i.test(entry.name) && entry.name !== "chrome") {
        continue;
      }
    }
    cpSync(from, to);
    copiedCount++;
  }
}

// 2. Rename primary executable to PrismFox Chromium branding
let mainExeRel = "";
if (platform === "win") {
  const orig = join(stageDir, "chrome.exe");
  const target = join(stageDir, "prismfox-chromium.exe");
  if (existsSync(orig)) {
    cpSync(orig, target);
    rmSync(orig, { force: true });
  }
  mainExeRel = "prismfox-chromium.exe";
} else if (platform === "linux") {
  const orig = join(stageDir, "chrome");
  const target = join(stageDir, "prismfox-chromium");
  if (existsSync(orig)) {
    cpSync(orig, target);
    rmSync(orig, { force: true });
  }
  mainExeRel = "prismfox-chromium";
} else if (platform === "macos") {
  const origApp = join(stageDir, "Chromium.app");
  const targetApp = join(stageDir, "PrismFoxChromium.app");
  if (existsSync(origApp)) {
    cpSync(origApp, targetApp, { recursive: true });
    rmSync(origApp, { recursive: true, force: true });
  }
  mainExeRel = "PrismFoxChromium.app/Contents/MacOS/Chromium";
}

// 3. Stage enterprise policies.json (telemetry & Google services disabled)
const policyDestDir = join(stageDir, "distribution");
mkdirSync(policyDestDir, { recursive: true });
cpSync(join(REPO_ROOT, "config", "policies.json"), join(policyDestDir, "policies.json"));

// 4. Copy Chromium upstream LICENSE and generate CREDITS.html via Chromium's official script
const upstreamLicense = join(srcDir, "LICENSE");
if (existsSync(upstreamLicense)) {
  cpSync(upstreamLicense, join(stageDir, "LICENSE-CHROMIUM-BSD-3-CLAUSE.txt"));
}
const creditsPy = join(srcDir, "tools", "licenses", "licenses.py");
if (existsSync(creditsPy)) {
  const bundledPy = join(srcDir, "third_party", "cpython3", "host", "bin", process.platform === "win32" ? "python3.exe" : "python3");
  const pyCmd = existsSync(bundledPy) ? bundledPy : "python3";
  const creditsOut = join(stageDir, "CREDITS.html");
  const targetOs = platform === "win" ? "win" : platform === "macos" ? "mac" : "linux";
  try {
    execFileSync(pyCmd, [creditsPy, "credits", "--target-os", targetOs, creditsOut], { cwd: srcDir, maxBuffer: 64 * 1024 * 1024 });
    console.log(`[package] Generated CREDITS.html (${statSync(creditsOut).size} bytes) using ${pyCmd}.`);
  } catch (err) {
    console.warn(`[package] Could not generate CREDITS.html via ${pyCmd}: ${err instanceof Error ? err.message : err}`);
  }
}

// 5. Write commercial attribution NOTICE.txt
const notice = [
  `PrismFox Chromium Engine v${releaseVersion} (Upstream Chromium ${chromiumVersion})`,
  `Copyright (c) 2026 YourCompany`,
  ``,
  `Open-Source License & Attribution Notice:`,
  `- This browser engine is compiled from open-source Chromium under the BSD-3-Clause license.`,
  `- Upstream Chromium license: see LICENSE-CHROMIUM-BSD-3-CLAUSE.txt`,
  `- Third-party component credits: see CREDITS.html`,
  `- Build pipeline & GN configuration source: https://github.com/cmccmaker/prismfox-chromium-build`,
  ``,
  `Commercial Compliance Attestation:`,
  `- is_chrome_branded = false (Zero Google Chrome trademarks or binaries)`,
  `- proprietary_codecs = false, ffmpeg_branding = "Chromium" (Zero H.264/HEVC/AAC patent codecs)`,
  `- enable_widevine = false, bundle_widevine_cdm = false (Zero Widevine DRM)`,
  `- Telemetry, Safe Browsing pings, and Google account sync disabled via distribution/policies.json`,
  ``,
].join("\n");
writeFileSync(join(stageDir, "NOTICE.txt"), notice, "utf8");

// 6. Write build manifest metadata
const mainExeFull = join(stageDir, mainExeRel);
const exeSha256 = existsSync(mainExeFull) && statSync(mainExeFull).isFile() ? sha256File(mainExeFull) : "";

const archiveName = `prismfox-chromium-${releaseVersion}-cr${chromiumVersion}-${platform}-${arch}.zip`;
const archivePath = join(distDir, archiveName);
rmSync(archivePath, { force: true });

if (process.platform === "win32") {
  const bundled7z = join(srcDir, "third_party", "lzma_sdk", "bin", "host_platform", "7z.exe");
  if (existsSync(bundled7z)) {
    execFileSync(bundled7z, ["a", "-tzip", "-mx=5", "-mmt=on", archivePath, "*"], { cwd: stageDir, stdio: "inherit" });
  } else {
    execFileSync("tar.exe", ["-a", "-cf", archivePath, "."], { cwd: stageDir, stdio: "inherit" });
  }
} else {
  execFileSync("zip", ["-rq", archivePath, "."], { cwd: stageDir });
}

const archiveSha256 = sha256File(archivePath);
const checksumDoc = {
  engine: "prismfox-chromium",
  license: "BSD-3-Clause",
  releaseVersion,
  chromiumVersion,
  platform,
  arch,
  archiveName,
  archiveSha256,
  archiveBytes: statSync(archivePath).size,
  executableRelPath: mainExeRel,
  executableSha256: exeSha256,
  compliance: {
    is_chrome_branded: false,
    proprietary_codecs: false,
    ffmpeg_branding: "Chromium",
    enable_widevine: false,
    bundle_widevine_cdm: false,
  },
  builtAt: new Date().toISOString(),
};
const checksumPath = join(distDir, `checksums-${platform}-${arch}.json`);
writeFileSync(checksumPath, JSON.stringify(checksumDoc, null, 2) + "\n", "utf8");
console.log(`[package] Packaged ${copiedCount} entries -> ${archivePath}`);
console.log(`[package] Archive SHA-256:    ${archiveSha256}`);
console.log(`[package] Executable SHA-256: ${exeSha256}`);
console.log(`[package] Checksums JSON:     ${checksumPath}`);
