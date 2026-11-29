import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const ELECTRON_VERSION = "33.4.11";
const ELECTRON_ABI = "130"; // Electron 33.x uses NODE_MODULE_VERSION 130
const APP_NAME = "OmniFly_Pro";
const OUT_DIR = path.join(ROOT, "dist-desktop");
const TARGET_DIR = path.join(OUT_DIR, `${APP_NAME}-win32-x64`);
const TOOLS_DIR = path.join(os.tmpdir(), "omnifly-electron-tools");

function installToIsolatedToolsDir(pkgSpec) {
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  const pkgJsonPath = path.join(TOOLS_DIR, "package.json");
  if (!fs.existsSync(pkgJsonPath)) {
    fs.writeFileSync(
      pkgJsonPath,
      JSON.stringify({ name: "omnifly-electron-tools", private: true }, null, 2),
      "utf8"
    );
  }
  execSync(
    `npm install --prefix "${TOOLS_DIR}" --no-save --no-package-lock --legacy-peer-deps --ignore-scripts --no-audit --no-fund ${pkgSpec}`,
    { cwd: TOOLS_DIR, stdio: "inherit" }
  );
}

async function loadPackager() {
  // 1. Try local node_modules first
  try {
    const mod = await import("@electron/packager");
    return mod.packager || mod.default;
  } catch {}

  // 2. Try isolated tools cache directory (avoids mutating ROOT/node_modules if partial/corrupt lock state exists)
  const isolatedPkgEntry = path.join(TOOLS_DIR, "node_modules", "@electron", "packager", "dist", "packager.js");
  if (!fs.existsSync(isolatedPkgEntry)) {
    console.log("[Electron Packager] Installing @electron/packager into isolated build cache...");
    installToIsolatedToolsDir("@electron/packager@^18.4.4");
  }

  try {
    const req = createRequire(path.join(TOOLS_DIR, "package.json"));
    const mod = req("@electron/packager");
    return mod.packager || mod.default;
  } catch {
    const mod = await import(pathToFileURL(isolatedPkgEntry).href);
    return mod.packager || mod.default;
  }
}

function extractSingleFileFromTarGz(gzBuffer, targetSuffix) {
  const tar = zlib.gunzipSync(gzBuffer);
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;

    const nameRaw = header.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
    const prefixRaw = header.subarray(345, 500).toString("utf8").replace(/\0.*$/, "");
    const fullName = (prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw).replace(/\\/g, "/");
    const sizeOctal = header.subarray(124, 136).toString("utf8").replace(/\0.*$/, "").trim();
    const size = parseInt(sizeOctal || "0", 8) || 0;
    const typeFlag = String.fromCharCode(header[156] || 48);

    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    const paddedBlocks = Math.ceil(size / 512) * 512;

    if ((typeFlag === "0" || typeFlag === "\0") && fullName.endsWith(targetSuffix)) {
      return tar.subarray(dataStart, dataEnd);
    }

    offset = dataStart + paddedBlocks;
  }
  return null;
}

function ensureBetterSqlite3JsPackage(appPkgRoot) {
  const pkgJsonDest = path.join(appPkgRoot, "node_modules", "better-sqlite3", "package.json");
  if (fs.existsSync(pkgJsonDest)) {
    return;
  }

  let sourceNodeModules = path.join(ROOT, "node_modules");
  if (!fs.existsSync(path.join(sourceNodeModules, "better-sqlite3", "package.json"))) {
    const toolsBsPkg = path.join(TOOLS_DIR, "node_modules", "better-sqlite3", "package.json");
    if (!fs.existsSync(toolsBsPkg)) {
      console.log("[Electron SQLite] Fetching better-sqlite3 JS wrapper into isolated build cache...");
      installToIsolatedToolsDir("better-sqlite3@^11.10.0");
    }
    sourceNodeModules = path.join(TOOLS_DIR, "node_modules");
  }

  for (const dep of ["better-sqlite3", "bindings", "file-uri-to-path"]) {
    const src = path.join(sourceNodeModules, dep);
    const dest = path.join(appPkgRoot, "node_modules", dep);
    if (fs.existsSync(src) && !fs.existsSync(dest)) {
      fs.cpSync(src, dest, { recursive: true, force: true });
    }
  }
}

async function ensureWindowsBetterSqlite3(appPkgRoot) {
  ensureBetterSqlite3JsPackage(appPkgRoot);

  const targetNodePath = path.join(
    appPkgRoot,
    "node_modules",
    "better-sqlite3",
    "build",
    "Release",
    "better_sqlite3.node"
  );
  fs.mkdirSync(path.dirname(targetNodePath), { recursive: true });

  const localPrebuild = path.join(ROOT, "artifacts", "desktop-binaries", `better_sqlite3-win32-x64-v${ELECTRON_ABI}.node`);
  if (fs.existsSync(localPrebuild)) {
    const localBuf = fs.readFileSync(localPrebuild);
    if (localBuf.length > 10000 && localBuf.subarray(0, 2).toString("ascii") === "MZ") {
      fs.writeFileSync(targetNodePath, localBuf);
      console.log(`[Electron SQLite] Embedded local prebuilt win32-x64 better_sqlite3.node (${(localBuf.length / 1024).toFixed(0)} KB)`);
      return;
    }
  }

  const pkgPath = path.join(appPkgRoot, "node_modules", "better-sqlite3", "package.json");
  const version = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, "utf8")).version : "11.10.0";
  const prebuildUrl = `https://github.com/WiseLibs/better-sqlite3/releases/download/v${version}/better-sqlite3-v${version}-electron-v${ELECTRON_ABI}-win32-x64.tar.gz`;
  console.log(`[Electron SQLite] Fetching win32-x64 Electron v${ELECTRON_VERSION} (ABI ${ELECTRON_ABI}) prebuild for better-sqlite3 v${version}...`);

  try {
    const res = await fetch(prebuildUrl, { redirect: "follow" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const gzBuffer = Buffer.from(await res.arrayBuffer());
    const nodeBinary = extractSingleFileFromTarGz(gzBuffer, "build/Release/better_sqlite3.node");
    if (!nodeBinary || nodeBinary.length < 10000 || nodeBinary.subarray(0, 2).toString("ascii") !== "MZ") {
      throw new Error("Extracted better_sqlite3.node is missing or not a valid Windows PE binary.");
    }
    fs.writeFileSync(targetNodePath, nodeBinary);
    console.log(`[Electron SQLite] Embedded downloaded win32-x64 better_sqlite3.node (${(nodeBinary.length / 1024).toFixed(0)} KB)`);
    return;
  } catch (err) {
    console.warn(`[Electron SQLite] Prebuild download notice: ${err.message}`);
    if (process.platform === "win32") {
      console.log(`[Electron SQLite] Compiling locally on Windows using @electron/rebuild -v ${ELECTRON_VERSION}...`);
      execSync(`npx --yes @electron/rebuild@^4.2.0 -v ${ELECTRON_VERSION} -f -w better-sqlite3`, {
        cwd: ROOT,
        stdio: "inherit",
      });
      const localBuilt = path.join(ROOT, "node_modules", "better-sqlite3", "build", "Release", "better_sqlite3.node");
      if (fs.existsSync(localBuilt)) {
        fs.copyFileSync(localBuilt, targetNodePath);
        return;
      }
    }
    throw new Error(`Could not obtain Windows better_sqlite3.node for Electron ${ELECTRON_VERSION}: ${err.message}`);
  }
}

async function ensureCleanSeedDatabase(appPkgRoot) {
  const srcDb = path.join(ROOT, "artifacts", "api-server", "data", "pos.db");
  const destDataDir = path.join(appPkgRoot, "artifacts", "api-server", "data");
  const destDb = path.join(destDataDir, "pos.db");

  fs.mkdirSync(destDataDir, { recursive: true });

  for (const entry of fs.readdirSync(destDataDir)) {
    if (
      entry.endsWith("-wal") ||
      entry.endsWith("-shm") ||
      entry.includes(".corrupt.") ||
      entry === "sync-backups" ||
      entry === ".omni-install.json" ||
      entry === ".pg-sync-state.json"
    ) {
      fs.rmSync(path.join(destDataDir, entry), { recursive: true, force: true });
    }
  }

  if (!fs.existsSync(srcDb)) {
    return;
  }

  try {
    const req = createRequire(import.meta.url);
    const { DatabaseSync } = req("node:sqlite");
    const db = new DatabaseSync(srcDb);
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
      if (fs.existsSync(destDb)) fs.unlinkSync(destDb);
      const escapedDest = destDb.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escapedDest}';`);
      console.log(`[Electron SQLite] Created clean standalone seed database at ${destDb}`);
      return;
    } finally {
      db.close();
    }
  } catch (nodeSqliteErr) {
    console.warn(`[Electron SQLite] node:sqlite checkpoint skipped (${nodeSqliteErr.message}); copying pos.db directly.`);
    fs.copyFileSync(srcDb, destDb);
    console.log(`[Electron SQLite] Copied seed database to ${destDb}`);
  }
}

async function main() {
  const packager = await loadPackager();
  const iconPath = path.join(ROOT, "public", "omnisystem-logo.ico");

  if (!fs.existsSync(path.join(ROOT, "dist", "server.cjs")) || !fs.existsSync(path.join(ROOT, "dist", "index.html"))) {
    throw new Error("Build artifacts missing in dist/. Run `npm run build` first.");
  }

  const ignorePatterns = [
    "^/\\.git($|/)",
    "^/\\.aistudio($|/)",
    "^/dist-desktop($|/)",
    "^/scripts($|/)",
    "^/artifacts/pos-system($|/)",
    "^/artifacts/api-server/src($|/)",
    "^/artifacts/mockup-sandbox($|/)",
    "^/WhatsApp-Source-And-Run($|/)",
    "^/app($|/)",
    "^/public/assets/aistudio/.*\\.(json|mjs)$",
    "^/dist/assets/aistudio/.*\\.(json|mjs)$",
    "^/\\.npmignore$",
    "^/\\.gitignore$",
    "^/.*\\.mjs$",
    "^/.*\\.bat$",
    "^/.*\\.md$",
    "^/artifacts/api-server/data/.*(-wal|-shm|\\.corrupt\\.|sync-backups|\\.omni-install\\.json|\\.pg-sync-state\\.json)",
  ];

  console.log(`[Electron Packager] Packaging OmniFly Pro (Electron ${ELECTRON_VERSION}) for Windows x64...`);

  const packagerOptions = {
    dir: ROOT,
    name: APP_NAME,
    platform: "win32",
    arch: "x64",
    out: OUT_DIR,
    overwrite: true,
    electronVersion: ELECTRON_VERSION,
    prune: false,
    ignore: ignorePatterns,
  };

  if (fs.existsSync(iconPath)) {
    packagerOptions.icon = iconPath;
  }

  const appPaths = await packager(packagerOptions);

  if (!appPaths || appPaths.length === 0) {
    throw new Error("Packager returned no output paths.");
  }

  const appPkgRoot = path.join(TARGET_DIR, "resources", "app");
  if (!fs.existsSync(appPkgRoot)) {
    throw new Error(`Packaged app directory not found at ${appPkgRoot}`);
  }

  await ensureWindowsBetterSqlite3(appPkgRoot);
  await ensureCleanSeedDatabase(appPkgRoot);

  const requiredRuntimePkgs = ["express", "cors", "multer", "pdf-lib", "pg", "pino", "pino-http", "qrcode"];
  const missingPkgs = requiredRuntimePkgs.filter(
    (pkg) => !fs.existsSync(path.join(appPkgRoot, "node_modules", pkg, "package.json"))
  );
  if (missingPkgs.length > 0) {
    throw new Error(
      `حزم التشغيل التالية مفقودة داخل node_modules: ${missingPkgs.join(", ")}. يرجى تشغيل "node scripts/safe-npm-install.mjs" أولاً ثم إعادة التغليف.`
    );
  }

  console.log(`\n=======================================================`);
  console.log(`✅ تم بناء وتجهيز تطبيق سطح المكتب بنجاح تام!`);
  console.log(`📁 المسار: ${TARGET_DIR}`);
  console.log(`🚀 ملف التشغيل: ${path.join(TARGET_DIR, `${APP_NAME}.exe`)}`);
  console.log(`=======================================================\n`);
}

main().catch((err) => {
  console.error("❌ Electron packaging failed:", err);
  process.exit(1);
});
