# 归档目录索引

> 这里的文件**不再是当前规格**，但多数仍然有用。按用途分组，标出「现在该不该读」。
>
> 上层入口见 [`../../DOCUMENTATION_INDEX.md`](../../DOCUMENTATION_INDEX.md)。

---

## 🥇 学习材料（对"没深度参与过这套代码"的人最有价值）

| 文件 | 行数 | 说明 | 建议 |
|---|---|---|---|
| `stage1-stage2-code-reading-guide.zh-CN.md` | 2,071 | 控制面源码精读指南：逐层拆 RuntimeCapabilityProfile → HarnessInstance → RunAttempt，**每节末尾有「读完检查」** | **首选**。按节读，读完能答上检查题再往下 |
| `stage1-stage2-control-plane-learning-notes.zh-CN.md` | 248 | 上面那份的配套笔记 | 配合着读 |
| `complete-project-detail-course.zh-CN.md` | 3,473 | 项目完整详解课程 | 第二阶段再读 |
| `harness-architecture-explainer.zh-CN.html` | — | 架构讲解（交互式） | 建立整体图景 |
| `real-agent-harness-architecture-atlas.zh-CN.html` | — | 真实 Agent Harness 架构图谱 | 同上 |
| `multi-user-agent-harness-atlas.zh-CN.html` | — | 多用户 Harness 图谱 | 同上 |
| `agent-system-three-plane-atlas.zh-CN.html` | — | 三平面（控制/执行/数据）图鉴 | 同上 |
| `harness-foundations-interactive.zh-CN.html` | — | 基础概念交互讲解 | 入门 |
| `agent-harness-engineering-foundations.zh-CN.html` | — | 工程基础 | 入门 |
| `harness-concepts-print.zh-CN.pdf` | — | 概念讲解，可打印 | 随时翻 |
| `repository-course.zh-CN.html` | 353 | 仓库导览 | 第一次读代码前看 |
| `current-harness-system-review.zh-CN.html` | — | 系统现状评审 | 了解历史决策 |

---

## 🎤 面试相关

| 文件 | 行数 | 说明 |
|---|---|---|
| `interview-project-roadmap.zh-CN.md` | 177 | 面试导向的项目路线图 |
| `interview-demo-runbook.zh-CN.md` | 134 | 演示手册（面试时怎么跑给人看） |

> 注意：这两份写于重构之前。现在能演示的是 `bun run demo:day7`（baseline）和
> `cd platform && bun run demo`（重构部分），以实际能跑的为准。

---

## 📐 历史 ADR（0001–0009）

| 文件 | 主题 |
|---|---|
| `adr/0001` | 用 Pi 作为 agent runtime |
| `adr/0002` | 移除旧 agent 原型 |
| `adr/0003` | 带守卫的 agentic 资源调度 |
| `adr/0004` | 多租户作为一等边界 |
| `adr/0005` | 可替换模型 + 可扩展 vLLM |
| `adr/0006` | MVP 收窄到恢复与资源准入 |
| `adr/0007` | 演进为异构 Harness 控制面 |
| `adr/0008` | 聚焦单机多用户面试项目 |
| `adr/0009` | 多用户 Agent 任务服务 |

**为什么归档**：这些是现有实现（baseline）的设计决策记录，已经被 `docs/platform-boundary.md` 的
当前结论取代。要理解"为什么长成这样"时再读，不要当成现行约束。

**当前有效的 ADR 在 [`../../platform/docs/decisions/`](../../platform/docs/decisions/)**（ADR-001…005）。

---

## 🗺️ 计划与路线图（多已作废）

`heterogeneous-harness-control-plane-roadmap.zh-CN.md`、`multi-user-agent-task-service-roadmap.zh-CN.md`、
`harness-implementation-plan.zh-CN.md`、`ONE_WEEK_HARNESS_MVP_GUIDE.zh-CN.md`、`stage0-mvp-baseline.zh-CN.md`、
`agentic-rl-project-plan.zh-CN.md`

**现状**：阶段计划以 `platform/docs/decisions/ADR-*.md` 为准；需求以根目录 `SPEC.md` 为准。
这些文档只用于追溯"当初怎么想的"。

---

## 🖥️ 服务器与运行手册（部分仍有效）

`linux-server-deployment-runbook.zh-CN.md`、`a6000-server-preparation.zh-CN.md`、
`gpu-completion-runbook.zh-CN.md`、`day7-a6000-baseline-runbook.zh-CN.md`、
`sandbox-runtime-benchmark-runbook.zh-CN.md`

**现状**：现行部署以 `docs/deployment-single-node-systemd.zh-CN.md` 为准。
涉及具体机器（A6000 / GPU / 共享 IP）的部分可能已过期，动手前核对。

---

## 🔬 调研与评估

`sandbox-isolation-evaluation.zh-CN.md`、`google-ax-deep-analysis.zh-CN.md`、
`multi-user-agent-management-research.zh-CN.md`、`paperclip-code-reference-for-heterogeneous-harness.zh-CN.md`

**现状**：结论多已并入根目录 `AGENT_SANDBOX_ECOSYSTEM.md`（10+ 沙箱方案对比）。
要引用具体事实时回查原文。

---

## 📜 实施日志

`implementation-log/2026-08-p0-user-sandbox.zh-CN.md`

最早的 P0 实施记录，仅作历史。

---

## 修改政策

**只读。** 不要为了"看起来干净"删除这里的文件——它们是现有实现的设计来路，
也是重构时判断"这个方案当初为什么被否"的唯一依据。

需要新增归档内容时，放到对应分组下，并在本文件加一行。
