const { app, dialog, protocol, BrowserWindow } = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const net = require("node:net");
const path = require("node:path");
const { execFile, spawn } = require("node:child_process");
const readline = require("node:readline");

const APP_SCHEME = "calculatjsp";
const APP_HOST = "app";
const MODEL_NAME = "Qwen3-4B-Instruct-2507";
const MAX_STARTUP_MS = 180_000;

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

let mainWindow;
let backendProcess;
let modelProcess;
let backendOrigin;
let modelOrigin;
let sessionToken;
let startupState = { phase: "starting", message: "Preparando os serviços locais…" };
let stopping = false;

function resourcePath(...parts) {
  const base = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "..");
  return path.join(base, ...parts);
}

function appRoot() {
  return app.isPackaged ? path.join(process.resourcesPath, "app") : path.resolve(__dirname, "..");
}

function childEnvironment(extra = {}) {
  const env = {};
  for (const name of ["SystemRoot", "WINDIR", "TEMP", "TMP", "USERPROFILE"]) {
    if (process.env[name]) env[name] = process.env[name];
  }
  if (env.SystemRoot) env.PATH = path.join(env.SystemRoot, "System32");
  return { ...env, ...extra };
}

function parseNetstatListenerPid(output, port) {
  const expectedLocal = "127.0.0.1:" + port;
  for (const line of output.split(/\r?\n/)) {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 5 || columns[0].toUpperCase() !== "TCP") continue;
    if (columns[1] !== expectedLocal || !["0.0.0.0:0", "[::]:0"].includes(columns[2].toLowerCase())) continue;
    const pid = Number(columns[columns.length - 1]);
    if (Number.isSafeInteger(pid) && pid > 0) return pid;
  }
  return null;
}

function getListeningProcessId(port) {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const netstat = path.join(systemRoot, "System32", "netstat.exe");
  return new Promise((resolve, reject) => {
    execFile(netstat, ["-ano", "-p", "tcp"], {
      encoding: "utf8",
      env: childEnvironment(),
      timeout: 5_000,
      windowsHide: true,
    }, (error, stdout) => {
      if (error) {
        reject(new Error("Não foi possível verificar o processo que atende a porta local."));
        return;
      }
      resolve(parseNetstatListenerPid(stdout, port));
    });
  });
}

async function verifyModelListener(port, child) {
  const pid = await getListeningProcessId(port);
  if (pid === null) return false;
  if (!child.pid || pid !== child.pid) {
    throw new Error("A porta da IA local pertence a outro processo; a comunicação foi bloqueada.");
  }
  return true;
}

function allocatePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const address = socket.address();
      if (!address || typeof address === "string") {
        socket.close(() => reject(new Error("Não foi possível reservar uma porta local.")));
        return;
      }
      const port = address.port;
      socket.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function waitForHealth(origin, pathname, child, timeoutMs, label, extraHeaders = {}, verifyListener) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    let settled = false;
    let checking = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      clearTimeout(timeout);
      error ? reject(error) : resolve();
    };
    const check = async () => {
      if (settled || checking) return;
      checking = true;
      if (child.exitCode !== null || child.killed) {
        finish(new Error(label + " encerrou antes de ficar pronto."));
        checking = false;
        return;
      }
      if (Date.now() >= deadline) {
        finish(new Error("Tempo esgotado aguardando " + label + "."));
        checking = false;
        return;
      }
      if (verifyListener) {
        try {
          if (!(await verifyListener())) {
            checking = false;
            return;
          }
        } catch (error) {
          finish(error);
          checking = false;
          return;
        }
      }
      try {
        const headers = { ...extraHeaders };
        if (sessionToken) headers["x-calculatjsp-session"] = sessionToken;
        const response = await fetch(origin + pathname, {
          headers,
          redirect: "error",
          signal: AbortSignal.timeout(1_500),
        });
        if (response.ok) finish();
      } catch {}
      checking = false;
    };
    const timer = setInterval(check, 500);
    const timeout = setTimeout(
      () => finish(new Error("Tempo esgotado aguardando " + label + ".")),
      timeoutMs,
    );
    check();
  });
}

function waitForReadyPort(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("O servidor local não informou sua porta.")), timeoutMs);
    const lines = readline.createInterface({ input: child.stdout });
    const onExit = code => finish(new Error("O servidor local encerrou durante a inicialização (" + code + ")."));
    const finish = error => {
      clearTimeout(timer);
      lines.close();
      child.off("exit", onExit);
      error ? reject(error) : undefined;
    };
    child.once("exit", onExit);
    lines.on("line", line => {
      const match = /^CALCULATJSP_READY (\d+)$/.exec(line.trim());
      if (!match) return;
      const port = Number(match[1]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        finish(new Error("O servidor local informou uma porta inválida."));
        return;
      }
      clearTimeout(timer);
      lines.close();
      child.off("exit", onExit);
      resolve(port);
    });
  });
}

function childHasExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

function waitForChildExit(child, timeoutMs) {
  if (!child || childHasExited(child)) return Promise.resolve(true);
  return new Promise(resolve => {
    const finish = exited => {
      clearTimeout(timer);
      child.off("exit", onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(childHasExited(child)), timeoutMs);
    child.once("exit", onExit);
    if (childHasExited(child)) finish(true);
  });
}

function runTaskkill(pid) {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const taskkill = path.join(systemRoot, "System32", "taskkill.exe");
  return new Promise(resolve => {
    const killer = spawn(taskkill, ["/PID", String(pid), "/T", "/F"], {
      env: childEnvironment(),
      windowsHide: true,
      stdio: "ignore",
    });
    let settled = false;
    const finish = success => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(success);
    };
    const timer = setTimeout(() => {
      killer.kill();
      finish(false);
    }, 5_000);
    killer.once("error", () => finish(false));
    killer.once("exit", code => finish(code === 0));
  });
}

async function terminateProcess(child) {
  if (!child || childHasExited(child)) return true;
  if (process.platform === "win32" && child.pid) await runTaskkill(child.pid);
  else child.kill("SIGTERM");
  if (await waitForChildExit(child, 5_000)) return true;
  if (process.platform === "win32" && child.pid) await runTaskkill(child.pid);
  else child.kill("SIGKILL");
  return waitForChildExit(child, 5_000);
}

function isAppUrl(target) {
  return typeof target === "string" && target.startsWith(APP_SCHEME + "://" + APP_HOST + "/");
}

function restrictWebContents(contents) {
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event, target) => {
    if (!isAppUrl(target)) event.preventDefault();
  });
  contents.on("will-redirect", (event, target) => {
    if (!isAppUrl(target)) event.preventDefault();
  });
}

function launchChildren() {
  const node = resourcePath("runtime", "node", "node.exe");
  const llama = resourcePath("runtime", "llama.cpp", "llama-server.exe");
  const model = resourcePath("modelos", "Qwen3-4B-Instruct-2507-Q4_K_M.gguf");
  const server = path.join(appRoot(), "dist", "index.js");
  const required = [node, llama, model, server];
  return Promise.all(required.map(file => fs.access(file))).then(async () => {
    startupState = { phase: "model", message: "Carregando a IA local. Isso pode levar alguns minutos…" };
    const modelPort = await allocatePort();
    modelOrigin = "http://127.0.0.1:" + modelPort;
    const modelApiKey = crypto.randomBytes(32).toString("hex");
    modelProcess = spawn(
      llama,
      [
        "-m", model,
        "--host", "127.0.0.1",
        "--port", String(modelPort),
        "--ctx-size", "8192",
        "--n-gpu-layers", "0",
        "--offline",
        "--alias", MODEL_NAME,
        "--cors-origins", APP_SCHEME + "://" + APP_HOST,
        "--no-cors-credentials",
        "--no-webui",
      ],
      {
        cwd: path.dirname(llama),
        env: childEnvironment({
          PATH: path.dirname(llama) + path.delimiter + (process.env.SystemRoot ? path.join(process.env.SystemRoot, "System32") : ""),
          LLAMA_API_KEY: modelApiKey,
        }),
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    modelProcess.stderr.on("data", () => {});
    modelProcess.stdout.on("data", () => {});
    await waitForHealth(modelOrigin, "/health", modelProcess, MAX_STARTUP_MS, "a IA local", {
      Authorization: "Bearer " + modelApiKey,
    }, () => verifyModelListener(modelPort, modelProcess));

    startupState = { phase: "backend", message: "Iniciando o CalculaTJSP…" };
    sessionToken = crypto.randomBytes(32).toString("hex");
    const nodeDir = path.dirname(node);
    backendProcess = spawn(node, [server], {
      cwd: appRoot(),
      env: childEnvironment({
        PATH: nodeDir + path.delimiter + (process.env.SystemRoot ? path.join(process.env.SystemRoot, "System32") : ""),
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "0",
        CALCULATJSP_DESKTOP: "1",
        CALCULATJSP_SESSION_TOKEN: sessionToken,
        LOCAL_LLM_API_KEY: modelApiKey,
        LOCAL_LLM_BASE_URL: modelOrigin,
        LOCAL_LLM_PID: String(modelProcess.pid),
        LOCAL_LLM_MODEL: MODEL_NAME,
      }),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    backendProcess.stderr.on("data", () => {});
    const backendPort = await waitForReadyPort(backendProcess, 15_000);
    backendOrigin = "http://127.0.0.1:" + backendPort;
    await waitForHealth(backendOrigin, "/api/health", backendProcess, 15_000, "o servidor do app");
  });
}

function contentType(file) {
  return ({
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
  })[path.extname(file).toLowerCase()] || "application/octet-stream";
}

function securityHeaders(extra = {}) {
  return {
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    ...extra,
  };
}

async function serveAsset(url, method) {
  if (method !== "GET" && method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return new Response("Bad path", { status: 400 });
  }
  if (pathname.includes("\0") || pathname.split(/[\\/]/).includes("..")) {
    return new Response("Bad path", { status: 400 });
  }
  const root = path.resolve(resourcePath("app", "dist", "public"));
  const requested = pathname === "/" ? "index.html" : pathname.replace(/^[/\\]+/, "");
  let file = path.resolve(root, requested);
  if (file !== root && !file.startsWith(root + path.sep)) return new Response("Not found", { status: 404 });
  try {
    await fs.access(file);
  } catch {
    if (path.extname(requested)) return new Response("Not found", { status: 404 });
    file = path.join(root, "index.html");
  }
  try {
    const body = method === "HEAD" ? null : await fs.readFile(file);
    const headers = securityHeaders({
      "Content-Type": contentType(file),
      "Cache-Control": path.basename(file) === "index.html" ? "no-store" : "public, max-age=31536000, immutable",
    });
    return new Response(body, { status: 200, headers });
  } catch {
    return new Response("Not found", { status: 404, headers: securityHeaders() });
  }
}

async function handleAppProtocol(request) {
  const url = new URL(request.url);
  if (url.host !== APP_HOST) return new Response("Not found", { status: 404 });
  if (url.pathname === "/__loading") {
    const page = "<!doctype html><html lang=\"pt-BR\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>CalculaTJSP</title><body style=\"margin:0;background:#f4f6f8;color:#172e46;font:16px Segoe UI, sans-serif;min-height:100vh;display:grid;place-items:center\"><main style=\"max-width:520px;padding:32px;text-align:center\"><h1>CalculaTJSP</h1><p>Preparando os serviços locais e carregando a inteligência artificial. Isso pode levar alguns minutos na primeira abertura.</p></main></body></html>";
    return new Response(page, {
      status: 200,
      headers: securityHeaders({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }),
    });
  }
  if (url.pathname === "/__status") {
    return new Response(JSON.stringify(startupState), {
      status: 200,
      headers: securityHeaders({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }),
    });
  }
  if (url.pathname.startsWith("/api/")) {
    if (!backendOrigin || !sessionToken) return new Response("Serviço local indisponível", { status: 503 });
    const target = new URL(url.pathname + url.search, backendOrigin);
    const headers = new Headers();
    for (const name of ["accept", "content-type"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    headers.set("x-calculatjsp-session", sessionToken);
    let body;
    if (request.method !== "GET" && request.method !== "HEAD") body = await request.arrayBuffer();
    try {
      const response = await fetch(target, {
        method: request.method,
        headers,
        body,
        redirect: "error",
        signal: AbortSignal.timeout(180_000),
      });
      const responseHeaders = new Headers(response.headers);
      responseHeaders.delete("set-cookie");
      responseHeaders.set("Content-Security-Policy", securityHeaders()["Content-Security-Policy"]);
      responseHeaders.set("X-Content-Type-Options", "nosniff");
      responseHeaders.set("Cache-Control", "no-store");
      return new Response(response.body, { status: response.status, headers: responseHeaders });
    } catch {
      return new Response("Serviço local indisponível", { status: 502 });
    }
  }
  return serveAsset(url, request.method);
}

let stopPromise;

async function stopChildren() {
  if (stopPromise) return stopPromise;
  stopping = true;
  const operation = (async () => {
    const children = [backendProcess, modelProcess].filter(Boolean);
    const results = await Promise.all(children.map(terminateProcess));
    if (children.some((child, index) => !results[index] || !childHasExited(child))) {
      throw new Error("Não foi possível confirmar o encerramento de todos os serviços locais.");
    }
    backendProcess = undefined;
    modelProcess = undefined;
    sessionToken = undefined;
  })();
  stopPromise = operation;
  try {
    await operation;
  } catch (error) {
    stopping = false;
    throw error;
  } finally {
    if (stopPromise === operation) stopPromise = undefined;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 900,
    minHeight: 650,
    show: false,
    title: "CalculaTJSP",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
      navigateOnDragDrop: false,
    },
  });
  restrictWebContents(mainWindow.webContents);
  mainWindow.on("ready-to-show", () => mainWindow.show());
  mainWindow.on("closed", () => { mainWindow = undefined; });
  return mainWindow.loadURL(APP_SCHEME + "://" + APP_HOST + "/__loading");
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.on("web-contents-created", (_event, contents) => restrictWebContents(contents));
  app.whenReady().then(async () => {
    protocol.handle(APP_SCHEME, handleAppProtocol);
    const defaultSession = require("electron").session.defaultSession;
    defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
    defaultSession.setPermissionCheckHandler(() => false);
    await createWindow();
    try {
      await launchChildren();
      startupState = { phase: "ready", message: "CalculaTJSP pronto." };
      if (mainWindow && !mainWindow.isDestroyed()) await mainWindow.loadURL(APP_SCHEME + "://" + APP_HOST + "/");
    } catch (error) {
      startupState = {
        phase: "error",
        message: error instanceof Error ? error.message : "Falha ao iniciar serviços locais.",
      };
      try {
        await stopChildren();
      } catch (stopError) {
        startupState.message += " " + (stopError instanceof Error ? stopError.message : "Não foi possível confirmar o encerramento dos serviços.");
        dialog.showErrorBox("CalculaTJSP: falha ao encerrar serviços", startupState.message);
        return;
      }
      dialog.showErrorBox("CalculaTJSP não iniciou", startupState.message);
      app.quit();
    }
  });
  app.on("before-quit", event => {
    const hasRunningChildren = [backendProcess, modelProcess].some(child => child && !childHasExited(child));
    if (!hasRunningChildren) return;
    event.preventDefault();
    if (stopping) return;
    void stopChildren().then(() => app.quit()).catch(error => {
      dialog.showErrorBox(
        "CalculaTJSP: falha ao encerrar serviços",
        error instanceof Error ? error.message : "Não foi possível confirmar o encerramento dos serviços locais.",
      );
    });
  });
  app.on("window-all-closed", () => { app.quit(); });
}
