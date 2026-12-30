const { once } = require("node:events");
const { app, BrowserWindow } = require("electron");

process.env.PORT = "0";
process.env.OLLAMA_BASE_URL ||= "http://127.0.0.1:11434";

const { server } = require("./server");

let mainWindow;

async function createWindow() {
  if (!server.listening) await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("The assistant's local server did not start correctly.");
  }
  const appUrl = `http://127.0.0.1:${address.port}`;

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 850,
    minWidth: 360,
    minHeight: 600,
    title: "My Assistant",
    backgroundColor: "#f7f7fb",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== appUrl) event.preventDefault();
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  await mainWindow.loadURL(appUrl);
}

app.whenReady().then(createWindow).catch((error) => {
  console.error("Could not start My Assistant:", error);
  app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().catch((error) => {
      console.error("Could not reopen My Assistant:", error);
    });
  }
});

app.on("before-quit", () => {
  if (server.listening) server.close();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
