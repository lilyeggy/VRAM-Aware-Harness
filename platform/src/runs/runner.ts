import type { Database } from "bun:sqlite";
import {
  DEFAULT_ADMISSION_POLICY,
  type AdmissionPolicy,
} from "./admission.ts";
import {
  appendEvent,
  admissionSnapshot,
  finishRun,
  listQueuedRuns,
  startRun,
} from "./store.ts";
import { isTerminal, type RunRecord } from "../models/run.ts";

/** 从 prompt 里解析确定性执行时长，供压测控制。缺省 200ms。 */
export function parseDurationMs(prompt: string): number {
  const match = /sleep:(\d+)/.exec(prompt);
  if (!match) return 200;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 60_000) : 200;
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export interface RunnerOptions {
  readonly now?: () => number;
  readonly policy?: AdmissionPolicy;
  /** 执行步数：每一步之间检查取消。默认 2 步。 */
  readonly steps?: number;
}

/**
 * 单进程调度器 + 确定性执行器。
 *
 * 明确的边界（面试时要主动说）：
 * - 执行器是确定性的，不接模型、不接 VM，只按 prompt 里的 sleep:<ms> 睡够时间。
 *   它证明的是"调度与准入这套机制"，不能用来主张 Harness 或 VM 能力（SPEC §7.8）。
 * - 没有持久化队列：崩溃后 queued 的 Run 仍在库里，重启后可以继续被调度，
 *   但"当前正在执行的 Run 崩在哪里"没有恢复逻辑（REC 的后续链路）。
 */
export class RunRunner {
  private readonly db: Database;
  private readonly now: () => number;
  private readonly policy: AdmissionPolicy;
  private readonly steps: number;

  private timer: ReturnType<typeof setInterval> | null = null;
  private ticking = false;
  private stopped = false;
  private readonly inFlight = new Set<string>();
  private readonly cancelRequested = new Set<string>();

  constructor(db: Database, options: RunnerOptions = {}) {
    this.db = db;
    this.now = options.now ?? (() => Date.now());
    this.policy = options.policy ?? DEFAULT_ADMISSION_POLICY;
    this.steps = options.steps ?? 2;
  }

  start(intervalMs: number = 25): void {
    if (this.timer || this.stopped) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, intervalMs);
  }

  /**
   * 停止接受新的调度。注意 stop() 不打断已在执行的 Run——
   * 这是刻意与"取消"区分开的：进程退出不等于任务被取消（REC-03）。
   */
  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** 等所有在途执行落到终态；超时返回 false（测试与压测收尾用）。 */
  async waitIdle(timeoutMs: number = 5_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (this.inFlight.size > 0) {
      if (Date.now() > deadline) return false;
      await sleep(5);
    }
    return true;
  }

  /** 只在内存里记一笔；执行器在下一个步边界检查它。 */
  requestCancel(runId: string): void {
    this.cancelRequested.add(runId);
  }

  isCancelRequested(runId: string): boolean {
    return this.cancelRequested.has(runId);
  }

  get runningCount(): number {
    return this.inFlight.size;
  }

  /**
   * 一轮调度：把能干活的槽位填满。
   * ticking 守卫防止上一轮还没返回时下一轮重入，否则同一个 queued Run 可能被开两次
   * （即使 startRun 的条件更新能挡住，也会浪费一次事务）。
   */
  async tick(): Promise<void> {
    if (this.stopped || this.ticking) return;
    this.ticking = true;
    try {
      while (this.inFlight.size < this.policy.maxRunningGlobal) {
        // 每次重新取有序候选：上一轮 launch 已经改变了 running 计数，
        // 用旧列表判断会让同一个人被连续放行，破坏公平顺序。
        const candidates = listQueuedRuns(this.db, 50);
        let launched = false;

        for (const run of candidates) {
          if (this.inFlight.has(run.id)) continue;
          const snapshot = admissionSnapshot(this.db, run.userId);
          if (snapshot.userRunning >= this.policy.maxRunningPerUser) continue;
          this.launch(run);
          launched = true;
          break;
        }

        if (!launched) break;
      }
    } finally {
      this.ticking = false;
    }
  }

  private launch(run: RunRecord): void {
    let started: { attemptId: string; attemptNo: number };
    try {
      started = startRun(this.db, run.id, this.now());
    } catch {
      // 被其他轮次抢先启动；跳过即可。
      return;
    }

    this.inFlight.add(run.id);
    void this.execute(run, started.attemptId)
      .catch(() => {
        // 执行异常必须在库里留痕，不能静默丢弃。
        try {
          finishRun(
            this.db,
            {
              runId: run.id,
              attemptId: started.attemptId,
              status: "failed",
              errorMessage: "executor crash",
            },
            this.now(),
          );
        } catch {
          /* 库也坏了：此时只能靠进程日志，不假装成功 */
        }
      })
      .finally(() => {
        this.inFlight.delete(run.id);
        this.cancelRequested.delete(run.id);
        // 事件驱动地继续填槽：一个 Run 结束就让下一个排队者开跑。
        // 不依赖定时轮询，压测里的等待时间才不会被一个 tick 间隔污染。
        void this.tick();
      });
  }

  private async execute(run: RunRecord, attemptId: string): Promise<void> {
    appendEvent(
      this.db,
      { runId: run.id, attemptId, type: "attempt_started", payload: { attemptId } },
      this.now(),
    );

    const durationMs = parseDurationMs(run.prompt);
    const stepMs = Math.max(1, Math.floor(durationMs / this.steps));

    for (let step = 1; step <= this.steps; step++) {
      // 取消检查放在步边界：正在执行的这一步不打断（无抢占），只阻止下一步。
      if (this.isCancelRequested(run.id)) {
        appendEvent(
          this.db,
          { runId: run.id, attemptId, type: "cancelled", payload: { afterStep: step - 1 } },
          this.now(),
        );
        finishRun(
          this.db,
          { runId: run.id, attemptId, status: "cancelled", errorMessage: null },
          this.now(),
        );
        return;
      }

      await sleep(stepMs);
      appendEvent(
        this.db,
        { runId: run.id, attemptId, type: "step_completed", payload: { step } },
        this.now(),
      );
    }

    appendEvent(
      this.db,
      { runId: run.id, attemptId, type: "completed", payload: { durationMs } },
      this.now(),
    );
    finishRun(
      this.db,
      { runId: run.id, attemptId, status: "completed", errorMessage: null },
      this.now(),
    );
  }

  /** 压测与测试用：一直推进到没有 queued/running 的 Run，或超过 deadline。 */
  async drain(timeoutMs: number = 30_000): Promise<boolean> {
    this.stopped = false;
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      await this.tick();
      const busy = this.db
        .query<{ n: number }, []>(
          "SELECT COUNT(*) AS n FROM runs WHERE status IN ('queued', 'running')",
        )
        .get()!.n;

      // inFlight 还要等，因为 finishRun 是在 execute 里写的。
      if (busy === 0 && this.inFlight.size === 0) return true;
      if (Date.now() > deadline) return false;
      await sleep(5);
    }
  }

  /** 测试辅助：等到某个 Run 进入终态。 */
  async waitForTerminal(runId: string, timeoutMs: number = 5_000): Promise<RunRecord> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const row = this.db
        .query<
          {
            id: string;
            user_id: string;
            session_id: string;
            workspace_id: string | null;
            prompt: string;
            status: RunRecord["status"];
            wait_reason: RunRecord["waitReason"];
            error_message: string | null;
            created_at: number;
            updated_at: number;
          },
          [string]
        >(
          "SELECT id, user_id, session_id, workspace_id, prompt, status, wait_reason, error_message, created_at, updated_at FROM runs WHERE id = ?",
        )
        .get(runId);
      if (row && isTerminal(row.status)) {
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
      if (Date.now() > deadline) {
        throw new Error(`run ${runId} did not reach a terminal state in ${timeoutMs}ms`);
      }
      await sleep(5);
    }
  }
}
