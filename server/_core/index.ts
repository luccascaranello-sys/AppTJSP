import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic } from "./staticServer";
import { applySecurityHeaders } from "./securityHeaders";
import { registerLegalAiRoutes } from "../legalAi";
import { requireDesktopSession } from "./desktopSecurity";
import { isDesktopMode, shouldLoadDotenv, shouldRegisterCloudIntegrations } from "./desktopMode";

async function startServer() {
  if (shouldLoadDotenv()) {
    const dotenv = await import("dotenv");
    dotenv.config();
  }
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  app.use(applySecurityHeaders);
  app.use(requireDesktopSession);
  // Markdown source files are parsed locally in the browser; API requests do not need a large body budget.
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ limit: "100kb", extended: true, parameterLimit: 1_000 }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  if (shouldRegisterCloudIntegrations()) {
    const { registerOAuthRoutes } = await import("./oauth");
    registerOAuthRoutes(app);
  }
  registerLegalAiRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const desktopMode = isDesktopMode();
  const port = Number(process.env.PORT || "3000");
  const host = process.env.HOST || "127.0.0.1";
  if (!Number.isInteger(port) || port < (desktopMode ? 0 : 1) || port > 65535) throw new Error("Invalid PORT");
  if (desktopMode && (host !== "127.0.0.1" || !process.env.CALCULATJSP_SESSION_TOKEN)) {
    throw new Error("Desktop mode requires numeric loopback and a per-launch session token.");
  }
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  if (desktopMode) {
    server.listen(port, host, () => {
      const address = server.address();
      const boundPort = address && typeof address !== "string" ? address.port : port;
      console.log("CALCULATJSP_READY " + boundPort);
    });
    return;
  }
  server.listen(port, host, () => console.log(`Server listening on http://${host}:${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
