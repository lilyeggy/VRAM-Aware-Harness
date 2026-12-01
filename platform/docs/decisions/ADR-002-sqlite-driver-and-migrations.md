# ADR-002: Phase 1 数据库驱动与向前迁移策略

**日期**：2026-12-01
**状态**：已确认
**决策者**：用户 + AI 助手

---

## 背景

Phase 1 需要落地平台核心对象（`users`、`sessions`、`runs`、`attempts`、`workspaces`、`run_events`）的 SQLite 持久化与向前迁移机制（对应 `IMPLEMENTATION_PLAN.md` §5 Phase 1 与 SPEC REC-01 / REC-02）。

`START_NEW_CONVERSATION.md` 初稿建议引入 `better-sqlite3`（以及 `bcrypt`、`jsonwebtoken`）；但项目运行在 Bun 1.3.13（D2 已定），Bun 已内置 `bun:sqlite`（绑定 SQLite 3.51.0）与 `Bun.password`。

---

## 决策

1. **数据库驱动选用 Bun 内置 `bun:sqlite`**，不引入 `better-sqlite3`。
2. **连接级默认配置**：
   - `PRAGMA foreign_keys = ON`（SQLite 默认关闭外键，必须按连接开启）
   - `PRAGMA journal_mode = WAL`（对非 `:memory:` 文件库开启写前日志，减少并发读写锁争用）
   - `PRAGMA busy_timeout = 5000`（短时写冲突等待而非立刻 `SQLITE_BUSY`）
3. **向前迁移机制**：
   - 维护 `schema_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)` 表。
   - 迁移按单调递增版本号排序，每条迁移在单个事务中执行建表与写 `schema_migrations`，重复执行幂等跳过。
   - 迁移代码内联为带版本号的 SQL 模块（`src/db/migrations.ts`），避免打包/路径解析依赖。

---

## 备选方案与取舍

| 方案 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| **`bun:sqlite`（采用）** | 零原生 C++ 编译依赖、与 Bun 同步发布、API 同步且快、支持 `:memory:` 与文件库 | 强绑定 Bun 运行时 | ✅ 符合 D2（Bun）且消除原生模块安装风险 |
| `better-sqlite3` | Node 生态通用 | 在 Bun 下需原生 ABI 兼容与 node-gyp，与 Bun 内置重复 | ❌ 无额外收益 |
| ORM（Drizzle / Prisma） | 自动生成类型与迁移 | Phase 1 表仅 6 张，引入抽象层掩盖事务边界与 SQLite 锁语义 | ❌ 违反最小改动与学习透明性原则 |

---

## 影响与约束

- 后续若需替换数据库（如 D3 预留的 Postgres 替换缝），通过 Repository / Store 接口隔离，不把 `bun:sqlite` 的 `Database` 实例直接泄漏到 HTTP 路由层。
- 所有外键约束与 CHECK 约束在 SQLite 层强制生效，作为数据完整性的最后一道防线，但不能替代应用层的归属权限检查（ISO-02）。
