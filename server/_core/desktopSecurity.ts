import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const TOKEN_HEADER = "x-calculatjsp-session";
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

export function isValidDesktopSessionToken(candidate: unknown, expected: unknown): boolean {
  if (typeof candidate !== "string" || typeof expected !== "string") return false;
  if (!TOKEN_PATTERN.test(candidate) || !TOKEN_PATTERN.test(expected)) return false;
  const candidateBytes = Buffer.from(candidate, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  return candidateBytes.length === expectedBytes.length && timingSafeEqual(candidateBytes, expectedBytes);
}

export function requireDesktopSession(req: Request, res: Response, next: NextFunction): void {
  if (process.env.CALCULATJSP_DESKTOP !== "1") {
    next();
    return;
  }

  if (!isValidDesktopSessionToken(req.get(TOKEN_HEADER), process.env.CALCULATJSP_SESSION_TOKEN)) {
    res.status(403).json({ error: "Acesso local não autorizado." });
    return;
  }

  next();
}
