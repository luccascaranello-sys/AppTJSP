import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";

// The static GitHub Pages project URL uses a path prefix. Development stays at /.
const plugins = [
  {
    name: "verify-embedded-legal-corpus",
    buildStart() {
      const root = import.meta.dirname;
      const corpus = readFileSync(path.join(root, "knowledge", "legal-corpus.json"));
      const pdf = readFileSync(path.join(root, "knowledge", "source", "fundamentacao-juridica-app.pdf"));
      const corpusHash = createHash("sha256").update(corpus).digest("hex");
      const pdfHash = createHash("sha256").update(pdf).digest("hex");
      if (corpusHash !== "1fda9c3942d3412de3bc86536583eadd9d8af881211c25de0612a254a37eb8c6") throw new Error("A integridade do corpus jurídico não pôde ser confirmada.");
      if (pdfHash !== "202d916dad34da25e47bde6e55ada401ad42c6f15eaf3c60d21c9addaef5890f") throw new Error("A integridade do PDF jurídico original não pôde ser confirmada.");
    },
  },
  react(),
  tailwindcss(),
  jsxLocPlugin(),
];

export default defineConfig({
  base: process.env.NODE_ENV === "production" ? "/AppTJSP/" : "/",
  plugins,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    host: true,
    allowedHosts: [
      ".manuspre.computer",
      ".manus.computer",
      ".manus-asia.computer",
      ".manuscomputer.ai",
      ".manusvm.computer",
      "localhost",
      "127.0.0.1",
    ],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
