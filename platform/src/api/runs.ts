import type { Database } from "bun:sqlite";
import { authenticateBearerToken } from "../auth/service.ts";
import { RunError, isTerminal, type RunStatus } from "../models/run.ts";
import {
  decideAdmission,
  type AdmissionPolicy,
  type AdmissionSnapshot,
} from "../runs/admission.ts";
import {
  admissionSnapshot,
  cancelQueuedRun,
  createRun,
  getRunForUser,
  listEvents,
  listRunsForUser,
  appendEvent,
} from "../runs/store.ts";
import type { RunRunner } from "../runs/runner.ts";

/** 估算一个 Run 的平均执行时间，用于 Retry-After。压测后用实测值替换。 */
export const ESTIMATED_RUN_MS = 200;

/**
 * Retry-After 的取值必须诚实：它是"再试一次大概多久有意义"，
 * 不是"我保证这么久之后一定有槽位"。所以按排队波次估算并夹到 [1s, 60s]。
 */
export function estimateRetryAfterMs(
  snapshot: AdmissionSnapshot,
  policy: AdmissionPolicy,
): number {
  const slots = Math.max(1, policy.maxRunningGlobal);
  const wavesAhead = Math.ceil((snapshot.globalQueued + 1) / slots);
  const estimate = wavesAhead * ESTIMATED_RUN_MS;
  return Math.min(Math.max(estimate, 1_000), 60_000);
}

function jsonResponse(
  payload: unknown,
  status: number = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

async function readJsonObject(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new RunError("INVALID_INPUT", "Request body must be valid JSON", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new RunError("INVALID_INPUT", "Request body must be a JSON object", 400);
  }
  return body as Record<string, unknown>;
}

export async function handleRunRoutes(
  db: Database,
  req: Request,
  url: URL,
  now: () => number,
  runner: RunRunner,
  policy: AdmissionPolicy,
): Promise<Response | null> {
  // POST /runs —— 提交任务
  if (req.method === "POST" && url.pathname === "/runs") {
    // 鉴权先于解析 body：未认证的请求不应该让服务端做任何工作，也不该看到参数校验差异。
    const auth = authenticateBearerToken(db, req.headers.get("authorization"), now());
    const body = await readJsonObject(req);
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (prompt === "") {
      throw new RunError("INVALID_INPUT", "prompt is required", 400);
    }

    const snapshot = admissionSnapshot(db, auth.userId);
    const decision = decideAdmission(
      snapshot,
      policy,
      estimateRetryAfterMs(snapshot, policy),
    );

    if (decision.kind === "reject") {
      // 429 + Retry-After：拒绝是"干净的"——不建 Run、不写库、不留半成品状态。
      return jsonResponse(
        {
          error: {
            code: decision.reason,
            message: "Too many runs; retry later",
            retryAfterMs: decision.retryAfterMs,
          },
        },
        429,
        { "retry-after": String(Math.ceil(decision.retryAfterMs / 1000)) },
      );
    }

    const run = createRun(
      db,
      { userId: auth.userId, prompt, waitReason: decision.waitReason },
      now(),
    );
    appendEvent(
      db,
      { runId: run.id, attemptId: null, type: "accepted", payload: { waitReason: run.waitReason } },
      now(),
    );

    // 提交即尝试推进，不必等定时器；后续推进由执行器结束时触发。
    void runner.tick();
    return jsonResponse({ run }, 202, { location: `/runs/${run.id}` });
  }

  // GET /runs —— 只列自己的
  if (req.method === "GET" && url.pathname === "/runs") {
    const auth = authenticateBearerToken(db, req.headers.get("authorization"), now());
    const limit = Number(url.searchParams.get("limit") ?? 50);
    const runs = listRunsForUser(
      db,
      auth.userId,
      Number.isFinite(limit) ? limit : 50,
    );
    return jsonResponse({ runs }, 200);
  }

  const runMatch = url.pathname.match(/^\/runs\/([^/]+)$/);
  if (runMatch && req.method === "GET") {
    const auth = authenticateBearerToken(db, req.headers.get("authorization"), now());
    const runId = decodeURIComponent(runMatch[1] ?? "");
    const run = getRunForUser(db, auth.userId, runId);
    if (!run) throw new RunError("RUN_NOT_FOUND", "Run not found", 404);
    return jsonResponse({ run, events: listEvents(db, run.id) }, 200);
  }

  const cancelMatch = url.pathname.match(/^\/runs\/([^/]+)\/cancel$/);
  if (cancelMatch && req.method === "POST") {
    const auth = authenticateBearerToken(db, req.headers.get("authorization"), now());
    const runId = decodeURIComponent(cancelMatch[1] ?? "");
    const run = getRunForUser(db, auth.userId, runId);
    if (!run) throw new RunError("RUN_NOT_FOUND", "Run not found", 404);
    if (isTerminal(run.status)) {
      throw new RunError("RUN_ALREADY_TERMINAL", `Run is already ${run.status}`, 409);
    }

    // REC-03：区分"收到取消请求"与"已经停下来"。
    // queued 的取消是同步生效的；running 的取消只是登记，执行器在下一个步边界响应，
    // 因此这里回 202 而不是 200 —— 回 200 等于谎报"已停止"。
    if (cancelQueuedRun(db, run.id, now())) {
      appendEvent(
        db,
        { runId: run.id, attemptId: null, type: "cancelled", payload: { phase: "queued" } },
        now(),
      );
      return jsonResponse({ run: getRunForUser(db, auth.userId, run.id), phase: "stopped" }, 200);
    }

    runner.requestCancel(run.id);
    appendEvent(
      db,
      { runId: run.id, attemptId: null, type: "cancel_requested", payload: {} },
      now(),
    );
    return jsonResponse({ run, phase: "requested" }, 202);
  }

  return null;
}

export type { RunStatus };
