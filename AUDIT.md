# Agent-facing 文本审计

> 日期：2026-12-05
> 范围：`/home/cxr/projects/VRAM-Aware-Harness-rebuild`（主仓）+ 另外两个项目的 `CLAUDE.md`（仅清单，未建守卫）
> 目标：把可机械判定的规则从散文搬进代码/测试，只留下自动化检查抓不到的部分。

---

## 0. 方法

对每条主张问三个问题，按答案归类：

| 类别 | 判据 | 处理 |
| --- | --- | --- |
| **R — Restates** | 复述代码、类型、其他文档、或可直接发现的事实 | 删除 |
| **E — Enforceable** | 能用一条命令判定真假 | 先写守卫，再删散文 |
| **J — Judgment** | 需要人做价值判断，机器判不了 | 保留，但必须短 |

一条主张同时满足 R 和 E 时按 E 处理（先落地检查，再删）。

---

## 1. 清单

### 1.1 Agent-facing 文件（会被注入上下文的那类）

| 文件 | 字节 | 行 | 处理 |
| --- | ---: | ---: | --- |
| `AGENTS.md` | 6,179 | 73 | 剪到 ~2.2KB（见 §3） |
| `CLAUDE.md` | 4,191 | 44 | 剪到 ~1.4KB（见 §4） |
| `platform/START_NEW_CONVERSATION.md` | 3,548 | 53 | **删除**（见 §5） |
| `agent-improvement-data-plane/CLAUDE.md` | 3,760 | 31 | 未建守卫（无 CI），仅标注 |
| `opinion-agent/CLAUDE.md` | 2,220 | 20 | 未建守卫（无代码），仅标注 |

**没有 skills 目录，没有 cursor rules。** 全仓 `find` 已确认：不存在 `.cursorrules`、`.cursor/rules`、`.claude/skills`、`skills/`。

### 1.2 Spec / 架构文档（只读，不参与本轮裁剪）

| 路径 | 字节 | 性质 |
| --- | ---: | --- |
| `SPEC.md` | 15,485 | 需求源，**不裁剪**（唯一需求来源） |
| `DOCUMENTATION_INDEX.md` | 8,185 | 索引，本轮新增 |
| `README.md` | 9,310 | 入口 |
| `docs/` 顶层 14 份 | 3,765 行 / ~280KB | baseline 规格与台账，**只读** |
| `docs/archive/` 39 份 | 14,914 行 | 归档与学习材料，**只读** |
| `platform/docs/` 11 份 | ~70KB | 重构 ADR / 实现 / issue |

这些不进上下文除非被显式打开，因此不适用"占上下文窗口"的判据；它们的问题类型是"漂移"，由 §2 的守卫覆盖。

---

## 2. 已落地的守卫（E 类转换）

新增 `tools/guards/`，`bun run guard` 运行，已接入 CI。

| 守卫 | 覆盖的原散文 | 判定方式 |
| --- | --- | --- |
| `secrets.test.ts` | AGENTS §6「真实密钥与真实 env 文件一律不入库」 | 8 类密钥模式 + `.env` 命名白名单，全仓文本扫描 |
| `boundaries.test.ts` | AGENTS §2「旧代码默认只读」「新代码统一放 platform/」「旧 docs/ 不再新增文件」 | 只读目录内容哈希清单（454 项）冻结；`platform/` 顶层白名单；import 解析后不得指向 baseline |
| `tiers.test.ts` | AGENTS §4「引用测试必须声明层级」 | 每个 `platform/tests/**/*.test.ts` 必须含 `(T0..T4)`；层级必须在 `TEST_TIERS` 中登记 |
| `records.test.ts` | CLAUDE「Issue 记录约定」5 条 + 「Implementation 记录约定」7 条 | 文件名日期格式、`ISSUE-YYYY-MM-DD-NN` / `IMPL-YYYY-MM-DD-NN`、必备字段 |
| `docs.test.ts`（ADR） | AGENTS §8「重大决策写入 ADR：背景、备选、取舍、结论」 | 每份 ADR 必须有 `## 背景`、`## 决策`、至少一处被否掉的替代方案；编号唯一 |
| `docs.test.ts`（证据） | CLAUDE 规则 7「数字必须有采集命令和原始输出路径」 | 文档引用的 `evidence/...` 路径必须存在；implementation 条目必须有可运行命令块 |
| `docs.test.ts`（SPEC） | AGENTS §4「完成声明必须给出 SPEC 编号」 | 代码/文档里引用的 SPEC 编号必须在 `SPEC.md` 中定义 |

另外把 T0–T4 表格本身从散文变成了类型：`platform/src/testing/tiers.ts`（`TEST_TIERS` + `TIER_CLAIM_FORBIDDEN` + `tierSupports()`）。

### 守卫上线时抓到的真实漂移（3 处，已修）

| 发现 | 处理 |
| --- | --- |
| `issues/2026-12-02.md` 缺「根因」节 | 依据文档内已有证据补写根因链（ACPI 缺失 → VMGenID 未通知 → CRNG 未重播种） |
| `ADR-004` 没有记录被否掉的替代方案 | 补 4 条：照搬 LayerFS merge / 用真实目录做版本 / 无 CAS 覆盖分支头 / unknown 自动重试 |
| 守卫自身假阳性：文件头提及 `IMPL-…` 被当成条目 | 改为只在行首标题切块 |

第三行是重点：**一个会误报的 lint 比没有 lint 更糟**，因为它训练人忽略红灯。

---

## 3. `AGENTS.md` 逐条分类

| 原文位置 | 主张 | 类 | 处理 |
| --- | --- | --- | --- |
| 头部 3–6 | 适用对象、指针、状态、变更注记 | R | 删（状态信息会腐坏，且已有 git log） |
| §1 L10 | 项目一句话 | R | 删（`SPEC.md §1` 已有；README 也有） |
| §1 L12 | 术语对照「旧项目 = baseline」 | R | 删（已在 `DOCUMENTATION_INDEX.md` §0） |
| §2 L16–18 | SPEC / ADR / implementation 三个指针 | R | 删（`DOCUMENTATION_INDEX.md` 就是干这个的） |
| §2 L19–20 | 旧代码只读，未经批准不得改 | **E** | → `boundaries.test.ts` 哈希清单 |
| §2 L21 | 引用旧代码注明路径；不得把"旧项目有 X"当"新平台已具备 X" | J | 保留 1 行 |
| §2 L22 | 新平台代码统一放 `platform/` | **E** | → `boundaries.test.ts` 顶层白名单 |
| §2 L23 | 旧 `docs/` 不再新增文件 | **E** | → `boundaries.test.ts` 哈希清单 |
| §3 L27 | 讨论中文、标识符英文 | J | 保留 1 行（标识符部分可 lint，但收益低于噪声） |
| §3 L28 | 学习载体；重大取舍由用户决定 | J | 保留 |
| §4 L32 | 完成声明三要素（SPEC 编号 / 层级 / 命令） | **E** | → `docs.test.ts` + `tiers.test.ts` |
| §4 L34 | 不构成完成证据的清单 | J | 保留 1 行（这是判断标准，不是可判定事实） |
| §4 L36–42 | T0–T4 表格 | **E** | → `platform/src/testing/tiers.ts` 类型 |
| §4 L44 | 引用测试必须声明层级 | **E** | → `tiers.test.ts` |
| §4 L44 | T0 不得用于隔离/VM/Harness 结论 | **E** | → `TIER_CLAIM_FORBIDDEN` |
| §5 L48 | 一次提交 = 一条可验证链路 | J | 保留 |
| §5 L49 | 提交信息携带阶段与范围 | J | 保留（commit-msg hook 未做，见 §7） |
| §5 L50 | 每阶段写阶段报告 | **E** | → `records.test.ts` + `docs.test.ts` |
| §5 L51 | 修改 SPEC 必须说明原因 | J | 保留 |
| §5 L52 | 不覆盖未提交的用户工作 | J | 保留 |
| §5 L53 | 生产宿主 server-desktop 的具体约束 | J | **保留**（不可推断，错了会出事） |
| §5 L54 | vendored 代码规则 | J | 压缩到 2 行（header 检查可做，见 §7） |
| §6 L58 | 真实密钥与 env 不入库 | **E** | → `secrets.test.ts` |
| §6 L59 | 不打印无关密钥 | J | 保留 |
| §6 L60 | 2026-11-21 遗留卫生问题全过程 | R | 删（属于历史记录，且现在有守卫；留在 git log） |
| §6 L61 | 威胁模型：VM 内输出一律不可信 | J | 保留 |
| §7 L65–68 | 评测纪律 4 条 | J | 保留（全部是判断标准） |
| §8 L72 | ADR 四要素 | **E** | → `docs.test.ts`（ADR 结构） |
| §8 L73 | 每阶段复盘一次 | J | 保留 |

统计：**E 类 11 条、R 类 6 条、J 类 12 条。**

---

## 4. `CLAUDE.md` 逐条分类

| 原文位置 | 主张 | 类 | 处理 |
| --- | --- | --- | --- |
| 头部 | 先读 AGENTS / SPEC / ADR | R | 删 |
| 规则 1 | 开工先读 PLAN/LOG/DECISIONS/issues | R | 删（目录结构可发现） |
| 规则 2 | 一次一链路；讲清问题/数据形状/证伪用例 | J | 保留 |
| 规则 3 | 先写失败测试 | J | 保留 |
| 规则 4 | 每切片留 LOG + DECISIONS + commit | **E**（部分） | → `records.test.ts` 覆盖记录；commit 粒度保留 J |
| 规则 5 | 每 milestone 写面试讲解 | J | 保留 |
| 规则 6 | **核心语义由用户写或逐行改** | J | **保留**（最关键的一条，无法机械化） |
| 规则 7 | 数字必须有采集命令与原始输出 | **E** | → `docs.test.ts`（证据存在性 + 命令块） |
| 规则 8 | 旧仓库只读 | **E** | → `boundaries.test.ts` |
| 规则 9 | 讲解用中文 | J | 保留 |
| 「工作目录与权威文件位置」整节 | 路径说明 + 术语对照 | R | **删**（这一节正是漂移源头：`repo/` 前缀指向不存在的目录） |
| Issue 记录约定 5 条 | 命名/编号/字段 | **E** | → `records.test.ts` |
| Implementation 记录约定 7 条 | 命名/编号/字段/evidence 路径 | **E** | → `records.test.ts` + `docs.test.ts` |
| 「命令」节 | `make verify` / `make eval` | R | 删（`package.json` 是唯一事实源；且这两个命令在本仓不存在） |

统计：**E 类 4 条、R 类 4 条、J 类 5 条。**

---

## 5. `platform/START_NEW_CONVERSATION.md`：删除

3,548 字节的"启动提示词"，内容 100% 是 `AGENTS.md` + `CLAUDE.md` + `DOCUMENTATION_INDEX.md` 的复述，外加一份"当前状态快照"。

删除理由（R 类）：

1. **纯复述**：8 条硬规则里有 7 条与 `CLAUDE.md` 规则 1–9 重合。
2. **必然腐坏**：它写死了"Phase 1 已完成 / 21 条测试 / 下一条链路是 Run 租约"。这类快照每完成一个切片就过期，而没有任何检查会发现它过期。
3. **有更可靠替代**：`bun run guard` + `bun test` 能在 5 秒内给出真实状态，比一段可能过期的文字可靠。

替代物：`DOCUMENTATION_INDEX.md` 的「路径 C」已说明新会话该读什么。

---

## 6. 保留的不可约清单（全文，共 17 条）

这些是机器判不了、但错了代价高的判断：

1. 一次只做一条可验证链路
2. 核心语义（隔离域、租约、恢复决策、审计链）由用户写或逐行改
3. 先写会失败的测试，再写实现
4. 不构成完成证据的清单（接口存在 / 测试数量 / 模型自述 / 文档描述 / baseline 曾有 / 局部模拟通过）
5. 修改 SPEC 必须显式说明原因与影响
6. 不覆盖未提交的用户工作
7. 生产宿主 server-desktop 的三条硬约束
8. vendored 代码的搬入规则
9. 不打印无关密钥
10. 威胁模型：VM 内 Agent 及其工具输出一律不可信
11. 评测纪律 4 条（先记录预期 / 固定非研究因素 / 阈值前定稿 / 小样本报原始数）
12. ADR 之外的重大取舍由用户参与决定
13. 讨论与文档用中文，代码标识符用英文
14. 每阶段向用户复盘一次
15. 引用旧代码设计时注明文件路径
16. 不得把"baseline 有 X"当作"platform 已具备 X"
17. 提交信息写 why，正文写被否掉的方案

---

## 7. 本轮**未**转换的 E 类候选（诚实记录）

| 候选 | 为什么没做 |
| --- | --- |
| commit message 格式检查（commit-msg hook） | 需要 hook 安装步骤，且会打断现有提交习惯；优先级低于守卫 |
| vendored 文件头检查（来源路径 + 搬入日期） | 当前 `platform/` 下没有 vendored 目录，守卫会空跑；等真的搬代码时再加 |
| 「标识符必须英文」lint | 假阳性率高（中英混排的注释、测试名），收益低 |
| 「一次提交一条链路」 | 只能靠人判断；近似指标（单 commit 文件数）会鼓励拆碎提交，反而更差 |
| 另两个项目的 `CLAUDE.md` | 它们没有 CI、没有测试、没有代码；守卫无处挂载。已在各自 README 里标注状态 |

---

## 8. 另两个项目（仅清单，未建守卫）

| 文件 | 字节 | 可机械化但未做 | 原因 |
| --- | ---: | --- | --- |
| `agent-improvement-data-plane/CLAUDE.md` | 3,760 | 记录命名/编号（`ISSUE-YYYYMMDD-NN`、`IMPL-…`）可做守卫 | 该仓无 CI、无 Makefile；先修 S02 再谈守卫 |
| `opinion-agent/CLAUDE.md` | 2,220 | 无 | 0 行代码，无测试可守卫 |

两个文件的共同残留（已在上一轮修掉）：指向不存在的旧仓库路径、不存在的 `make` 命令。
