# ADR-003: 认证凭证采用统一 Opaque Token 摘要表与 Bun.password (Argon2id)

**日期**：2026-12-01
**状态**：提案待确认（采用推荐方案 B，可随时否决）
**决策者**：用户 + AI 助手

---

## 背景

`SPEC ISO-01` 要求请求身份由服务端可信认证结果确定，不接受客户端任意传入 `user_id` 作为授权依据。平台同时需要支持：
1. 人类用户通过邮箱+密码注册与登录（获得短期会话令牌）
2. 程序化客户端与评测脚本使用长期 API Key 调用（`Authorization: Bearer <token>`）

---

## 决策

1. **统一 Opaque Token（不透明随机令牌）摘要表 `api_tokens`**：
   - 登录 session token（前缀 `pat_ses_`）与 API Key（前缀 `pat_key_`）共用同一张 `api_tokens` 表与同一套 Bearer 校验路径。
   - 生成 256-bit 加密随机令牌；**明文仅在签发响应中返回一次，数据库只存 SHA-256 十六进制摘要（`token_hash`）**。
   - 每次请求校验 `token_hash` 存在、`revoked_at IS NULL`、且未超过 `expires_at`（若设置）。
2. **密码哈希采用 Bun 内置 `Bun.password`（默认 Argon2id）**：
   - 内存硬（memory-hard）算法，抗 GPU/ASIC 离线暴力破解，零原生 C++ 编译依赖。

---

## 备选方案与取舍

| 方案 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| **统一 `api_tokens` 摘要表（采用）** | 支持**即时吊销**（登出/泄漏立刻生效）；Session 与 API Key 共用一套鉴权逻辑；单机 SQLite 索引点查微秒级；零第三方依赖 | 每次请求需一次 SQLite 点查（多机扩展时需集中存储或缓存） | ✅ 契合单机 v1 与高安全隔离定位 |
| 无状态 JWT（`jsonwebtoken`） | 验签无需查库，天然适合跨服务无状态校验 | **无法即时吊销**（只能引入黑名单，退化回有状态查库）；且 API Key 仍需另建表，变成两套认证体系 | ❌ 对单机 v1 徒增复杂度 |
| `bcrypt` 原生包 | 生态成熟 | 需原生绑定且受 72 字节密码截断限制，Bun 已内置更现代的 Argon2id | ❌ 无必要引入 |

---

## 安全不变量

- 绝不在数据库或日志中保存明文密码与明文 token。
- 登录失败（邮箱不存在 vs 密码错误）对外统一返回 `401 INVALID_CREDENTIALS`，防止邮箱枚举攻击。
- HTTP 层绝不读取 `X-User-Id`、query `userId` 或请求体 `userId` 作为请求主体身份。
