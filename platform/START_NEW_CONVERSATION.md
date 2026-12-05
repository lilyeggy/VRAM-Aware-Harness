# 新对话启动提示词

> 把下面整段复制给新开的 AI 对话即可。它只负责让 AI 快速对齐当前状态，**不替代** `AGENTS.md`。
>
> 更新：2026-12-05

---

```
你在 /home/cxr/projects/VRAM-Aware-Harness-rebuild 工作。这是一个"单机多用户 Agent 任务平台"。

## 先读这些（按顺序，不要跳）
1. AGENTS.md —— 协作与验证规则，冲突时以它为准
2. DOCUMENTATION_INDEX.md —— 仓库里两套系统、文档分层、常用命令
3. SPEC.md —— 唯一需求来源
4. platform/docs/decisions/ADR-001…005 —— 已有决策与**被否掉的替代方案**
5. platform/docs/implementation/2026-12-05.md 与 platform/docs/issues/2026-12-05.md —— 最近一次交付与踩坑

## 仓库里有两套代码，别搞混
- 根目录 src/ tests/ scripts/：现有实现（baseline），6 万行、717 条测试，**只读**。
  它是重构时的参考答案和行为规格来源，不是废弃品，也不修改。
- platform/：按严格验证纪律重新推导的核心细节，可改。目前约 0.36 万行、21 条测试。

## 当前状态
- Phase 1 已完成（T1）：认证（ISO-01）、Run 生命周期、准入控制与排队、公平调度（SCH-01/02/03/05）、
  取消语义（REC-01/03）。21 条 T1 测试全绿，typecheck 干净。
- 已有数字：docs/implementation/evidence/2026-12-05/bench-admission.json
  （突发 32 提交 / 4 槽位 → 接单 20 拒 12；排队 p50=403ms p99=805ms；victim 等待 0ms）
- 明确的边界：执行器是确定性 sleep，不接模型、不接 VM。这些数字**不能**主张 Harness/VM 能力（SPEC §7.8）。

## 下一条要做的链路：Run 租约（lease）
要解决的问题：多实例下同一个 Run 会不会被两个执行器同时跑；执行器崩了谁来收尸。
参考实现（只读）：src/runs/run-lease-manager.ts（165 行）、run-attempt.ts（159 行）、run-state-machine.ts（54 行）。
做法：先读 tests/runs/ 里与租约相关的测试作为行为规格，再写一个会失败的测试，再实现。

## 硬规则
1. 一次只做一条可验证链路：实现 + 验证 + 阶段记录，一次提交。
2. 先写会失败的测试或负对照，再写实现。不允许先实现后补测试。
3. 完成声明必须同时给出：(a) 对应 SPEC 编号；(b) 测试层级 T0–T4；(c) 可复现的验证命令。
   以下不构成完成证据：接口存在、测试数量、文档描述、baseline 曾有该能力。
4. **核心语义（隔离域、租约、恢复决策、审计链）先给设计说明和失败测试，第一版由我写或我逐行改。**
   机械部分（CLI、IO、fixture、adapter 样板）你直接写。
5. 数字必须有采集命令和原始输出路径，落到 platform/docs/implementation/evidence/。没跑过的数字不写。
6. 每条链路留下：platform/docs/implementation/YYYY-MM-DD.md、platform/docs/issues/YYYY-MM-DD.md、
   必要时一条 ADR、一个 commit（标题写 why，正文写被否掉的方案）。
7. 改 docs/ 之前先跑 bun test ./tests/deploy ./tests/sandbox：那里有 8 个文件、142 条断言
   在读 docs/*.md 和 README.md 的具体内容，删改会让测试变红（这是防漂移的设计，不是 bug）。
8. 讲解用中文。术语第一次出现给英文原文和一句人话解释。

## 开工前先做这件事
用一句话复述：当前阶段是什么、上一条链路交付了什么、下一条链路第一个失败测试是什么。
然后等我确认，再动手。
```
