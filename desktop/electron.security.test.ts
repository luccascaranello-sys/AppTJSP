import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const mainSource = readFileSync(path.resolve(import.meta.dirname, "main.cjs"), "utf8");
const builderSource = readFileSync(path.resolve(import.meta.dirname, "electron-builder.config.cjs"), "utf8");
const installerSource = readFileSync(path.resolve(import.meta.dirname, "..", "scripts", "installer.nsh"), "utf8");
const stopSource = readFileSync(path.resolve(import.meta.dirname, "..", "scripts", "stop-installed-processes.cjs"), "utf8");
const packageBuildSource = readFileSync(path.resolve(import.meta.dirname, "..", "scripts", "build-windows-package.ps1"), "utf8");
const installerBuildSource = readFileSync(path.resolve(import.meta.dirname, "..", "scripts", "build-desktop-installer.ps1"), "utf8");
const secretCheckSource = readFileSync(path.resolve(import.meta.dirname, "..", "scripts", "check-package-secrets.mjs"), "utf8");
const serverEntrySource = readFileSync(path.resolve(import.meta.dirname, "..", "server", "_core", "index.ts"), "utf8");
const packageScripts = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "..", "package.json"), "utf8")).scripts;

describe("Electron desktop shell contract", () => {
  it("enables sandbox, context isolation and blocks node in the renderer", () => {
    expect(mainSource).toContain("contextIsolation: true");
    expect(mainSource).toContain("nodeIntegration: false");
    expect(mainSource).toContain("sandbox: true");
    expect(mainSource).toContain("webviewTag: false");
    expect(mainSource).toContain("webSecurity: true");
    expect(mainSource).not.toMatch(/nodeIntegration:\s*true/);
    expect(mainSource).not.toMatch(/preload:\s*["']/);
  });

  it("restricts navigation to the local app protocol and binds children to loopback", () => {
    expect(mainSource).toContain('scheme: APP_SCHEME');
    expect(mainSource).toContain('will-navigate');
    expect(mainSource).toContain('will-redirect');
    expect(mainSource).toContain('setWindowOpenHandler');
    expect(mainSource).toContain('--host", "127.0.0.1');
    expect(mainSource).toContain('HOST: "127.0.0.1"');
    expect(mainSource).toContain("CALCULATJSP_DESKTOP");
    expect(mainSource).toContain("taskkill");
  });

  it("confirms that the local AI port belongs to the model process before sending its key", () => {
    expect(mainSource).toContain("parseNetstatListenerPid");
    expect(mainSource).toContain("() => verifyModelListener(modelPort, modelProcess)");
    expect(mainSource).toContain("LOCAL_LLM_PID: String(modelProcess.pid)");
    expect(mainSource).toContain("LLAMA_API_KEY: modelApiKey");
    expect(mainSource.indexOf("await verifyListener()")).toBeLessThan(mainSource.indexOf("fetch(origin + pathname"));
  });

  it("waits for child exit confirmation and does not quit if termination fails", () => {
    expect(mainSource).toContain("await waitForChildExit(child, 5_000)");
    expect(mainSource).toContain("!results[index] || !childHasExited(child)");
    expect(mainSource).toContain("void stopChildren().then(() => app.quit()).catch");
    expect(mainSource).not.toContain("stopChildren().finally(() => app.quit())");
  });

  it("builds an unsigned Windows x64 NSIS installer and stops leftover processes on uninstall", () => {
    expect(builderSource).toContain('target: "nsis"');
    expect(builderSource).toContain('arch: ["x64"]');
    expect(builderSource).toContain("signAndEditExecutable: false");
    expect(builderSource).toContain("CALCULATJSP_ELECTRON_APPDIR");
    expect(builderSource).toContain('language: "1046"');
    expect(builderSource).toContain('installerLanguages: ["pt_BR"]');
    expect(builderSource).not.toContain('language: "PortugueseBR"');
    expect(builderSource).toContain("stop-installed-processes.cjs");
    expect(installerSource).toContain("customUnInit");
    expect(installerSource).toContain("customInit");
    const preInitMacro = installerSource.slice(installerSource.indexOf("!macro preInit"), installerSource.indexOf("!macroend"));
    expect(preInitMacro.indexOf("!ifndef BUILD_UNINSTALLER")).toBeLessThan(preInitMacro.indexOf("$EXEDIR\\payload"));
    expect(preInitMacro).toContain("Abort");
    expect(installerSource).toContain("stop-processes.cjs");
    expect(installerSource).toContain("ExecWait");
    expect(installerSource).toContain("Abort");
    expect(installerSource).toContain('"$SYSDIR\\icacls.exe" "$INSTDIR" /grant "*S-1-15-2-1:(OI)(CI)(RX)" /T /C');
    expect(installerSource).toContain("calculatjspSandboxAclApplied");
    expect(installerSource).not.toMatch(/taskkill\s+\/F\s+\/IM/i);
  });

  it("only stops known processes rooted in this installation and excludes the helper itself", () => {
    expect(stopSource).toContain("CALCULATJSP_INSTALL_ROOT");
    expect(stopSource).toContain("CALCULATJSP_STOP_HELPER_PID");
    expect(stopSource).toContain("Get-Process -Name 'CalculaTJSP','node','llama-server'");
    expect(stopSource).toContain("StartsWith($rootPrefix");
    expect(stopSource).not.toMatch(/taskkill\s+.*\/IM/i);
    expect(stopSource).not.toContain("Get-Process CalculaTJSP");
  });

  it("removes credential-bearing environment variables before dependency lifecycle scripts run", () => {
    const scrubPosition = packageBuildSource.indexOf("$SensitiveEnvironmentPattern");
    const installPosition = packageBuildSource.indexOf("Invoke-Pnpm @('install', '--frozen-lockfile')");
    expect(scrubPosition).toBeGreaterThanOrEqual(0);
    expect(installPosition).toBeGreaterThan(scrubPosition);
    expect(packageBuildSource).toContain("$env:CI = 'true'");
    expect(packageBuildSource).toContain("COREPACK_HOME");
    expect(packageBuildSource).toContain("node_modules\\corepack\\dist\\corepack.js");
    expect(packageBuildSource).not.toContain("Get-Command node");
    expect(packageScripts["audit:deps"]).toBe("pnpm audit --audit-level moderate");
    expect(packageScripts["check:secrets"]).toBe("node scripts/check-package-secrets.mjs");
    expect(installerBuildSource).toContain("build\\windows\\runtime\\node\\node.exe");
    expect(installerBuildSource).toContain("build\\windows\\scratch\\node\\node-v22.22.0-win-x64");
    expect(installerBuildSource).toContain("node_modules\\.bin");
    expect(installerBuildSource).toContain("(Join-Path $ProjectBinDir 'pnpm.cmd')");
    expect(installerBuildSource).toContain("[Guid]::NewGuid()");
    expect(installerBuildSource).toContain("$PSHOME");
    expect(installerBuildSource).toContain("--publish never");
    expect(installerBuildSource).not.toContain("Get-Command node");
  });

  it("loads dotenv only through the non-desktop conditional", () => {
    expect(serverEntrySource).toContain("if (shouldLoadDotenv())");
    expect(serverEntrySource).toContain('await import("dotenv")');
    expect(serverEntrySource).not.toContain('import("dotenv/config")');
  });

  it("scans app.asar and the complete staged package after creating its manifest", () => {
    expect(secretCheckSource).toContain('"win-unpacked", "resources"');
    expect(secretCheckSource).toContain("asar|js|cjs|mjs|json");
    expect(secretCheckSource).not.toContain('name.endsWith(".asar")');
    expect(secretCheckSource.indexOf('file.split(path.sep).includes("node_modules")'))
      .toBeGreaterThan(secretCheckSource.indexOf("secretFileNames.has(base)"));
    const manifestPosition = packageBuildSource.indexOf("ARTEFATOS_SHA256.txt");
    const finalScanPosition = packageBuildSource.indexOf("$FinalSecretRoots");
    const zipPosition = packageBuildSource.indexOf("& $SevenZipPath a -tzip");
    expect(finalScanPosition).toBeGreaterThan(manifestPosition);
    expect(zipPosition).toBeGreaterThan(finalScanPosition);
  });
});
