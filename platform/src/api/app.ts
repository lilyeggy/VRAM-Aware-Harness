import type { Database } from "bun:sqlite";
import { AuthError } from "../models/user.ts";
import { RunError } from "../models/run.ts";
import { handleAuthRoutes } from "./auth.ts";
import { handleRunRoutes } from "./runs.ts";
import { DEFAULT_ADMISSION_POLICY, type AdmissionPolicy } from "../runs/admission.ts";
import { RunRunner } from "../runs/runner.ts";

export interface AppOptions {
  readonly now?: () => number;
  readonly policy?: AdmissionPolicy;
  /** 测试可以注入自己的 runner（例如控制 tick 时机）；不传则内部创建一个。 */
  readonly runner?: RunRunner;
}

export interface App {
  readonly handler: (req: Request) => Promise<Response>;
  readonly runner: RunRunner;
  readonly policy: AdmissionPolicy;
}

export function createApp(db: Database, options: AppOptions = {}): App {
  const now = options.now ?? (() => Date.now());
  const policy = options.policy ?? DEFAULT_ADMISSION_POLICY;
  const runner = options.runner ?? new RunRunner(db, { now, policy });

  const handler = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);

    try {
      if (req.method === "GET" && url.pathname === "/health") {
        return Response.json({ status: "ok" }, { status: 200 });
      }

      if (url.pathname.startsWith("/auth/")) {
        const res = await handleAuthRoutes(db, req, url, now);
        if (res) return res;
      }

      if (url.pathname.startsWith("/runs")) {
        const res = await handleRunRoutes(db, req, url, now, runner, policy);
        if (res) return res;
      }

      return Response.json(
        { error: { code: "NOT_FOUND", message: "Route not found" } },
        { status: 404 },
      );
    } catch (err) {
      // 两类领域错误各自映射到 HTTP；未捕获异常一律 500 且不外泄内部细节。
      if (err instanceof AuthError) {
        return Response.json(
          { error: { code: err.code, message: err.message } },
          { status: err.httpStatus },
        );
      }
      if (err instanceof RunError) {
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

  return { handler, runner, policy };
}

/** 兼容既有测试的入口：只要 handler。 */
export function createAppHandler(
  db: Database,
  options: AppOptions = {},
): (req: Request) => Promise<Response> {
  return createApp(db, options).handler;
}
