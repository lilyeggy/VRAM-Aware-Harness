import type { Database } from "bun:sqlite";
import type { AdmissionSnapshot } from "./admission.ts";
import {
  RunError,
  type RunEvent,
  type RunRecord,
  type RunStatus,
  type WaitReason,
} from "../models/run.ts";

interface RunRow {
  readonly id: string;
  readonly user_id: string;
  readonly session_id: string;
  readonly workspace_id: string | null;
  readonly prompt: string;
  readonly status: RunStatus;
  readonly wait_reason: WaitReason;
  readonly error_message: string | null;
  readonly created_at: number;
  readonly updated_at: number;
}

function toRun(row: RunRow): RunRecord {
  return {
    id: row.id,
    userId: row.user_id,
    sessionId: row.session_id,
    workspaceId: row.workspace_id,
    prompt: row.prompt,
    status: row.status,
    waitReason: row.wait_reason,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const RUN_COLUMNS = `id, user_id, session_id, workspace_id, prompt, status, wait_reason, error_message, created_at, updated_at`;

/**
 * Run 必须挂在 Session 上（SPEC §4）。第一版没有 Session 管理接口，
 * 所以每个用户隐式有一个名为 "default" 的 Session —— 这是产品语义的占位，
 * 不是"Session 已实现"。Phase 2 接入 Harness 时才真正有并发 Session 映射。
 */
export function ensureDefaultSession(
  db: Database,
  userId: string,
  now: number,
): string {
  const existing = db
    .query<{ id: string }, [string, string]>(
      "SELECT id FROM sessions WHERE user_id = ? AND title = ? LIMIT 1",
    )
    .get(userId, "default");
  if (existing) return existing.id;

  const id = `ses_${crypto.randomUUID()}`;
  db.run(
    "INSERT INTO sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    [id, userId, "default", now, now],
  );
  return id;
}

export function createRun(
  db: Database,
  input: {
    readonly userId: string;
    readonly prompt: string;
    readonly workspaceId?: string | null;
    readonly waitReason: WaitReason;
  },
  now: number,
): RunRecord {
  const sessionId = ensureDefaultSession(db, input.userId, now);
  const run: RunRow = {
    id: `run_${crypto.randomUUID()}`,
    user_id: input.userId,
    session_id: sessionId,
    workspace_id: input.workspaceId ?? null,
    prompt: input.prompt,
    status: "queued",
    wait_reason: input.waitReason,
    error_message: null,
    created_at: now,
    updated_at: now,
  };

  db.run(
    `INSERT INTO runs (${RUN_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      run.id,
      run.user_id,
      run.session_id,
      run.workspace_id,
      run.prompt,
      run.status,
      run.wait_reason,
      run.error_message,
      run.created_at,
      run.updated_at,
    ],
  );

  return toRun(run);
}

export function getRunForUser(
  db: Database,
  userId: string,
  runId: string,
): RunRecord | null {
  // 归属检查写进查询条件：跨用户查询返回"不存在"，而不是"没权限"（同 revokeToken 的理由）。
  const row = db
    .query<RunRow, [string, string]>(
      `SELECT ${RUN_COLUMNS} FROM runs WHERE id = ? AND user_id = ?`,
    )
    .get(runId, userId);
  return row ? toRun(row) : null;
}

export function listRunsForUser(
  db: Database,
  userId: string,
  limit: number = 50,
): RunRecord[] {
  return db
    .query<RunRow, [string, number]>(
      `SELECT ${RUN_COLUMNS} FROM runs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
    )
    .all(userId, Math.min(Math.max(limit, 1), 200))
    .map(toRun);
}

function countRuns(db: Database, status: RunStatus, userId?: string): number {
  const row = userId
    ? db
        .query<{ n: number }, [string, string]>(
          "SELECT COUNT(*) AS n FROM runs WHERE status = ? AND user_id = ?",
        )
        .get(status, userId)
    : db
        .query<{ n: number }, [string]>(
          "SELECT COUNT(*) AS n FROM runs WHERE status = ?",
        )
        .get(status);
  return row?.n ?? 0;
}

export function admissionSnapshot(
  db: Database,
  userId: string,
): AdmissionSnapshot {
  return {
    globalRunning: countRuns(db, "running"),
    globalQueued: countRuns(db, "queued"),
    userRunning: countRuns(db, "running", userId),
    userQueued: countRuns(db, "queued", userId),
  };
}

/**
 * 选出下一个该开跑的 Run。
 *
 * [核心语义 — 请逐行过一遍]
 * 排序规则 = 该用户当前 running 数升序，再按提交时间升序。
 * 效果：谁在跑的少谁优先。一个用户压 100 个任务时，另一个用户刚提交的任务不会被饿死。
 * 这不是"公平"的严格定义（SPEC 说公平性相对于声明策略），而是 SCH-02 要求的最小可证公平：
 * 单个用户无法通过刷请求让他人排队时间无界增长。
 */
export function pickNextQueuedRun(db: Database): RunRecord | null {
  return listQueuedRuns(db, 1)[0] ?? null;
}

/**
 * 按公平顺序列出排队中的 Run（最多 limit 条）。
 *
 * [核心语义 — 请逐行过一遍]
 * 排序 = 该用户当前 running 数升序，再按提交时间升序。
 * 效果：谁在跑的少谁优先。一个用户压 100 个任务时，另一个用户刚提交的任务不会被饿死。
 * 调度器拿到这个有序列表后，逐个检查"该用户是否已达并发上限"，跳过已满的用户。
 *
 * 注意 user_running 必须出现在 SELECT 里：SQLite 允许 ORDER BY 别名，
 * 但不允许直接 ORDER BY 一个未在 SELECT 中出现的聚合子查询。
 */
export function listQueuedRuns(db: Database, limit: number): RunRecord[] {
  return db
    .query<RunRow, [number]>(
      `SELECT ${RUN_COLUMNS},
              (SELECT COUNT(*) FROM runs r2
                WHERE r2.user_id = runs.user_id AND r2.status = 'running') AS user_running
       FROM runs
       WHERE status = 'queued'
       ORDER BY user_running ASC, created_at ASC
       LIMIT ?`,
    )
    .all(limit)
    .map(toRun);
}

/** queued -> running，同时开一条 Attempt。返回 attemptId。 */
export function startRun(
  db: Database,
  runId: string,
  now: number,
): { attemptId: string; attemptNo: number } {
  return db.transaction(() => {
    const updated = db.run(
      "UPDATE runs SET status = 'running', wait_reason = NULL, updated_at = ? WHERE id = ? AND status = 'queued'",
      [now, runId],
    );
    // 条件更新失败 = 被别的调度轮抢走了，不是错误，返回 null 让调用方跳过。
    if (updated.changes === 0) {
      throw new RunError("INVALID_INPUT", "Run is no longer queued", 409);
    }

    const nextNo = db
      .query<{ n: number }, [string]>(
        "SELECT COALESCE(MAX(attempt_no), 0) + 1 AS n FROM attempts WHERE run_id = ?",
      )
      .get(runId)!.n;
    const attemptId = `att_${crypto.randomUUID()}`;
    db.run(
      "INSERT INTO attempts (id, run_id, attempt_no, status, started_at) VALUES (?, ?, ?, 'running', ?)",
      [attemptId, runId, nextNo, now],
    );
    return { attemptId, attemptNo: nextNo };
  })();
}

export function finishRun(
  db: Database,
  input: {
    readonly runId: string;
    readonly attemptId: string;
    readonly status: "completed" | "failed" | "cancelled";
    readonly errorMessage?: string | null;
  },
  now: number,
): void {
  db.transaction(() => {
    db.run(
      "UPDATE runs SET status = ?, error_message = ?, updated_at = ? WHERE id = ? AND status IN ('queued', 'running')",
      [input.status, input.errorMessage ?? null, now, input.runId],
    );
    db.run(
      "UPDATE attempts SET status = ?, finished_at = ?, error_message = ? WHERE id = ?",
      [input.status, now, input.errorMessage ?? null, input.attemptId],
    );
  })();
}

export function cancelQueuedRun(
  db: Database,
  runId: string,
  now: number,
): boolean {
  const res = db.run(
    "UPDATE runs SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'queued'",
    [now, runId],
  );
  return res.changes > 0;
}

/**
 * 追加一条事件。seq 由服务端分配，调用方不能指定 ——
 * 否则 (run_id, seq) 的唯一约束会被调用方用来"覆盖"既有事件，审计链就断了。
 */
export function appendEvent(
  db: Database,
  input: {
    readonly runId: string;
    readonly attemptId: string | null;
    readonly type: string;
    readonly payload: unknown;
  },
  now: number,
): number {
  const seq = db
    .query<{ n: number }, [string]>(
      "SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM run_events WHERE run_id = ?",
    )
    .get(input.runId)!.n;

  db.run(
    "INSERT INTO run_events (run_id, attempt_id, seq, type, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [
      input.runId,
      input.attemptId,
      seq,
      input.type,
      JSON.stringify(input.payload ?? null),
      now,
    ],
  );
  return seq;
}

export function listEvents(
  db: Database,
  runId: string,
): RunEvent[] {
  return db
    .query<
      { seq: number; type: string; payload_json: string; created_at: number },
      [string]
    >(
      "SELECT seq, type, payload_json, created_at FROM run_events WHERE run_id = ? ORDER BY seq ASC",
    )
    .all(runId)
    .map((row) => ({
      seq: row.seq,
      type: row.type,
      payload: JSON.parse(row.payload_json),
      createdAt: row.created_at,
    }));
}
