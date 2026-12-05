/**
 * 测试层级 T0–T4 —— 把 AGENTS.md §4 的表格从散文变成类型。
 *
 * 原表格是纯文字，靠人记。现在它是代码：新增层级必须改这里，
 * 守卫会拒绝任何未在此登记的层级标签。
 */

export const TEST_TIERS = {
  T0: {
    name: "单元模拟",
    definition: "纯逻辑，依赖全部为假实现",
    allows: ["model", "vm", "process", "sqlite", "http"],
  },
  T1: {
    name: "真实平台",
    definition: "真实进程、真实 SQLite、真实 HTTP；执行器为确定性脚本或假模型",
    allows: ["model", "vm"],
  },
  T2: {
    name: "真实 Harness",
    definition: "真实引擎（Pi）+ 真实模型服务",
    allows: ["vm"],
  },
  T3: {
    name: "真实 VM",
    definition: "Linux 宿主 + Firecracker microVM，工具在 VM 内执行",
    allows: ["model"],
  },
  T4: {
    name: "评测",
    definition: "按 SPEC §7 全量运行（含对照）",
    allows: [],
  },
} as const;

export type TestTier = keyof typeof TEST_TIERS;

export const TEST_TIER_KEYS = Object.keys(TEST_TIERS) as TestTier[];

/**
 * SPEC §7.8 的不可互替约束，写成可检查的数据：
 * 低层级证据不得用于支撑这些类别的结论。
 */
export const TIER_CLAIM_FORBIDDEN: Record<string, TestTier[]> = {
  isolation: ["T0"],
  vm_lifecycle: ["T0"],
  harness_integration: ["T0"],
  agent_task_effect: ["T0", "T1"],
};

export function tierSupports(tier: TestTier, claim: string): boolean {
  const forbidden = TIER_CLAIM_FORBIDDEN[claim];
  if (!forbidden) return true;
  return !forbidden.includes(tier);
}
