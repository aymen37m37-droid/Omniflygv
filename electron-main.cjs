// artifacts/pos-system/src/main/main.js
var { app, BrowserWindow, ipcMain, shell, dialog, utilityProcess } = require("electron");
var path = require("path");
var fs = require("fs");
var http = require("http");
var net = require("net");
var { spawn } = require("child_process");
var backendProcess = null;
var inProcessShutdownFn = null;
app.on("before-quit", () => {
  try {
    const { session } = require("electron");
    if (session && session.defaultSession) {
      session.defaultSession.clearStorageData({
        storages: ["cookies", "localstorage", "sessionstorage"]
      }).catch(() => {
      });
    }
  } catch (e) {
  }
  if (typeof inProcessShutdownFn === "function") {
    try {
      inProcessShutdownFn();
    } catch (e) {
    }
  }
  if (backendProcess) {
    try {
      if (typeof backendProcess.kill === "function") {
        backendProcess.kill();
      }
    } catch (e) {
    }
  }
});
process.on("uncaughtException", (err) => {
  try {
    console.error("Uncaught Exception:", err);
    dialog.showErrorBox("OmniFly Pro - Uncaught Exception", err.stack || err.message || String(err));
  } catch (e) {
    console.error("Failed to show error dialog:", e);
  }
  app.quit();
});
process.on("unhandledRejection", (reason) => {
  try {
    console.error("Unhandled Rejection:", reason);
    const msg = reason instanceof Error ? reason.stack || reason.message : String(reason);
    dialog.showErrorBox("OmniFly Pro - Unhandled Rejection", msg);
  } catch (e) {
    console.error("Failed to show rejection dialog:", e);
  }
  app.quit();
});
var mainWindow = null;
var mainPort = 3e3;
var gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (event, commandLine, workingDirectory) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  runApp();
}
function setupDatabase() {
  try {
    const userDataPath = app.getPath("userData");
    const dbDir = path.join(userDataPath, "data");
    const dbPath = path.join(dbDir, "pos.db");
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    if (!fs.existsSync(dbPath) || fs.existsSync(dbPath) && fs.statSync(dbPath).size === 0) {
      const appRoot = typeof app.getAppPath === "function" ? app.getAppPath() : __dirname;
      const unpackedAppRoot = appRoot.includes(".asar") ? appRoot.replace(/\.asar([\\/]?)/, ".asar.unpacked$1") : appRoot;
      const resPath = process.resourcesPath || "";
      const execDir = path.dirname(process.execPath || "");
      const seedCandidates = [
        path.join(unpackedAppRoot, "artifacts", "api-server", "data", "pos.db"),
        path.join(appRoot, "artifacts", "api-server", "data", "pos.db"),
        path.join(unpackedAppRoot, "data", "pos.db"),
        path.join(appRoot, "data", "pos.db"),
        path.join(resPath, "app.asar.unpacked", "artifacts", "api-server", "data", "pos.db"),
        path.join(resPath, "app", "artifacts", "api-server", "data", "pos.db"),
        path.join(resPath, "artifacts", "api-server", "data", "pos.db"),
        path.join(execDir, "resources", "app.asar.unpacked", "artifacts", "api-server", "data", "pos.db"),
        path.join(execDir, "resources", "app", "artifacts", "api-server", "data", "pos.db"),
        path.join(__dirname, "artifacts", "api-server", "data", "pos.db"),
        path.join(__dirname, "data", "pos.db"),
        path.join(process.cwd(), "artifacts", "api-server", "data", "pos.db"),
        path.join(process.cwd(), "data", "pos.db")
      ];
      const seedDbPath = seedCandidates.find((p) => {
        try {
          return fs.existsSync(p) && fs.statSync(p).size > 0;
        } catch (e) {
          return false;
        }
      });
      if (seedDbPath) {
        fs.copyFileSync(seedDbPath, dbPath);
        console.log("Database successfully seeded from:", seedDbPath);
      } else {
        console.warn("Seed database pos.db not found in candidate paths. Creating fresh database.");
      }
    }
    process.env.DB_PATH = dbPath;
    process.env.OMNISYSTEM_DB_PATH = dbPath;
    process.env.OMNIFLY_MODE = process.env.OMNIFLY_MODE || "local";
    if (process.env.OMNIFLY_MODE === "local") {
      process.env.OMNIFLY_DISABLE_PG = "1";
    }
    const uploadsDir = path.join(userDataPath, "uploads");
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    process.env.OMNIFLY_UPLOADS_DIR = process.env.OMNIFLY_UPLOADS_DIR || uploadsDir;
  } catch (err) {
    console.error("Error setting up database path:", err);
  }
}
function findFreePort(startPort) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(startPort, "127.0.0.1", () => {
      srv.close(() => {
        resolve(startPort);
      });
    });
    srv.on("error", () => {
      resolve(findFreePort(startPort + 1));
    });
  });
}
function startBackend(callback) {
  setupDatabase();
  const appRoot = typeof app.getAppPath === "function" ? app.getAppPath() : __dirname;
  const unpackedAppRoot = appRoot.includes(".asar") ? appRoot.replace(/\.asar([\\/]?)/, ".asar.unpacked$1") : appRoot;
  const resPath = process.resourcesPath || "";
  const execDir = path.dirname(process.execPath || "");
  const serverCandidates = [
    path.join(unpackedAppRoot, "dist", "server.cjs"),
    path.join(appRoot, "dist", "server.cjs"),
    path.join(__dirname, "dist", "server.cjs"),
    path.join(unpackedAppRoot, "server.cjs"),
    path.join(appRoot, "server.cjs"),
    path.join(__dirname, "server.cjs"),
    path.join(resPath, "app.asar.unpacked", "dist", "server.cjs"),
    path.join(resPath, "app", "dist", "server.cjs"),
    path.join(resPath, "dist", "server.cjs"),
    path.join(execDir, "resources", "app.asar.unpacked", "dist", "server.cjs"),
    path.join(execDir, "resources", "app", "dist", "server.cjs"),
    path.join(execDir, "dist", "server.cjs"),
    path.join(process.cwd(), "dist", "server.cjs"),
    path.join(process.cwd(), "server.cjs")
  ];
  const serverScript = serverCandidates.find((p) => {
    try {
      return fs.existsSync(p);
    } catch (e) {
      return false;
    }
  });
  if (!serverScript) {
    console.error("server.cjs not found in any candidate path:", serverCandidates);
    dialog.showErrorBox(
      "OmniFly Pro - Critical Error",
      `Could not find the server.cjs backend file in the application package.

Checked Paths:
${serverCandidates.slice(0, 6).join("\n")}`
    );
    app.quit();
    return;
  }
  console.log("Starting backend server from:", serverScript);
  findFreePort(3e3).then((freePort) => {
    process.env.NODE_ENV = "production";
    process.env.APP_ROOT = unpackedAppRoot && fs.existsSync(unpackedAppRoot) ? unpackedAppRoot : appRoot;
    process.env.HOST = "127.0.0.1";
    process.env.ELECTRON_WORKER_PORT = String(freePort);
    process.env.PORT = String(freePort);
    process.env.OMNIFLY_MODE = process.env.OMNIFLY_MODE || "local";
    if (process.env.OMNIFLY_MODE === "local") {
      process.env.OMNIFLY_DISABLE_PG = "1";
    }
    mainPort = freePort;
    spawnBackendProcess(serverScript, freePort, callback);
  }).catch((err) => {
    console.error("Failed to find a free port:", err);
    dialog.showErrorBox("OmniFly Pro - Critical Error", `\u0641\u0634\u0644 \u0627\u0644\u0639\u062B\u0648\u0631 \u0639\u0644\u0649 \u0645\u0646\u0641\u0630 \u0634\u0628\u0643\u0629 \u0645\u062A\u0627\u062D:
${err.message}`);
    app.quit();
  });
}
var serverReady = false;
var backendLogs = [];
function appendBackendLog(line) {
  const text = String(line || "").trim();
  if (!text) return;
  backendLogs.push(text);
  if (backendLogs.length > 40) {
    backendLogs.shift();
  }
  try {
    const logDir = path.join(app.getPath("userData"), "logs");
    if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, "backend.log"), `[${(/* @__PURE__ */ new Date()).toISOString()}] ${text}
`, "utf8");
  } catch {
  }
}
function startInProcessServer(serverScript, port, onReadyCallback, triggerCallback) {
  try {
    appendBackendLog("Falling back to in-process backend server...");
    process.env.OMNIFLY_IN_PROCESS_SERVER = "1";
    const serverModule = require(serverScript);
    if (serverModule && typeof serverModule.startServer === "function") {
      if (typeof serverModule.shutdownServerSafely === "function") {
        inProcessShutdownFn = serverModule.shutdownServerSafely;
      }
      serverModule.startServer(port).then(({ port: boundPort }) => {
        console.log("Local backend started in-process on port:", boundPort);
        appendBackendLog(`In-process server listening on port ${boundPort}`);
        mainPort = boundPort;
        if (triggerCallback && typeof onReadyCallback === "function") {
          onReadyCallback(boundPort);
        }
      }).catch((err) => {
        appendBackendLog(`In-process startServer error: ${err.message}`);
        console.error("In-process startServer error:", err.message);
        dialog.showErrorBox("OmniFly Pro - Critical Error", `\u062A\u0639\u0630\u0631 \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u062E\u0627\u062F\u0645 \u0627\u0644\u062F\u0627\u062E\u0644\u064A \u0644\u0644\u062A\u0637\u0628\u064A\u0642:
${err.message}`);
        app.quit();
      });
      return true;
    }
  } catch (loadErr) {
    appendBackendLog(`Direct require of server.cjs failed: ${loadErr.message}`);
    console.error("Direct require of server.cjs also failed:", loadErr.message);
    dialog.showErrorBox("OmniFly Pro - Critical Error", `\u062A\u0639\u0630\u0631 \u062A\u0634\u063A\u064A\u0644 \u0627\u0644\u062E\u0627\u062F\u0645 \u0627\u0644\u062F\u0627\u062E\u0644\u064A \u0644\u0644\u062A\u0637\u0628\u064A\u0642:
${loadErr.message}`);
    app.quit();
  }
  return false;
}
function spawnExecPathBackend(serverScript, port, callback, triggerCallback) {
  const appCwd = process.env.APP_ROOT && fs.existsSync(process.env.APP_ROOT) ? process.env.APP_ROOT : path.dirname(path.dirname(serverScript));
  const env = {
    ...process.env,
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    ELECTRON_WORKER_PORT: String(port),
    PORT: String(port),
    OMNIFLY_MODE: process.env.OMNIFLY_MODE || "local",
    OMNIFLY_DISABLE_PG: (process.env.OMNIFLY_MODE || "local") === "local" ? "1" : process.env.OMNIFLY_DISABLE_PG || "0",
    ELECTRON_RUN_AS_NODE: "1"
  };
  delete env.OMNIFLY_IN_PROCESS_SERVER;
  try {
    console.log("Starting backend via Electron process.execPath (ELECTRON_RUN_AS_NODE=1)...");
    let fallbackTriggered = false;
    backendProcess = spawn(process.execPath, [serverScript], {
      env,
      cwd: appCwd,
      stdio: "pipe",
      windowsHide: true
    });
    if (backendProcess.stdout) {
      backendProcess.stdout.on("data", (d) => {
        const msg = String(d);
        console.log(`[Backend Server]: ${msg}`);
        appendBackendLog(msg);
      });
    }
    if (backendProcess.stderr) {
      backendProcess.stderr.on("data", (d) => {
        const msg = String(d);
        console.error(`[Backend Server Error]: ${msg}`);
        appendBackendLog(`ERR: ${msg}`);
      });
    }
    backendProcess.on("error", (spawnErr) => {
      appendBackendLog(`spawn error: ${spawnErr.message}`);
      console.error("Failed to spawn backend process:", spawnErr);
      if (!serverReady && !fallbackTriggered) {
        fallbackTriggered = true;
        backendProcess = null;
        startInProcessServer(serverScript, port, callback, false);
      }
    });
    backendProcess.on("exit", (code) => {
      appendBackendLog(`process.execPath backend exited with code: ${code}`);
      console.warn("process.execPath backend exited with code:", code);
      if (!serverReady && !fallbackTriggered) {
        fallbackTriggered = true;
        backendProcess = null;
        startInProcessServer(serverScript, port, callback, false);
      }
    });
    mainPort = port;
    if (triggerCallback) callback(port);
    return true;
  } catch (err) {
    appendBackendLog(`spawnExecPathBackend exception: ${err.message}`);
    console.error("Background worker spawn failed:", err);
    return startInProcessServer(serverScript, port, callback, triggerCallback);
  }
}
function spawnBackendProcess(serverScript, port, callback) {
  const env = {
    ...process.env,
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    ELECTRON_WORKER_PORT: String(port),
    PORT: String(port),
    OMNIFLY_MODE: process.env.OMNIFLY_MODE || "local",
    OMNIFLY_DISABLE_PG: (process.env.OMNIFLY_MODE || "local") === "local" ? "1" : process.env.OMNIFLY_DISABLE_PG || "0",
    ELECTRON_RUN_AS_NODE: "1"
  };
  delete env.OMNIFLY_IN_PROCESS_SERVER;
  const appCwd = process.env.APP_ROOT && fs.existsSync(process.env.APP_ROOT) ? process.env.APP_ROOT : path.dirname(path.dirname(serverScript));
  if (utilityProcess && typeof utilityProcess.fork === "function") {
    try {
      console.log("Starting backend via Electron utilityProcess...");
      let fallbackTriggered = false;
      backendProcess = utilityProcess.fork(serverScript, [], { env, cwd: appCwd, stdio: "pipe" });
      if (backendProcess.stdout) {
        backendProcess.stdout.on("data", (d) => {
          const msg = String(d);
          console.log(`[Backend Server]: ${msg}`);
          appendBackendLog(msg);
        });
      }
      if (backendProcess.stderr) {
        backendProcess.stderr.on("data", (d) => {
          const msg = String(d);
          console.error(`[Backend Server Error]: ${msg}`);
          appendBackendLog(`ERR: ${msg}`);
        });
      }
      backendProcess.on("error", (err) => {
        appendBackendLog(`utilityProcess error: ${err?.message || err}`);
        console.error("utilityProcess error:", err);
      });
      backendProcess.on("exit", (code) => {
        appendBackendLog(`utilityProcess exited with code: ${code}`);
        console.warn("utilityProcess exited with code:", code);
        if (!serverReady && !fallbackTriggered) {
          fallbackTriggered = true;
          backendProcess = null;
          spawnExecPathBackend(serverScript, port, callback, false);
        }
      });
      mainPort = port;
      callback(port);
      return true;
    } catch (uErr) {
      appendBackendLog(`utilityProcess.fork failed: ${uErr.message}`);
      console.warn("utilityProcess.fork failed, trying standalone process.execPath:", uErr.message);
    }
  }
  return spawnExecPathBackend(serverScript, port, callback, true);
}
function checkServerReady(url, callback, attempts = 0) {
  if (attempts > 300) {
    const tail = backendLogs.slice(-10).join("\n");
    const detail = tail ? `

\u0622\u062E\u0631 \u062A\u0641\u0627\u0635\u064A\u0644 \u0627\u0644\u0633\u062C\u0644:
${tail}` : "";
    dialog.showErrorBox("OmniFly Pro - Critical Error", `The application local backend server took too long to start (timeout after 60 seconds).${detail}`);
    app.quit();
    return;
  }
  const req = http.get(url, (res) => {
    res.resume();
    if (res.statusCode >= 200 && res.statusCode < 500) {
      serverReady = true;
      callback();
    } else {
      setTimeout(() => checkServerReady(url, callback, attempts + 1), 200);
    }
  });
  req.setTimeout(2e3, () => {
    req.destroy();
  });
  req.on("error", () => {
    setTimeout(() => checkServerReady(url, callback, attempts + 1), 200);
  });
}
function createWindow() {
  const appRoot = typeof app.getAppPath === "function" ? app.getAppPath() : __dirname;
  const preloadCandidates = [
    path.join(__dirname, "preload.cjs"),
    path.join(appRoot, "preload.cjs"),
    path.join(process.resourcesPath || "", "app", "preload.cjs"),
    path.join(process.resourcesPath || "", "preload.cjs"),
    path.join(process.cwd(), "preload.cjs")
  ];
  const preloadPath = preloadCandidates.find((p) => fs.existsSync(p)) || path.join(__dirname, "preload.cjs");
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "OmniFly Pro",
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    },
    show: false,
    autoHideMenuBar: true
  });
  mainWindow.once("ready-to-show", () => {
    mainWindow.maximize();
    mainWindow.show();
    if (!app.isPackaged) {
      mainWindow.webContents.openDevTools();
    }
  });
  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.key === "F12" || input.control && input.shift && input.key.toLowerCase() === "i") {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    } else if (input.key === "F5" || input.control && input.key.toLowerCase() === "r") {
      mainWindow.webContents.reload();
      event.preventDefault();
    }
  });
  mainWindow.webContents.on("did-fail-load", (event, errorCode, errorDescription, validatedURL) => {
    console.error(`Page load failed: ${validatedURL} with error ${errorCode} (${errorDescription})`);
    if (errorCode === -102 || errorCode === -105 || errorCode === -106) {
      setTimeout(() => {
        if (mainWindow) {
          mainWindow.loadURL(validatedURL);
        }
      }, 1e3);
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.on("close", () => {
    try {
      mainWindow.webContents.executeJavaScript(`
        try {
          sessionStorage.clear();
          localStorage.removeItem("pos_token");
          localStorage.removeItem("token");
        } catch(e) {}
      `).catch(() => {
      });
    } catch (e) {
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}
ipcMain.handle("save-pdf", async (event, { html, title, defaultFileName, pageSize = "A4", landscape = false }) => {
  try {
    const parentWin = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const cleanDefaultName = (defaultFileName || title || "OmniFly_Document").replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, "_") + ".pdf";
    const defaultDir = app.getPath("documents") || app.getPath("downloads");
    const { canceled, filePath } = await dialog.showSaveDialog(parentWin, {
      title: "\u062D\u0641\u0638 \u0645\u0633\u062A\u0646\u062F PDF - \u062A\u062D\u062F\u064A\u062F \u0645\u0633\u0627\u0631 \u0648\u0627\u0633\u0645 \u0627\u0644\u0645\u0644\u0641",
      defaultPath: path.join(defaultDir, cleanDefaultName),
      filters: [
        { name: "\u0645\u0644\u0641\u0627\u062A PDF (*.pdf)", extensions: ["pdf"] },
        { name: "\u062C\u0645\u064A\u0639 \u0627\u0644\u0645\u0644\u0641\u0627\u062A (*.*)", extensions: ["*"] }
      ],
      properties: ["showOverwriteConfirmation", "createDirectory"]
    });
    if (canceled || !filePath) {
      return { canceled: true };
    }
    const targetFilePath = filePath.toLowerCase().endsWith(".pdf") ? filePath : `${filePath}.pdf`;
    const printWin = new BrowserWindow({
      show: false,
      width: 1200,
      height: 900,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });
    try {
      const fullHtml = html.includes("<!DOCTYPE html>") ? html : `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8">
  <title>${title || "\u0645\u0633\u062A\u0646\u062F PDF"}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=Tajawal:wght@400;500;700;800;900&display=swap');
    @page {
      size: ${pageSize} ${landscape ? "landscape" : "portrait"};
      margin: 10mm;
    }
    * { box-sizing: border-box; }
    body {
      font-family: 'Tajawal', 'Cairo', 'Segoe UI', Tahoma, sans-serif;
      color: #0f172a;
      background: #ffffff !important;
      margin: 0;
      padding: 10px;
      font-size: 10pt;
      line-height: 1.4;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .no-print { display: none !important; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; }
    th, td { border: 1px solid #94a3b8 !important; padding: 6px 8px !important; text-align: right !important; }
    th { background-color: #f1f5f9 !important; font-weight: bold !important; color: #0f172a !important; }
  </style>
</head>
<body>
  ${html}
</body>
</html>`;
      await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullHtml)}`);
      await new Promise((r) => setTimeout(r, 450));
      const pdfData = await printWin.webContents.printToPDF({
        pageSize,
        landscape,
        printBackground: true,
        margins: {
          top: 0.4,
          bottom: 0.4,
          left: 0.4,
          right: 0.4
        }
      });
      fs.writeFileSync(targetFilePath, pdfData);
    } finally {
      try {
        if (!printWin.isDestroyed()) {
          printWin.close();
        }
      } catch {
      }
    }
    return {
      success: true,
      filePath: targetFilePath,
      fileName: path.basename(targetFilePath)
    };
  } catch (err) {
    console.error("save-pdf error in main process:", err);
    return {
      success: false,
      error: err.message || "\u0641\u0634\u0644 \u062D\u0641\u0638 \u0645\u0644\u0641 \u0627\u0644\u0640 PDF"
    };
  }
});
ipcMain.handle("open-path", async (event, targetPath) => {
  if (!targetPath) return { success: false, error: "\u0627\u0644\u0645\u0633\u0627\u0631 \u063A\u064A\u0631 \u0645\u062D\u062F\u062F" };
  try {
    const res = await shell.openPath(targetPath);
    return { success: !res, error: res };
  } catch (e) {
    return { success: false, error: e.message };
  }
});
ipcMain.handle("show-item-in-folder", async (event, targetPath) => {
  if (!targetPath) return { success: false };
  try {
    shell.showItemInFolder(targetPath);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});
ipcMain.handle("open-external", async (event, url) => {
  if (!url) return { success: false };
  try {
    await shell.openExternal(url);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});
ipcMain.handle("print-silent", async (event, printerName) => {
  const webContents = event.sender;
  return new Promise((resolve) => {
    webContents.print(
      {
        silent: true,
        printBackground: true,
        deviceName: printerName ? printerName.trim() : ""
      },
      (success, failureReason) => {
        resolve({ success, failureReason });
      }
    );
  });
});
ipcMain.handle("get-device-identity", async () => {
  const os = require("os");
  const crypto = require("crypto");
  try {
    const dbDir = path.join(app.getPath("userData"), "data");
    if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
    const installFile = path.join(dbDir, ".omni-install.json");
    let meta = {};
    if (fs.existsSync(installFile)) {
      try {
        meta = JSON.parse(fs.readFileSync(installFile, "utf8"));
      } catch {
      }
    }
    if (!meta.installationId) {
      meta.installationId = `INST-${crypto.randomUUID().toUpperCase()}`;
      meta.createdAt = (/* @__PURE__ */ new Date()).toISOString();
      fs.writeFileSync(installFile, JSON.stringify(meta, null, 2), "utf8");
    }
    return {
      installationId: meta.installationId,
      cloudUrl: meta.cloudUrl || process.env.OMNIFLY_CLOUD_URL || "",
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      mode: process.env.OMNIFLY_MODE || "local"
    };
  } catch (e) {
    return {
      installationId: "",
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      mode: "local"
    };
  }
});
ipcMain.handle("check-online", async (event, cloudUrl) => {
  try {
    if (!cloudUrl) return { online: false };
    const cleanUrl = String(cloudUrl).trim().replace(/\/+$/, "");
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 4e3);
    try {
      const res = await fetch(`${cleanUrl}/api/health`, { signal: ctrl.signal });
      return { online: res.ok };
    } finally {
      clearTimeout(tid);
    }
  } catch {
    return { online: false };
  }
});
function runApp() {
  app.whenReady().then(async () => {
    try {
      const { session } = require("electron");
      if (session && session.defaultSession) {
        await session.defaultSession.clearStorageData({
          storages: ["cookies", "serviceworkers", "cachestorage"]
        });
      }
    } catch (e) {
    }
    startBackend((port) => {
      checkServerReady(`http://127.0.0.1:${port}/api/health`, () => {
        createWindow();
        if (mainWindow) {
          mainWindow.loadURL(`http://127.0.0.1:${port}/login`);
        }
      });
    });
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
        if (mainWindow) {
          mainWindow.loadURL(`http://127.0.0.1:${mainPort}/login`);
        }
      }
    });
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
