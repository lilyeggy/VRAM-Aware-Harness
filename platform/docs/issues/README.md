# Issues 记录

本目录记录实施过程中遇到的具体问题，按日期归档。

## 约定

- 每个日期一个文件：`YYYY-MM-DD.md`；当天已有文件时，在文件末尾追加新条目，不新建第二个文件。
- 每条 issue 使用固定编号 `ISSUE-YYYY-MM-DD-NN`，并包含：
  - 状态（open / investigating / fixed / wontfix / upstream）
  - 组件与环境
  - 现象
  - 复现步骤（命令可复制，密钥用占位符）
  - 证据（原始输出或日志路径）
  - 影响
  - 临时处置
  - 修复方向
  - 关联文档（ADR / SPEC / 上游链接）
- 问题的结论同步写入相关 ADR；issue 文档保留过程与证据。

## 索引

- [2026-12-02](2026-12-02.md) — AgentENV fork 不重新播种 guest CRNG
- [2026-12-05](2026-12-05.md) — 调度器关闭后仍 tick 命中已关闭库；公平调度测试假阴性

## 相关

- 已实现内容的记录见 [`../implementation/`](../implementation/)；issue 记录问题，implementation 记录做成了什么、怎么证明。
