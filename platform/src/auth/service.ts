import type { Database } from "bun:sqlite";
import {
  AuthError,
  type AuthContext,
  type IssuedToken,
  type PublicUser,
  type TokenKind,
  type UserRole,
} from "../models/user.ts";

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
}

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

export interface IssueTokenInput {
  readonly userId: string;
  readonly kind: TokenKind;
  readonly name: string;
  /** Optional TTL in milliseconds; null/undefined means no expiration (typical for api_key). */
  readonly ttlMs?: number | null;
}

export interface LoginResult {
  readonly user: PublicUser;
  readonly token: IssuedToken;
}

/** Default session token TTL: 24 hours. */
export const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * ============================================================================
 * Phase 1 链路 2 — 核心语义练习区（请由你亲手实现下面 6 个函数）
 * 对应 SPEC: ISO-01 (认证可信), ISO-02 雏形 (只能吊销自己的 token)
 *
 * 可用的 Bun/Web 内置 API 速查（零第三方依赖）：
 *   - 随机数：crypto.randomUUID() / crypto.getRandomValues(new Uint8Array(32))
 *   - 哈希：  new Bun.CryptoHasher("sha256").update(str).digest("hex")
 *   - 密码：  await Bun.password.hash(plain) / await Bun.password.verify(plain, hash)
 *   - 查库：  db.query<Row, [string]>("SELECT ...").get(param)
 *             db.run("INSERT / UPDATE ...", [p1, p2])
 *
 * 验证命令（全部跑绿即完成）：
 *   bun --cwd repo/platform test
 * ============================================================================
 */

/**
 * 1. 计算明文令牌的 SHA-256 十六进制摘要（64 字符小写 hex）。
 *    不变量：数据库中只允许存储此摘要，绝不存储明文 token。
 */
export function hashToken(plaintextToken: string): string {
  // 为什么用 SHA-256 而不是 Argon2：
  // 令牌是 256-bit 加密随机数，攻击者无法做字典/爆破，慢哈希带来的抗爆破收益为零，
  // 反而让每次请求鉴权都付出 Argon2 的毫秒级 CPU。密码是人选的、熵低，才需要 Argon2id。
  return new Bun.CryptoHasher("sha256").update(plaintextToken).digest("hex");
}

/** SQLite UNIQUE 约束冲突判定（不靠错误码，SQLite 只给文本）。 */
function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}

interface UserRow {
  readonly id: string;
  readonly email: string;
  readonly password_hash: string;
  readonly role: UserRole;
  readonly created_at: number;
}

function toPublicUser(row: UserRow): PublicUser {
  // 白名单投影：新增列不会自动泄漏，password_hash 物理上不可能出现在响应里。
  return { id: row.id, email: row.email, role: row.role, createdAt: row.created_at };
}

/**
 * 2. 注册用户。
 *    要求：
 *    - 规范化 email：trim().toLowerCase()；若不含 "@" 或长度 < 3，抛 AuthError("INVALID_INPUT", ..., 400)
 *    - 校验 password：至少 8 个字符，否则抛 AuthError("INVALID_INPUT", ..., 400)
 *    - 用 Bun.password.hash(password) 计算 Argon2id 哈希（绝不存明文）
 *    - 插入 users 表（id 用 `usr_${crypto.randomUUID()}`，role 固定为 'user'，绝不接受外部传 role）
 *    - 若 email 已存在（SQLite UNIQUE 约束冲突），抛 AuthError("EMAIL_TAKEN", ..., 409)
 *    - 返回 PublicUser（不包含 passwordHash）
 */
export async function registerUser(
  db: Database,
  input: RegisterInput,
): Promise<PublicUser> {
  const email = input.email.trim().toLowerCase();
  if (email.length < 3 || !email.includes("@")) {
    throw new AuthError("INVALID_INPUT", "Invalid email", 400);
  }
  if (input.password.length < 8) {
    throw new AuthError("INVALID_INPUT", "Password must be at least 8 characters", 400);
  }

  const passwordHash = await Bun.password.hash(input.password);
  const user: UserRow = {
    id: `usr_${crypto.randomUUID()}`,
    email,
    password_hash: passwordHash,
    // 角色在这里被写死：外部传入的 role 根本不会到达 SQL，这是 ISO-01 的结构性保证，
    // 而不是"相信调用方不会传 admin"。
    role: "user",
    created_at: Date.now(),
  };

  try {
    db.run(
      "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)",
      [user.id, user.email, user.password_hash, user.created_at],
    );
  } catch (err) {
    // 用 UNIQUE 约束做最终裁决，而不是先 SELECT 再 INSERT：
    // 后者是 check-then-act 竞态，并发注册同邮箱会双写成功。
    if (isUniqueViolation(err)) {
      throw new AuthError("EMAIL_TAKEN", "Email already registered", 409);
    }
    throw err;
  }

  return toPublicUser(user);
}

/**
 * 3. 为指定用户签发令牌（session token 或 api_key）。
 *    要求：
 *    - 生成 32 字节（256-bit）加密随机字节，转 hex，加上前缀：
 *        kind === "session" -> "pat_ses_<64位hex>"
 *        kind === "api_key" -> "pat_key_<64位hex>"
 *    - 校验 name：trim() 后不能为空，否则抛 AuthError("INVALID_INPUT", ..., 400)
 *    - 计算 expiresAt：若 ttlMs != null，检查 ttlMs > 0，expiresAt = now + ttlMs；否则为 null
 *    - 数据库 api_tokens 表只写入 hashToken(plaintext)，id 为 `tok_${crypto.randomUUID()}`
 *    - 返回 IssuedToken（包含明文 token，仅此一次暴露）
 */
export function issueToken(
  db: Database,
  input: IssueTokenInput,
  now: number = Date.now(),
): IssuedToken {
  const name = input.name.trim();
  if (name === "") {
    throw new AuthError("INVALID_INPUT", "Token name is required", 400);
  }

  let expiresAt: number | null = null;
  if (input.ttlMs !== null && input.ttlMs !== undefined) {
    if (!Number.isFinite(input.ttlMs) || input.ttlMs <= 0) {
      throw new AuthError("INVALID_INPUT", "ttlMs must be a positive number", 400);
    }
    expiresAt = now + input.ttlMs;
  }

  // 256-bit 随机：碰撞概率可忽略，因此不需要查重也不需要序列列。
  const randomHex = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
  const prefix = input.kind === "session" ? "pat_ses_" : "pat_key_";
  const token = `${prefix}${randomHex}`;
  const tokenId = `tok_${crypto.randomUUID()}`;

  // 只落库 hashToken(token)。明文令牌从这里返回后不再存在于任何持久层，
  // 因此"数据库被拖走"并不等于"令牌被拖走"。
  db.run(
    `INSERT INTO api_tokens (id, user_id, kind, name, token_hash, expires_at, revoked_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
    [tokenId, input.userId, input.kind, name, hashToken(token), expiresAt, now],
  );

  return { tokenId, token, kind: input.kind, name, expiresAt, createdAt: now };
}

/**
 * 4. 邮箱+密码登录并签发一个 session token。
 *    要求：
 *    - 规范化 email（trim().toLowerCase()）并查 users 表
 *    - 若用户不存在 OR Bun.password.verify 返回 false：
 *      **必须**统一抛 AuthError("INVALID_CREDENTIALS", "Invalid email or password", 401)
 *      （不能区分“邮箱不存在”与“密码错误”，防邮箱枚举攻击）
 *    - 校验通过后调用 issueToken(db, { userId, kind: "session", name: "login", ttlMs: DEFAULT_SESSION_TTL_MS }, now)
 *    - 返回 { user: PublicUser, token: IssuedToken }
 */
/**
 * 邮箱不存在时用来"陪跑"一次 Argon2 的假哈希。
 * 不做这一步的话，登录一个不存在的邮箱会比密码错误快 1~2 个数量级（少了 Argon2 计算），
 * 攻击者用响应时间就能判断邮箱是否注册——错误信息统一了，侧信道还在。
 */
let dummyPasswordHash: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= Bun.password.hash(crypto.randomUUID());
  return dummyPasswordHash;
}

const INVALID_CREDENTIALS_MESSAGE = "Invalid email or password";

export async function loginUser(
  db: Database,
  input: LoginInput,
  now: number = Date.now(),
): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();
  const row = db
    .query<UserRow, [string]>(
      "SELECT id, email, password_hash, role, created_at FROM users WHERE email = ?",
    )
    .get(email);

  if (!row) {
    // 陪跑一次哈希，让"不存在"与"密码错"耗时同阶，再抛同一个错误。
    await Bun.password.verify(input.password, await getDummyPasswordHash());
    throw new AuthError("INVALID_CREDENTIALS", INVALID_CREDENTIALS_MESSAGE, 401);
  }

  const passwordOk = await Bun.password.verify(input.password, row.password_hash);
  if (!passwordOk) {
    // 刻意不区分"邮箱不存在"和"密码错误"：状态码、错误码、消息三者完全一致，
    // 否则登录接口就是一个免费的邮箱枚举器。
    throw new AuthError("INVALID_CREDENTIALS", INVALID_CREDENTIALS_MESSAGE, 401);
  }

  const token = issueToken(
    db,
    { userId: row.id, kind: "session", name: "login", ttlMs: DEFAULT_SESSION_TTL_MS },
    now,
  );
  return { user: toPublicUser(row), token };
}

/**
 * 5. [ISO-01 核心边界] 解析并验证 HTTP Authorization 头，返回服务端可信身份 AuthContext。
 *    要求（按“攻击者会怎么做”防守）：
 *    - rawAuthHeader 为 null / undefined / 空串 -> 抛 AuthError("UNAUTHORIZED", ..., 401)
 *    - 必须严格匹配 `Bearer <non-empty-token>`（大小写不敏感匹配方案名或严格 Bearer 均可，
 *      但不能接受 Basic、空 token、多余空格段落） -> 否则 401
 *    - 用 hashToken(rawToken) 在 api_tokens JOIN users 中查询
 *    - 查不到 -> 401
 *    - revoked_at !== null -> 401（已吊销立即失效）
 *    - expires_at !== null && expires_at <= now -> 401（已过期失效）
 *    - 通过后返回 AuthContext { userId, email, role, tokenId, tokenKind }
 */
interface TokenJoinRow {
  readonly token_id: string;
  readonly kind: TokenKind;
  readonly user_id: string;
  readonly email: string;
  readonly role: UserRole;
  readonly expires_at: number | null;
  readonly revoked_at: number | null;
}

export function authenticateBearerToken(
  db: Database,
  rawAuthHeader: string | null | undefined,
  now: number = Date.now(),
): AuthContext {
  if (rawAuthHeader === null || rawAuthHeader === undefined || rawAuthHeader === "") {
    throw new AuthError("UNAUTHORIZED", "Missing Authorization header", 401);
  }

  // 严格单一空格 + 非空白 token + 行尾锚定：
  // `Bearer x extra`、`Bearer`、`Bearer `、裸 token、Basic 全部不匹配。
  // 宽松解析（比如 split(" ")[1]）会让 `Bearer x extra` 被当成合法 token 处理。
  const match = /^Bearer ([^\s]+)$/i.exec(rawAuthHeader);
  if (!match) {
    throw new AuthError("UNAUTHORIZED", "Malformed Authorization header", 401);
  }
  const rawToken = match[1]!;

  const row = db
    .query<TokenJoinRow, [string]>(
      `SELECT t.id AS token_id, t.kind, t.user_id, u.email, u.role, t.expires_at, t.revoked_at
       FROM api_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = ?`,
    )
    .get(hashToken(rawToken));

  // 四种失败原因对客户端只暴露一种 401：不告诉调用方"这个 token 存在但过期了"。
  if (!row) {
    throw new AuthError("UNAUTHORIZED", "Invalid or expired token", 401);
  }
  if (row.revoked_at !== null) {
    throw new AuthError("UNAUTHORIZED", "Invalid or expired token", 401);
  }
  if (row.expires_at !== null && row.expires_at <= now) {
    throw new AuthError("UNAUTHORIZED", "Invalid or expired token", 401);
  }

  // 到这里身份完全由服务端查库结果决定，请求里的任何 userId/role 字段都已无关。
  return {
    userId: row.user_id,
    email: row.email,
    role: row.role,
    tokenId: row.token_id,
    tokenKind: row.kind,
  };
}

/**
 * 6. [ISO-02 雏形] 吊销指定令牌（带归属检查）。
 *    要求：
 *    - 只能吊销属于 actorUserId 的令牌（UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL）
 *    - 若受影响行数为 0（不存在、已吊销、或属于其他用户），抛 AuthError("TOKEN_NOT_FOUND", ..., 404)
 *      注意：对“属于其他用户的 token”返回 404 而非 403，避免泄露该 tokenId 是否存在。
 */
export function revokeToken(
  db: Database,
  actorUserId: string,
  tokenId: string,
  now: number = Date.now(),
): void {
  // 归属检查写在 WHERE 里，而不是先 SELECT 出来再比较：
  // 判断和修改是同一条语句，没有中间窗口，也没有"忘了删掉 SELECT 结果"的路径。
  const result = db.run(
    `UPDATE api_tokens SET revoked_at = ?
     WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
    [now, tokenId, actorUserId],
  );

  if (result.changes === 0) {
    // 不存在 / 已吊销 / 属于他人 一律 404：
    // 返回 403 会告诉攻击者"这个 tokenId 真实存在"，构成 ID 枚举信道。
    throw new AuthError("TOKEN_NOT_FOUND", "Token not found", 404);
  }
}
