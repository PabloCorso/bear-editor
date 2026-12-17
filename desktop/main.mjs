import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  net,
  session,
  shell,
} from "electron";
import updater from "electron-updater";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const { autoUpdater } = updater;
const devUrl = process.env.BEAR_DESKTOP_DEV_URL;
const testUpdate = process.env.BEAR_DESKTOP_TEST_UPDATE === "1";
const origin = devUrl ? new URL(devUrl).origin : "https://bear-editor.invalid";
const releasesUrl = "https://github.com/PabloCorso/bear-editor/releases";
const latestReleaseUrl =
  "https://api.github.com/repos/PabloCorso/bear-editor/releases/latest";
let editor;
let pendingUpdate = testUpdate
  ? { version: app.getVersion(), action: "restart" }
  : null;
let installOnClose = false;

function trusted(event) {
  return (
    editor &&
    event.sender === editor.webContents &&
    event.senderFrame === editor.webContents.mainFrame &&
    new URL(event.senderFrame.url).origin === origin
  );
}

ipcMain.handle("app-version", (event) =>
  trusted(event) ? app.getVersion() : null,
);
ipcMain.handle("update-ready", (event) =>
  trusted(event) && pendingUpdate
    ? { version: pendingUpdate.version, action: pendingUpdate.action }
    : null,
);
ipcMain.on("apply-update", (event) => {
  if (!trusted(event) || !pendingUpdate || installOnClose) return;
  if (pendingUpdate.action === "download") {
    void shell.openExternal(pendingUpdate.url).catch(console.warn);
    return;
  }
  installOnClose = !testUpdate;
  editor.close();
});

// beforeunload needs a synchronous decision, including when quitting via the OS.
ipcMain.on("confirm-close", (event, saving) => {
  if (!trusted(event)) {
    event.returnValue = false;
    return;
  }
  if (saving) {
    dialog.showMessageBoxSync(editor, {
      message: "A level is being saved. Try again when the save finishes.",
    });
    event.returnValue = false;
    return;
  }
  event.returnValue =
    dialog.showMessageBoxSync(editor, {
      type: "warning",
      message: "Discard unsaved changes?",
      buttons: ["Keep editing", "Discard changes"],
      defaultId: 0,
      cancelId: 0,
    }) === 1;
});

async function checkForMacUpdate() {
  const response = await net.fetch(latestReleaseUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return;
  const release = await response.json();
  const version = /^v(\d+\.\d+\.\d+)$/.exec(release?.tag_name)?.[1];
  if (
    !version ||
    version.localeCompare(app.getVersion(), "en", { numeric: true }) <= 0
  )
    return;

  const filename = `Bear-Editor-${version}-universal.dmg`;
  const url = `${releasesUrl}/download/v${version}/${filename}`;
  if (
    !Array.isArray(release.assets) ||
    !release.assets.some(
      (asset) =>
        asset?.state === "uploaded" && asset.browser_download_url === url,
    )
  )
    return;

  pendingUpdate = { version, action: "download", url };
  editor?.webContents.send("update-ready", { version, action: "download" });
}

function setupUpdates() {
  if (
    testUpdate ||
    !app.isPackaged ||
    (process.platform === "linux" && !process.env.APPIMAGE)
  )
    return;

  if (process.platform === "darwin") {
    const check = () => {
      if (!pendingUpdate) void checkForMacUpdate().catch(() => {});
    };
    check();
    setInterval(check, 6 * 60 * 60 * 1000).unref();
    return;
  }

  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on("error", (error) =>
    console.warn("Desktop update:", error.message),
  );
  autoUpdater.on("update-downloaded", (info) => {
    pendingUpdate = { version: info.version, action: "restart" };
    editor?.webContents.send("update-ready", pendingUpdate);
  });
  const check = () => {
    if (!pendingUpdate) void autoUpdater.checkForUpdates().catch(() => {});
  };
  check();
  setInterval(check, 6 * 60 * 60 * 1000).unref();
}

async function start() {
  const editorSession = session.fromPartition("persist:bear-editor");
  // A stable, local HTTPS origin gives Chromium's native file pickers and
  // persisted directory handles the same secure context across launches.
  const clientRoot = path.join(app.getAppPath(), "build", "client");
  if (!devUrl)
    editorSession.protocol.handle("https", async (request) => {
      const url = new URL(request.url);
      // The local HTTPS handler also sees outbound requests. Allow only
      // Umami analytics and read-only Elma Online level downloads.
      if (
        (url.href === "https://cloud.umami.is/script.js" &&
          request.method === "GET") ||
        (url.href === "https://gateway.umami.is/api/send" &&
          ["OPTIONS", "POST"].includes(request.method)) ||
        (url.origin === "https://api.elma.online" &&
          /^\/dl\/level\/[1-9]\d*$/.test(url.pathname) &&
          !url.search &&
          !url.username &&
          !url.password &&
          request.method === "GET")
      ) {
        return net.fetch(request, {
          bypassCustomProtocolHandlers: true,
          redirect: "error",
        });
      }
      if (url.origin !== origin || request.method !== "GET")
        return new Response(null, { status: 403 });
      try {
        const pathname = decodeURIComponent(url.pathname);
        if (
          pathname.includes("\\") ||
          pathname.includes(":") ||
          pathname.includes("\0")
        )
          return new Response(null, { status: 400 });
        const routePath = path.extname(pathname) ? pathname : "/index.html";
        const asset = path.resolve(
          clientRoot,
          "." + (pathname === "/" ? "/index.html" : routePath),
        );
        const relative = path.relative(clientRoot, asset);
        if (relative.startsWith("..") || path.isAbsolute(relative))
          return new Response(null, { status: 403 });
        try {
          return await net.fetch(pathToFileURL(asset).href);
        } catch (error) {
          if (
            routePath === "/index.html" ||
            !request.headers.get("accept")?.includes("text/html")
          ) {
            throw error;
          }
          const fallback = await net.fetch(
            pathToFileURL(path.join(clientRoot, "index.html")).href,
          );
          return new Response(fallback.body, {
            status: 404,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              Vary: "Accept",
            },
          });
        }
      } catch {
        return new Response(null, { status: 404 });
      }
    });

  editor = new BrowserWindow({
    width: 1280,
    height: 850,
    show: false,
    title: "Bear Editor",
    webPreferences: {
      session: editorSession,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(app.getAppPath(), "preload.cjs"),
    },
  });
  editor.once("ready-to-show", () => {
    editor.maximize();
    editor.show();
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      { role: "editMenu" },
      { role: "windowMenu" },
      ...(devUrl
        ? [
            {
              label: "Development",
              submenu: [
                {
                  role: "toggleDevTools",
                  accelerator:
                    process.platform === "darwin"
                      ? "Alt+Command+I"
                      : "Control+Shift+I",
                },
              ],
            },
          ]
        : []),
    ]),
  );
  editor.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  editor.webContents.setWindowOpenHandler(({ url }) => {
    const target = new URL(url);
    if (
      target.protocol === "https:" &&
      [
        "github.com",
        "discord.com",
        "chatgpt.com",
        "claude.ai",
        "gemini.google.com",
      ].includes(target.hostname)
    ) {
      void shell.openExternal(url).catch(console.warn);
    }
    return { action: "deny" };
  });
  editor.webContents.on("will-prevent-unload", () => {
    installOnClose = false;
  });
  editor.on("closed", () => {
    editor = undefined;
  });
  app.on("window-all-closed", () => {
    if (installOnClose) autoUpdater.quitAndInstall(false, true);
    else app.quit();
  });
  await editor.loadURL(devUrl ?? origin);
  setupUpdates();
}

void app.whenReady().then(start);
