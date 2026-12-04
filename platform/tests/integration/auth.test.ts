import { describe, expect, test } from "bun:test";
import { createAppHandler } from "../../src/api/app.ts";
import { hashToken } from "../../src/auth/service.ts";
import { openDatabase } from "../../src/db/client.ts";

interface TestServer {
  readonly baseUrl: string;
  readonly db: ReturnType<typeof openDatabase>;
  setNow(ts: number): void;
  close(): void;
}

function startTestServer(initialNow = 1_700_000_000_000): TestServer {
  let currentNow = initialNow;
  const db = openDatabase(":memory:");
  const server = Bun.serve({
    port: 0,
    fetch: createAppHandler(db, { now: () => currentNow }),
  });

  return {
    baseUrl: `http://127.0.0.1:${server.port}`,
    db,
    setNow(ts: number) {
      currentNow = ts;
    },
    close() {
      server.stop(true);
      db.close();
    },
  };
}

describe("auth HTTP + SQLite integration (T1, ISO-01)", () => {
  test("register -> login -> /auth/me succeeds and never persists plaintext password or token", async () => {
    const srv = startTestServer();
    try {
      const regRes = await fetch(`${srv.baseUrl}/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "  Alice@Example.COM ",
          password: "correct-horse-battery",
          // Attacker tries to self-escalate role on registration
          role: "admin",
        }),
      });
      expect(regRes.status).toBe(201);
      const regBody = (await regRes.json()) as {
        user: { id: string; email: string; role: string; passwordHash?: string };
      };
      expect(regBody.user.email).toBe("alice@example.com");
      expect(regBody.user.role).toBe("user");
      expect(regBody.user.passwordHash).toBeUndefined();

      // DB must store password hash, never plaintext password
      const userRow = srv.db
        .query<{ password_hash: string }, [string]>(
          "SELECT password_hash FROM users WHERE id = ?",
        )
        .get(regBody.user.id);
      expect(userRow).not.toBeNull();
      expect(userRow!.password_hash).not.toBe("correct-horse-battery");
      expect(userRow!.password_hash.startsWith("$argon2")).toBe(true);

      // Login with normalized email
      const loginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "alice@example.com",
          password: "correct-horse-battery",
        }),
      });
      expect(loginRes.status).toBe(200);
      const loginBody = (await loginRes.json()) as {
        user: { id: string; email: string };
        token: { tokenId: string; token: string; kind: string };
      };
      expect(loginBody.token.kind).toBe("session");
      expect(loginBody.token.token.startsWith("pat_ses_")).toBe(true);
      expect(loginBody.token.token.length).toBeGreaterThanOrEqual(72);

      // DB must store SHA-256 digest, never plaintext token
      const tokenRow = srv.db
        .query<{ token_hash: string }, [string]>(
          "SELECT token_hash FROM api_tokens WHERE id = ?",
        )
        .get(loginBody.token.tokenId);
      expect(tokenRow).not.toBeNull();
      expect(tokenRow!.token_hash).not.toBe(loginBody.token.token);
      expect(tokenRow!.token_hash).toBe(hashToken(loginBody.token.token));
      expect(tokenRow!.token_hash).toMatch(/^[0-9a-f]{64}$/);

      // /auth/me resolves trusted identity from Authorization header
      const meRes = await fetch(`${srv.baseUrl}/auth/me`, {
        headers: { authorization: `Bearer ${loginBody.token.token}` },
      });
      expect(meRes.status).toBe(200);
      const meBody = (await meRes.json()) as {
        auth: {
          userId: string;
          email: string;
          role: string;
          tokenId: string;
          tokenKind: string;
        };
      };
      expect(meBody.auth).toEqual({
        userId: regBody.user.id,
        email: "alice@example.com",
        role: "user",
        tokenId: loginBody.token.tokenId,
        tokenKind: "session",
      });
    } finally {
      srv.close();
    }
  });

  test("rejects spoofed identity headers, missing/malformed Authorization, and tampered token (ISO-01 negative control)", async () => {
    const srv = startTestServer();
    try {
      const regRes = await fetch(`${srv.baseUrl}/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "alice@example.com", password: "password-1234" }),
      });
      const { user } = (await regRes.json()) as { user: { id: string } };

      const loginRes = await fetch(`${srv.baseUrl}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "alice@example.com", password: "password-1234" }),
      });
      const { token } = (await loginRes.json()) as { token: { token: string } };

      // 1. Spoofed X-User-Id header without Bearer token must be rejected
      const spoofed = await fetch(`${srv.baseUrl}/auth/me?userId=${user.id}`, {
        headers: { "x-user-id": user.id },
      });
      expect(spoofed.status).toBe(401);

      // 2. Non-Bearer scheme or malformed Authorization header must be rejected
      for (const badHeader of [
        "",
        "Basic dXNlcjpwYXNz",
        "Bearer",
        "Bearer ",
        `Bearer ${token.token} extra`,
        token.token,
      ]) {
        const res = await fetch(`${srv.baseUrl}/auth/me`, {
          headers: { authorization: badHeader },
        });
        expect(res.status).toBe(401);
      }

      // 3. Flipping 1 character of a valid token must be rejected
      const lastChar = token.token.slice(-1);
      const tampered = token.token.slice(0, -1) + (lastChar === "a" ? "b" : "a");
      const tamperedRes = await fetch(`${srv.baseUrl}/auth/me`, {
        headers: { authorization: `Bearer ${tampered}` },
      });
      expect(tamperedRes.status).toBe(401);
    } finally {
      srv.close();
    }
  });

  test("prevents email enumeration on login and rejects duplicate registration / weak password", async () => {
    const srv = startTestServer();
    try {
      // Weak password rejected
      const weak = await fetch(`${srv.baseUrl}/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "bob@example.com", password: "short" }),
      });
      expect(weak.status).toBe(400);

      // First register succeeds
      const first = await fetch(`${srv.baseUrl}/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "bob@example.com", password: "strong-password-1" }),
      });
      expect(first.status).toBe(201);

      // Duplicate register (different case) -> 409
      const dup = await fetch(`${srv.baseUrl}/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "BOB@EXAMPLE.COM", password: "another-password-2" }),
      });
      expect(dup.status).toBe(409);

      // Wrong password vs non-existent email must produce identical status and error payload
      const wrongPass = await fetch(`${srv.baseUrl}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "bob@example.com", password: "wrong-password-1" }),
      });
      const unknownEmail = await fetch(`${srv.baseUrl}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong-password-1" }),
      });

      expect(wrongPass.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(await wrongPass.json()).toEqual(await unknownEmail.json());
    } finally {
      srv.close();
    }
  });

  test("supports API key issuance, immediate revocation, expiration, and cross-user revoke isolation", async () => {
    const t0 = 1_700_000_000_000;
    const srv = startTestServer(t0);
    try {
      // Register Alice and Bob
      const regA = await fetch(`${srv.baseUrl}/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "alice@example.com", password: "alice-password-1" }),
      });
      const { user: alice } = (await regA.json()) as { user: { id: string } };

      await fetch(`${srv.baseUrl}/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "bob@example.com", password: "bob-password-123" }),
      });

      const loginA = await fetch(`${srv.baseUrl}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "alice@example.com", password: "alice-password-1" }),
      });
      const { token: aliceSession } = (await loginA.json()) as {
        token: { tokenId: string; token: string };
      };

      const loginB = await fetch(`${srv.baseUrl}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "bob@example.com", password: "bob-password-123" }),
      });
      const { token: bobSession } = (await loginB.json()) as {
        token: { tokenId: string; token: string };
      };

      // Alice issues a short-lived API key (60s TTL); even if body tries to spoof userId, owner stays Alice
      const keyRes = await fetch(`${srv.baseUrl}/auth/tokens`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${aliceSession.token}`,
        },
        body: JSON.stringify({ name: "ci-runner", ttlMs: 60_000, userId: "usr_spoofed" }),
      });
      expect(keyRes.status).toBe(201);
      const { token: apiKey } = (await keyRes.json()) as {
        token: { tokenId: string; token: string; kind: string };
      };
      expect(apiKey.kind).toBe("api_key");
      expect(apiKey.token.startsWith("pat_key_")).toBe(true);

      // Works before expiry
      const meBefore = await fetch(`${srv.baseUrl}/auth/me`, {
        headers: { authorization: `Bearer ${apiKey.token}` },
      });
      expect(meBefore.status).toBe(200);
      const meBeforeBody = (await meBefore.json()) as {
        auth: { userId: string; tokenKind: string };
      };
      expect(meBeforeBody.auth.userId).toBe(alice.id);
      expect(meBeforeBody.auth.tokenKind).toBe("api_key");

      // Bob CANNOT revoke Alice's API key (404, and key still works)
      const crossRevoke = await fetch(`${srv.baseUrl}/auth/tokens/${apiKey.tokenId}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${bobSession.token}` },
      });
      expect(crossRevoke.status).toBe(404);

      const stillValid = await fetch(`${srv.baseUrl}/auth/me`, {
        headers: { authorization: `Bearer ${apiKey.token}` },
      });
      expect(stillValid.status).toBe(200);

      // Advance clock past TTL -> API key must be rejected immediately
      srv.setNow(t0 + 60_000);
      const afterExpiry = await fetch(`${srv.baseUrl}/auth/me`, {
        headers: { authorization: `Bearer ${apiKey.token}` },
      });
      expect(afterExpiry.status).toBe(401);

      // Alice revokes her own session token -> immediate 401 on subsequent request
      const revokeOwn = await fetch(`${srv.baseUrl}/auth/tokens/${aliceSession.tokenId}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${aliceSession.token}` },
      });
      expect(revokeOwn.status).toBe(200);

      const afterRevoke = await fetch(`${srv.baseUrl}/auth/me`, {
        headers: { authorization: `Bearer ${aliceSession.token}` },
      });
      expect(afterRevoke.status).toBe(401);
    } finally {
      srv.close();
    }
  });
});
