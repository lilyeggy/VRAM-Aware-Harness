# CLAUDE.md

> 规则分工：能机械判定的在 `bun run guard`（`tools/guards/`）；判断类规则在 [`AGENTS.md`](./AGENTS.md)。
> 本文件只补**过程**上容易做错、但守卫看不出来的部分。

## 会话协议

1. 一次只做一个切片。写代码前用大白话讲清三件事：**解决什么问题、数据形状是什么、哪个失败用例能证伪它**。
2. **先写会失败的测试或负对照，再写实现。** 不许先实现后补测试。
3. 数字必须有采集命令和原始输出；没跑过的数字不写（守卫查证据文件与命令块是否存在，
   查不出"这个数字是不是编的"）。
4. 每条链路结束写 `platform/docs/implementation/YYYY-MM-DD.md` 与 `platform/docs/issues/YYYY-MM-DD.md`
   的「面试讲解」小节：问题、设计、替代方案、失败模式、数字、证据指针。
   然后**停下来等用户复述**；用户讲不清就不进下一个切片。
5. 讲解用中文。术语第一次出现给英文原文和一句人话解释。

## 命令

唯一事实源是 `package.json`，不要在这里抄一份（抄的那份一定会过期）：

```bash
bun run guard        # 规则守卫（边界/密钥/记录/层级/ADR/证据/SPEC 编号）
bun test ./tests     # baseline 测试
cd platform && bun test && bun run typecheck && bun run demo
```

## 守卫失败时怎么办

- **边界守卫**（只读目录被改）：确实需要改 baseline 时，运行
  `bun run tools/guards/refresh-readonly-baseline.ts`，然后 review
  `git diff tools/guards/readonly-baseline.json` —— 那份 diff 就是"批准清单"，必须出现在 commit 里。
- **记录/ADR/证据守卫**：改文档结构，不要放宽守卫。
- **层级守卫**：给测试补 `(T1)` 这类标注；层级定义在 `platform/src/testing/tiers.ts`。
