import type { Database } from "bun:sqlite";
import { AuthError } from "../models/user.ts";
import { handleAuthRoutes } from "./auth.ts";

export interface AppOptions {
  readonly now?: () => number;
}

export function createAppHandler(
  db: Database,
  options: AppOptions = {},
): (req: Request) => Promise<Response> {
  const now = options.now ?? (() => Date.now());

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);

    try {
      if (req.method === "GET" && url.pathname === "/health") {
        return Response.json({ status: "ok" }, { status: 200 });
      }

      if (url.pathname.startsWith("/auth/")) {
        const res = await handleAuthRoutes(db, req, url, now);
        if (res) return res;
      }

      return Response.json(
        { error: { code: "NOT_FOUND", message: "Route not found" } },
        { status: 404 },
      );
    } catch (err) {
      if (err instanceof AuthError) {
        return Response.json(
          { error: { code: err.code, message: err.message } },
          { status: err.httpStatus },
        );
      }
      return Response.json(
        { error: { code: "INTERNAL_ERROR", message: "Internal server error" } },
        { status: 500 },
      );
    }
  };
}
