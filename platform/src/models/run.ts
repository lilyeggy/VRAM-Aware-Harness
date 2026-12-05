export type RunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

/** 为什么这个 Run 还没开始跑。null 表示"立刻就能跑，只是调度器还没轮到"。 */
export type WaitReason = "GLOBAL_CONCURRENCY" | "USER_CONCURRENCY" | null;

export interface RunRecord {
  readonly id: string;
  readonly userId: string;
  readonly sessionId: string;
  readonly workspaceId: string | null;
  readonly prompt: string;
  readonly status: RunStatus;
  readonly waitReason: WaitReason;
  readonly errorMessage: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface RunEvent {
  readonly seq: number;
  readonly type: string;
  readonly payload: unknown;
  readonly createdAt: number;
}

export type RunErrorCode =
  | "INVALID_INPUT"
  | "RUN_NOT_FOUND"
  | "RUN_ALREADY_TERMINAL"
  | "CANCEL_NOT_SUPPORTED";

export class RunError extends Error {
  readonly code: RunErrorCode;
  readonly httpStatus: number;

  constructor(code: RunErrorCode, message: string, httpStatus: number) {
    super(message);
    this.name = "RunError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/** 终态：一旦进入不可再迁移（REC-01 的持久化边界之外不再变更）。 */
export function isTerminal(status: RunStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}
