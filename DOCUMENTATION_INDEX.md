# 文档索引

> 一页看清：这个仓库里有哪些文档、各自属于哪套系统、你该按什么顺序读、哪些能改。
>
> 最后更新：2026-12-05

---

## 0. 先说清楚：一个仓库，两套系统

| | **现有实现（baseline）** | **重构中的核心细节** |
|---|---|---|
| 代码 | 根目录 `src/`（2.5 万行）、`tests/`（2.3 万行）、`scripts/`（1.1 万行）、`guest/`、`web/` | `platform/`（约 0.36 万行） |
| 文档 | `docs/`（3,765 行）、`docs/archive/`（14,914 行） | `platform/docs/`（约 1,200 行） |
| 测试 | 154 个文件 / 717 条，`bun test ./tests` ≈ 18s | 21 条，`cd platform && bun test` |
| 状态 | 可运行、跑绿、有真机实测 | Phase 1 完成，Phase 2+ 未开始 |
| 可改性 | **只读**（含文档） | 可改 |

**术语对照**：`AGENTS.md` / `CLAUDE.md` 里说的「旧项目」= 本文档里的「现有实现（baseline）」= 根目录那套代码。三个词指同一件事。

> 为什么保留两套：现有实现是 AI 辅助生成的，量大但作者未深度参与；`platform/` 是按"先写失败测试、再实现、数字必须可复现"的纪律，
> 把核心细节重新推导一遍的成果。**现有实现是参考答案，不是废弃品。**

---

## 1. 30 秒版本

- 想跑起来看效果 → [`README.baseline.md`](README.baseline.md) 的「快速开始」
- 想搞懂核心细节 → 走下面**路径 A**
- 想继续重构 → 走**路径 C**，先读 [`platform/docs/decisions/`](platform/docs/decisions/)

---

## 2. 三条阅读路径

### 路径 A：我要能在面试里讲清楚（当前主要目标）

按这个顺序，每步都要能不看文档复述：

1. [`README.baseline.md`](README.baseline.md) — 这套系统只做哪四件事（准入/调度/隔离/溯源），每件事的**可证伪检验**是什么
2. [`docs/platform-boundary.md`](docs/platform-boundary.md) — 边界：什么属于平台、什么不属于，各 Phase 状态
3. [`docs/archive/stage1-stage2-code-reading-guide.zh-CN.md`](docs/archive/stage1-stage2-code-reading-guide.zh-CN.md) — **2,071 行源码精读指南**，每节末尾有「读完检查」，是目前最好的教材
4. [`docs/archive/stage1-stage2-control-plane-learning-notes.zh-CN.md`](docs/archive/stage1-stage2-control-plane-learning-notes.zh-CN.md) — 配套学习笔记
5. [`docs/task-admission-and-scheduling-strategy.zh-CN.md`](docs/task-admission-and-scheduling-strategy.zh-CN.md) — 准入与调度策略
6. [`platform/docs/implementation/2026-12-05.md`](platform/docs/implementation/2026-12-05.md) — 你重构出的那部分，含实测数字与「面试讲解」

### 路径 B：我要把这套系统跑起来

1. [`README.baseline.md`](README.baseline.md) — 快速开始、目录、env
2. [`docs/deployment-single-node-systemd.zh-CN.md`](docs/deployment-single-node-systemd.zh-CN.md) — 单机 systemd 部署
3. [`docs/upgrade-rollback-runbook.zh-CN.md`](docs/upgrade-rollback-runbook.zh-CN.md) — 升级与回滚
4. [`docs/tls-reverse-proxy.zh-CN.md`](docs/tls-reverse-proxy.zh-CN.md) — TLS 反代

### 路径 C：我要继续重构

1. [`AGENTS.md`](AGENTS.md) — 协作与验证规则（T0–T4 分层、完成证据标准）
2. [`platform/docs/decisions/`](platform/docs/decisions/) — ADR-001…005，含被否掉的替代方案
3. [`platform/docs/implementation/2026-12-05.md`](platform/docs/implementation/2026-12-05.md) — 最近一次交付
4. [`platform/docs/issues/2026-12-05.md`](platform/docs/issues/2026-12-05.md) — 最近一次踩坑
5. [`platform/START_NEW_CONVERSATION.md`](platform/START_NEW_CONVERSATION.md) — 开新对话时的启动提示词

---

## 3. 文档地图

### 根目录

| 文件 | 内容 | 谁能改 |
|---|---|---|
| [`README.md`](README.md) | 仓库总入口：两套系统概览、本项目实测数字 | 可以（注意下方修改政策） |
| [`README.baseline.md`](README.baseline.md) | 现有实现的原始说明（核心能力/快速开始/env） | 可以（历史存档，尽量不改） |
| [`SPEC.md`](SPEC.md) | 需求规格 v0.1，唯一需求来源 | **改需显式说明原因与影响** |
| [`AGENTS.md`](AGENTS.md) | 协作、验证、证据分级（T0–T4） | 重大修改需用户确认 |
| [`CLAUDE.md`](CLAUDE.md) | 会话协议 | 可以 |
| [`AGENT_SANDBOX_ECOSYSTEM.md`](AGENT_SANDBOX_ECOSYSTEM.md) | 沙箱方案全景调研（10+ 方案对比） | 可以 |

### 层 1：现有实现的规格与台账（`docs/`）— 只读

| 文件 | 行数 | 内容 |
|---|---|---|
| `microvm-live-validation.md` | 689 | 真机 KVM 验证报告（快照恢复 368ms vs 冷启动 2519ms、攻击烟测 37/37） |
| `deployment-single-node-systemd.zh-CN.md` | 544 | 单机部署手册（systemd + broker + jailer） |
| `microvm-implementation-plan.md` | 486 | microVM 实施计划 |
| `vm-startup-optimizations.zh-CN.md` | 405 | **启动优化持续台账**（热恢复 498→176→101.3ms、冷启动 1334→539ms） |
| `platform-boundary.md` | 391 | 平台边界、各 Phase 状态、真机分阶段耗时 |
| `vm-lifecycle-benchmark.zh-CN.md` | 179 | VM 生命周期基准 |
| `microvm-migration-explainer.md` | 175 | 迁移说明 |
| `task-admission-and-scheduling-strategy.zh-CN.md` | 146 | 准入与调度策略 |
| `full-coverage-report.zh-CN.md` | 144 | 全链路覆盖报告 |
| `agent-sandbox-architecture-and-gap-analysis.zh-CN.md` | 140 | 沙箱架构与差距分析 |
| `tls-reverse-proxy.zh-CN.md` | 129 | TLS 反代 |
| `agent-sandbox-landscape.zh-CN.md` | 123 | 竞品横向调研 |
| `production-full-flow-report.zh-CN.md` | 119 | 生产全流程报告 |
| `upgrade-rollback-runbook.zh-CN.md` | 95 | 升级与回滚手册 |

另有 HTML/SVG/PNG 架构图若干（`architecture-*.html`、`ui-preview-*.html`、`vm-visual/`）。

### 层 2：归档与学习材料（`docs/archive/`）— 只读

见 [`docs/archive/README.md`](docs/archive/README.md)。

其中最有价值的三份：

| 文件 | 行数 | 内容 |
|---|---|---|
| `stage1-stage2-code-reading-guide.zh-CN.md` | 2,071 | 控制面源码精读指南，逐层拆解，每节有「读完检查」 |
| `complete-project-detail-course.zh-CN.md` | 3,473 | 项目完整详解课程 |
| `interview-project-roadmap.zh-CN.md` / `interview-demo-runbook.zh-CN.md` | 177 / 134 | 面试路线图与演示手册 |

### 层 3：重构（`platform/docs/`）— 可改

| 文件 | 内容 |
|---|---|
| `decisions/ADR-001` | 底座选 AgentENV |
| `decisions/ADR-002` | SQLite 驱动与迁移 |
| `decisions/ADR-003` | 不透明令牌与密码哈希 |
| `decisions/ADR-004` | 计算/状态/存储分离，Checkpoint 绑定沙箱 |
| `decisions/ADR-005` | 准入控制、排队与调度公平性 |
| `implementation/YYYY-MM-DD.md` | 每条链路做成了什么、怎么证明 |
| `implementation/evidence/` | 原始输出 |
| `issues/YYYY-MM-DD.md` | 遇到了什么问题、怎么排掉的 |

---

## 4. 修改政策

**动文档之前先知道这件事**：`tests/deploy/` 和 `tests/sandbox/` 下有 **8 个测试文件、142 条断言**会读取
`README.md`、`docs/*.md`、`.env.example` 的具体内容（例如要求 `docs/vm-startup-optimizations.zh-CN.md`
里必须有 `101.3ms` 和 `MAP_PRIVATE`）。**删改这些文档会让测试变红**，而且这是设计如此：文档与实测数字被绑在一起，
防止"代码改了、文档没改"的漂移。

所以：

1. 改 `docs/` 前先跑 `bun test ./tests/deploy ./tests/sandbox`，确认基线是绿的。
2. 改完再跑一次，红了就说明你删掉了被守护的事实。
3. 不要为了"看起来干净"删旧文档——它们是规格来源和重构参考答案。
4. 新增文档时，在本文档对应层里加一行。

---

## 5. 常用命令

```bash
# 现有实现（baseline）
bun install
bun test ./tests          # 717 条，约 18s
bun run typecheck
bun run demo:day7         # 端到端假模型演示
bun run demo:console

# 重构（platform）
cd platform && bun install
bun test                  # 21 条
bun run typecheck
bun run demo              # 准入/调度端到端演示
bun run bench:admission   # 产出数字，落到 docs/implementation/evidence/
```
