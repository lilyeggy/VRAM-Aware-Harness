import type { WaitReason } from "../models/run.ts";

/**
 * 准入策略。四个上限是显式配置，不是硬编码常量：
 * 面试里被问"这套参数怎么来的"，答案必须是"压测调出来的，脚本在 scripts/bench-admission.ts"。
 */
export interface AdmissionPolicy {
  /** 全局同时执行的 Run 上限（第一版等价于"可用的执行槽位"）。 */
  readonly maxRunningGlobal: number;
  /** 单个用户同时执行的 Run 上限，防止一个用户打满全局槽位（SCH-02）。 */
  readonly maxRunningPerUser: number;
  /** 全局排队上限；超出即拒绝，不无限排队（SCH-05 的"等待边界"）。 */
  readonly maxQueuedGlobal: number;
  /** 单用户排队上限，先于全局检查生效。 */
  readonly maxQueuedPerUser: number;
}

export const DEFAULT_ADMISSION_POLICY: AdmissionPolicy = {
  maxRunningGlobal: 4,
  maxRunningPerUser: 2,
  maxQueuedGlobal: 16,
  maxQueuedPerUser: 6,
};

export interface AdmissionSnapshot {
  readonly globalRunning: number;
  readonly globalQueued: number;
  readonly userRunning: number;
  readonly userQueued: number;
}

export type AdmissionRejectReason = "USER_QUEUE_FULL" | "GLOBAL_QUEUE_FULL";

export type AdmissionDecision =
  /** 接单：已持久化，进入队列。waitReason 只是"当前为什么还没跑"的解释，不是拒绝。 */
  | { readonly kind: "admit"; readonly waitReason: WaitReason }
  /** 拒绝：不创建 Run，返回 429 + Retry-After。 */
  | {
      readonly kind: "reject";
      readonly reason: AdmissionRejectReason;
      readonly retryAfterMs: number;
    };

/**
 * [核心语义 — 请逐行过一遍]
 *
 * 这个函数的唯一职责是回答"接不接"，并且必须做到：同样的输入永远得到同样的输出，
 * 不读时钟、不读随机数、不查库。副作用（写库、开执行）全部在调用方。
 *
 * 检查顺序是刻意的：先看用户自己的排队上限，再看全局。
 * 反过来的话，一个用户狂刷就能把全局队列占满，其他用户直接 429 —— 那是 SCH-02 禁止的。
 */
export function decideAdmission(
  snapshot: AdmissionSnapshot,
  policy: AdmissionPolicy,
  retryAfterMs: number,
): AdmissionDecision {
  if (snapshot.userQueued >= policy.maxQueuedPerUser) {
    return { kind: "reject", reason: "USER_QUEUE_FULL", retryAfterMs };
  }
  if (snapshot.globalQueued >= policy.maxQueuedGlobal) {
    return { kind: "reject", reason: "GLOBAL_QUEUE_FULL", retryAfterMs };
  }

  // 接单，但如实告诉调用方在等什么。这里不预测"多久能跑"——
  // 时间预测放在 Retry-After 里，状态字段只描述原因。
  if (snapshot.userRunning >= policy.maxRunningPerUser) {
    return { kind: "admit", waitReason: "USER_CONCURRENCY" };
  }
  if (snapshot.globalRunning >= policy.maxRunningGlobal) {
    return { kind: "admit", waitReason: "GLOBAL_CONCURRENCY" };
  }
  return { kind: "admit", waitReason: null };
}
