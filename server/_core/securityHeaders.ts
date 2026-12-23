import type { NextFunction, Request, Response } from "express";
import { isDesktopMode } from "./desktopMode";

/** Apply transport and content-sniffing protections without imposing a CSP that
 * could break the platform's OAuth redirects or externally hosted runtime assets.
 * A deployment-specific CSP must be verified against the real asset origins.
 */
export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (isDesktopMode()) {
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store");
    next();
    return;
  }
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000");
  }
  next();
}
