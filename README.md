# VRAM-Aware Harness - 多用户 Agent 任务平台

> **准入 / 调度 / 隔离 / 溯源**

---

## 🧭 这个仓库里有什么（先看这张表，别被目录名骗了）

仓库里同时存在**两套东西**，能力差距很大：

| | 现有实现（baseline） | 重构中的核心细节 |
|---|---|---|
| 位置 | 根目录 `src/` `tests/` `scripts/` `guest/` `web/` | `platform/` |
| 代码量 | 约 6.0 万行（src 2.5 万 + tests 2.3 万 + scripts 1.1 万） | 约 0.36 万行 |
| 测试 | 154 个文件，717 条，`bun test ./tests` 约 18s | 21 条 |
| 覆盖 | sandbox 隔离与 broker、microVM 生命周期、租约与调度、checkpoint 恢复、LLM gateway、MCP、计费、审计 | 认证、Run 生命周期、准入与排队 |
| 状态 | 可运行，跑绿 | Phase 1 完成，Phase 2+ 未开始 |

**根目录那套才是这个项目的主体。** `platform/` 不是它的替代品，也不是"从零重建"：
它按 `AGENTS.md` 的验证纪律（先写失败测试、再实现、数字必须可复现），把**核心细节重新推导一遍**，
参考对象是根目录的现有实现和外部项目。目的是让这些细节变成"能讲清楚、能辩护"的东西，
而不是躺在 6 万行代码里没人讲得清。

---

## ⚠️ 协作边界

- **现有实现（baseline）**（`src/`、`tests/`、`scripts/` 等）：默认只读。已实现、已部署，
  不修改、不删除、不"迁移"。它的 `docs/` 是规格与台账，有测试在守护，同样只读。
- **重构部分**（`platform/`）：按 `AGENTS.md` 的 T0–T4 分层验证，可改。
- **不得把"baseline 有 X"当作"platform 已具备 X"**——反过来，写简历或面试时
  **必须**说清楚哪些能力属于哪一套。

**baseline 完整说明**：见 [README.baseline.md](./README.baseline.md)。

**术语对照**：`AGENTS.md` / `CLAUDE.md` 里的「旧项目」= 本文档的「现有实现（baseline）」= 根目录那套代码。

---

## 📚 文档导航

**请先阅读**：[DOCUMENTATION_INDEX.md](./DOCUMENTATION_INDEX.md)

### 核心文档（必读）
- [DOCUMENTATION_INDEX.md](./DOCUMENTATION_INDEX.md) - **文档索引**：两套系统、三条阅读路径、修改政策
- [AGENTS.md](./AGENTS.md) - 协作规范、验证标准、测试层级（T0–T4）
- [SPEC.md](./SPEC.md) - 需求规格（v0.1），唯一需求来源
- [platform/docs/decisions/](./platform/docs/decisions/) - 现行 ADR-001…005（阶段计划以此为准）

### 已实现系统的台账与接入
- VM 启动加速的**持续台账**（每条优化的背景/机制/实测/代价/提交）见 `docs/vm-startup-optimizations.zh-CN.md`。
- MCP 工具接入（Phase 4，§9.8 v1.4）见 `.env.example` 的 `HARNESS_MCP_SERVERS`：stdio MCP server 的工具以 `mcp__<server>__<tool>` 暴露，调用仍经过 ToolGateway 的策略守卫、PREPARED 记账与审计；烟测脚本 `scripts/mcp-smoke.ts`。

### 技术调研
- [AGENT_SANDBOX_ECOSYSTEM.md](./AGENT_SANDBOX_ECOSYSTEM.md) - 沙箱方案全景调研（10+ 方案对比）

### 实施相关
- [platform/](./platform/) - 新平台代码
- [platform/docs/decisions/](./platform/docs/decisions/) - ADR 决策记录
- [platform/START_NEW_CONVERSATION.md](./platform/START_NEW_CONVERSATION.md) - 新对话启动提示词

---

## 🎯 核心目标

| 职责 | 核心问题 | 验证标准 |
|------|---------|---------|
| **准入** | 接不接、接多少？ | 超额时能否干净拒绝（429 + Retry-After） |
| **调度** | 现在轮到谁？ | 任意 Run 的等待时间是否有上界 |
| **隔离** | 跑在哪、能碰到什么？ | 越界能否被证明 |
| **溯源** | 事后能证明什么？ | 崩溃后能否安全重放 |

---

## 🛠️ 技术栈（新平台）

- **Backend**：TypeScript + Bun
- **Database**：SQLite
- **Sandbox**：AgentENV (Firecracker microVM + 快照恢复)
- **Agent Harness**：Pi SDK
- **部署**：单机（开发 Docker 档 + 生产 Firecracker 档）

**AgentENV 宣称的能力（第三方数字，不是本项目的实测结果）**：
- 冷启动 < 50ms
- 增量快照 < 100ms

> ⚠️ 以上是 AgentENV 官方 benchmark，本项目**尚未**在 T3 上复现。面试时不得当成自己的成果陈述，
> 只能说"我按这些数字做了选型，复现计划见 `platform/docs/decisions/ADR-001-use-agentenv-architecture.md`"。

详见：[platform/docs/decisions/ADR-001-use-agentenv-architecture.md](./platform/docs/decisions/ADR-001-use-agentenv-architecture.md)

---

## 🚀 快速开始

### 对于开发者

1. **阅读文档**
   ```bash
   cat DOCUMENTATION_INDEX.md
   ```

2. **跑一遍看现状**
   ```bash
   bun install && bun test ./tests     # baseline：717 条
   cd platform && bun install && bun test && bun run demo
   ```

3. **阅读启动提示词**
   ```bash
   cat platform/START_NEW_CONVERSATION.md
   ```

4. **开始实施**（在新的 Claude 对话中）
   - 复制 `platform/START_NEW_CONVERSATION.md` 内容
   - 粘贴到新对话
   - 它会先复述当前阶段和下一条链路的第一个失败测试，等你确认再动手

### 对于查看旧代码

旧代码位于根目录（`src/`、`tests/`、`scripts/` 等），仅作参考：

```bash
# 查看旧代码结构
tree -L 2 src/

# 阅读 baseline 的原始说明（核心能力 / 快速开始 / env）
cat README.baseline.md
```

---

## 📊 项目进度

| 阶段 | 状态 | 任务 |
|------|------|------|
| Phase 0 | ✅ 已完成 | 调研 + 决策 |
| Phase 1 | ✅ 已完成 | 用户认证 + Run API（T1） |
| Phase 2 | ⏳ 待开始 | Harness 接入 |
| Phase 3 | ⏳ 待开始 | Sandbox 集成 |
| Phase 4 | 🚧 MVP | 准入 / 排队 / 公平调度（单进程，T1） |
| Phase 5 | ⏳ 待开始 | 生产部署 |
| Phase 6 | ⏳ 待开始 | 评测 |

阶段计划以 `platform/docs/decisions/ADR-*.md` 为准。

---

## 📈 已实测数字（属于本项目，可复现）

采集命令与原始输出见 `platform/docs/implementation/evidence/`。

| 指标 | 值 | 采集命令 |
|------|----|---------|
| 突发 32 次提交，4 执行槽位 | 接单 20 / 拒绝 12（全部 `GLOBAL_QUEUE_FULL`） | `bun run bench:admission` |
| `Retry-After` | 恒为 1 秒（合法整数秒） | 同上 |
| 排队等待 | p50=403ms / p90=804ms / p99=805ms / max=805ms | 同上 |
| 提交延迟 | p50=0.69ms / p90=4.05ms / p99=4.06ms | 同上 |
| 公平性 | victim 等待 0ms；垄断者排队任务等待 302–928ms | 同上 |
| 测试 | 21 条 T1 测试全绿 | `bun test` |

**边界**：执行器是确定性 `sleep`，不接模型、不接 VM。这些数字只主张调度与准入机制，不主张 Harness/VM 能力（SPEC §7.8）。

---

## ▶️ 现在能跑什么

```bash
cd platform
bun test              # 21 条 T1 测试（真实进程 + 真实 SQLite + 真实 HTTP）
bun run typecheck
bun run demo          # 端到端：注册 → 登录 → 提交 → 准入 429 → 调度 → 事件链
bun run bench:admission
```

---

## 🗂️ 项目结构

```
.
├── DOCUMENTATION_INDEX.md      # 文档索引（入口）
├── README.baseline.md          # 现有实现的原始说明
├── AGENTS.md                   # 协作规范
├── SPEC.md                     # 需求规格
├── AGENT_SANDBOX_ECOSYSTEM.md  # 沙箱方案调研
│
├── platform/                   # 重构中的核心细节（可改）
│   ├── src/                    # 源码
│   ├── tests/                  # 测试
│   ├── scripts/                # demo / bench
│   ├── START_NEW_CONVERSATION.md
│   └── docs/                   # ADR / implementation / issues / evidence
│
├── src/                        # 现有实现（baseline，只读）
├── tests/                      # 现有实现测试（717 条）
├── scripts/                    # 现有实现脚本
├── docs/                       # 现有实现的规格与台账（只读，有测试守护）
└── docs/archive/               # 归档与学习材料（只读）
```

---

## 📖 现有实现（baseline）说明

命名保留历史原因：M4 起平台不再观测 VRAM/GPU（模型服务在平台外），当前形态是「外部模型 + 单机多用户宿主层」。

**定位**：个人 / 小私有部署的裁剪版，不是 Grok/Manus 式完整平台。

**技术栈**：Bun + TypeScript + SQLite；jailer + Firecracker microVM（生产）或 Docker/runsc（开发）。

**文档**：规格与台账在 `docs/`（只读，有测试守护）；归档与学习材料在 `docs/archive/`，
详见 [docs/archive/README.md](./docs/archive/README.md)

**baseline 原始说明**：[README.baseline.md](./README.baseline.md)

---

## 🤝 协作规范

严格遵守 [AGENTS.md](./AGENTS.md)：

1. **验证驱动**：一次只做一条可验证链路（实现 + 测试 + 验证）
2. **测试层级**：完成必须声明 T0-T4 层级
3. **代码边界**：baseline 只读，新代码放 `platform/`
4. **决策记录**：关键决策写 ADR 到 `platform/docs/decisions/`

---

## 📞 联系方式

- **GitHub Issues**：技术问题、Bug 报告
- **文档疑问**：参考 [DOCUMENTATION_INDEX.md](./DOCUMENTATION_INDEX.md)

---

**现在开始：阅读 [DOCUMENTATION_INDEX.md](./DOCUMENTATION_INDEX.md)**
