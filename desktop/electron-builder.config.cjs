const path = require("node:path");
const projectRoot = path.resolve(__dirname, "..");
const projectPath = (...parts) => path.resolve(projectRoot, ...parts);

module.exports = {
  appId: "br.com.contapublica.calculatjsp",
  productName: "CalculaTJSP",
  extraMetadata: { version: require("../package.json").version },
  directories: {
    app: process.env.CALCULATJSP_ELECTRON_APPDIR
      ? path.resolve(process.env.CALCULATJSP_ELECTRON_APPDIR)
      : projectPath("build/windows/electron-shell"),
    output: projectPath("build/windows/electron"),
  },
  electronVersion: "45.2.1",
  files: ["package.json", "main.cjs"],
  extraResources: [
    { from: projectPath("build/windows/app-runtime/package.json"), to: "app/package.json" },
    { from: projectPath("build/windows/app-runtime/node_modules"), to: "app/node_modules" },
    { from: projectPath("dist/index.js"), to: "app/dist/index.js" },
    { from: projectPath("dist/public"), to: "app/dist/public" },
    { from: projectPath("scripts/verify-packaged-model.cjs"), to: "app/verify-model.cjs" },
    { from: projectPath("scripts/stop-installed-processes.cjs"), to: "app/stop-processes.cjs" },
    { from: projectPath("knowledge"), to: "app/knowledge" },
    { from: projectPath("build/windows/runtime/node"), to: "runtime/node" },
    { from: projectPath("build/windows/runtime/llama.cpp"), to: "runtime/llama.cpp" },
    { from: projectPath("build/windows/licencas"), to: "licencas" },
  ],
  asar: true,
  npmRebuild: false,
  nodeGypRebuild: false,
  win: {
    target: [{ target: "nsis", arch: ["x64"] }],
    artifactName: "CalculaTJSP-Setup-\${version}-win-x64.\${ext}",
    signAndEditExecutable: false,
  },
  nsis: {
    include: projectPath("scripts/installer.nsh"),
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: "always",
    createStartMenuShortcut: true,
    shortcutName: "CalculaTJSP",
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    language: "1046",
    installerLanguages: ["pt_BR"],
  },
};
