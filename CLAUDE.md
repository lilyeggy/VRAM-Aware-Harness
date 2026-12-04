# VRAM-Aware-Harness-rebuild

先读 `AGENTS.md`、`SPEC.md`，以及当前方案 `repo/platform/docs/decisions/ADR-001-use-agentenv-architecture.md`。`AGENTS.md` 是本仓库的协作与验证规则，冲突时以它为准；`SPEC.md` 是唯一需求来源。

## 会话协议（只补过程可见性，不替代 AGENTS.md）

1. 开工先读 `repo/platform/docs/issues/` 的最近记录、当前 ADR 和 `AGENTS.md`，用一句话复述当前阶段和下一个可验证链路。
2. 一次只做一条可验证链路。写代码前先用大白话讲清三件事：解决什么问题、数据形状是什么、哪个失败用例能证伪它。
3. 先写会失败的测试或负对照，再写实现。
4. 每条链路必须留下：阶段记录（写入 `repo/platform/docs/issues/YYYY-MM-DD.md` 或相关 ADR，含命令、输出、失败、修复）和一个 commit（标题写 why）。
5. 每阶段结束在阶段报告里加一节「面试讲解」：问题、设计、替代方案、失败模式、数字、证据指针。然后停下来等我复述。
6. 核心语义（隔离域、租约、恢复决策、审计链）先给设计说明和失败测试，第一版我写或我逐行改。机械部分（CLI、IO、fixture、adapter 样板）你直接写。
7. 数字必须有采集命令和原始输出路径。没跑过的数字不写。
8. 旧项目目录只读。不把旧能力当作新平台的完成证据。
9. 讲解用中文。术语第一次出现给英文原文和一句人话解释。

## 工作目录与权威文件位置（2026-12-02 整理后）

- 实际开发目录是 `repo/`（独立 git 仓库，分支 `codex/rebuild-from-zero`）。所有代码、提交、阶段记录都在这里。
- 当前方案的权威版本：`repo/platform/docs/decisions/ADR-001-use-agentenv-architecture.md`（底座为 AgentENV）。`repo/IMPLEMENTATION_PLAN.md` 已废弃，仅作历史记录，阶段计划待按 ADR-001 重写。`repo/AGENTS.md`、`repo/CLAUDE.md` 仍有效。
- 本目录根下的 `AGENTS.md`、`CLAUDE.md`、`SPEC.md` 与 `repo/` 对应文件保持一致。
- 过期文档已移到 `../_stale-docs-archive-2026-12-02/`（项目外），新会话不要从那里读取规则。

## Issue 记录约定（2026-12-02 起）

- 每次遇到问题，在 `repo/platform/docs/issues/` 下按日期记录：文件名 `YYYY-MM-DD.md`。
- 当天文件已存在就追加，不新建第二个文件；每条编号 `ISSUE-YYYY-MM-DD-NN`。
- 每条 issue 必须写：状态、组件与环境、现象、可复制的复现步骤、证据（原始输出或路径）、影响、临时处置、修复方向、关联 ADR/SPEC/上游链接。
- 修复完成或决定不修时，更新该条状态；结论同步进相关 ADR。

## Implementation 记录约定（2026-12-02 起）

- 在 `repo/platform/docs/implementation/` 下按日期记录已实现内容：文件名 `YYYY-MM-DD.md`。
- 当天文件已存在就追加，不新建第二个文件；每条编号 `IMPL-YYYY-MM-DD-NN`。
- 每条 implementation 必须写：状态、目标（解决什么问题）、交付物（文件/接口）、数据形状、关键设计决策与替代方案、验证命令与原始输出、当前限制、下一步、面试讲解（问题/设计/替代方案/失败模式/数字/证据指针）。
- 原始输出放在 `repo/platform/docs/implementation/evidence/YYYY-MM-DD/`，正文只引用路径和摘要；没有采集命令和原始输出的数字不写。
- `issues/` 记录“出了什么问题”，`implementation/` 记录“做成了什么、怎么证明”；同一条链路两边互相链接。
- 未完成、故意留红（red-by-design）或只是脚手架的测试，必须在状态里写明原因，不能把“测试存在”当成“功能完成”。
- 每条链路结束或阶段收尾时更新当天 implementation 记录；结论影响方案时同步进相关 ADR。
