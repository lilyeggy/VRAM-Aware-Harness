import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyMigrations, openDatabase } from "../../src/db/client.ts";
import { MIGRATIONS } from "../../src/db/migrations.ts";

describe("db schema and migrations (T1)", () => {
  test("creates core tables and records applied migration version", () => {
    const db = openDatabase(":memory:");
    try {
      const tables = db
        .query<{ name: string }, []>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all()
        .map((row) => row.name);

      expect(tables).toEqual([
        "api_tokens",
        "attempts",
        "checkpoints",
        "run_events",
        "runs",
        "schema_migrations",
        "sessions",
        "users",
        "workspace_branches",
        "workspace_commits",
        "workspace_objects",
        "workspaces",
      ]);

      const migrations = db
        .query<{ version: number; name: string }, []>(
          "SELECT version, name FROM schema_migrations ORDER BY version",
        )
        .all();

      expect(migrations).toEqual([
        { version: 1, name: "001_core_schema" },
        { version: 2, name: "002_auth_tokens" },
        { version: 3, name: "003_workspace_store_and_checkpoints" },
      ]);
    } finally {
      db.close();
    }
  });

  test("re-opening the same file database is idempotent and preserves rows", () => {
    const dir = mkdtempSync(join(tmpdir(), "platform-db-"));
    const dbPath = join(dir, "platform.sqlite");
    const now = Date.now();

    try {
      const first = openDatabase(dbPath);
      first.run(
        "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
        ["usr_1", "alice@example.com", "hash_placeholder", "user", now],
      );
      first.close();

      // Re-open triggers migrations again; must not fail or drop existing data.
      const second = openDatabase(dbPath);
      try {
        const journalMode = second
          .query<{ journal_mode: string }, []>("PRAGMA journal_mode")
          .get();
        expect(journalMode?.journal_mode.toLowerCase()).toBe("wal");

        const user = second
          .query<{ id: string; email: string }, [string]>(
            "SELECT id, email FROM users WHERE id = ?",
          )
          .get("usr_1");
        expect(user).toEqual({ id: "usr_1", email: "alice@example.com" });

        const migrationCount = second
          .query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM schema_migrations")
          .get();
        expect(migrationCount?.cnt).toBe(MIGRATIONS.length);
      } finally {
        second.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("enforces foreign keys and rejects orphan run or invalid status (negative control)", () => {
    const db = openDatabase(":memory:");
    const now = Date.now();

    try {
      // Negative control 1: PRAGMA foreign_keys must be ON
      const fk = db.query<{ foreign_keys: number }, []>("PRAGMA foreign_keys").get();
      expect(fk?.foreign_keys).toBe(1);

      // Negative control 2: inserting a run with non-existent user_id / session_id must fail
      expect(() => {
        db.run(
          `INSERT INTO runs (id, user_id, session_id, prompt, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ["run_orphan", "usr_missing", "ses_missing", "hello", "accepted", now, now],
        );
      }).toThrow();

      // Insert valid user + session
      db.run(
        "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
        ["usr_1", "alice@example.com", "hash_placeholder", "user", now],
      );
      db.run(
        "INSERT INTO sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        ["ses_1", "usr_1", "default", now, now],
      );

      // Negative control 3: invalid run status must be rejected by CHECK constraint
      expect(() => {
        db.run(
          `INSERT INTO runs (id, user_id, session_id, prompt, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ["run_bad_status", "usr_1", "ses_1", "hello", "bogus_status", now, now],
        );
      }).toThrow();

      // Negative control 4: duplicate user email must be rejected by UNIQUE constraint
      expect(() => {
        db.run(
          "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
          ["usr_2", "alice@example.com", "hash_other", "user", now],
        );
      }).toThrow();
    } finally {
      db.close();
    }
  });

  test("enforces unique (run_id, seq) on append-only run_events and unique (run_id, attempt_no) on attempts", () => {
    const db = openDatabase(":memory:");
    const now = Date.now();

    try {
      db.run(
        "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
        ["usr_1", "alice@example.com", "hash", "user", now],
      );
      db.run(
        "INSERT INTO sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        ["ses_1", "usr_1", "default", now, now],
      );
      db.run(
        `INSERT INTO runs (id, user_id, session_id, prompt, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ["run_1", "usr_1", "ses_1", "check", "accepted", now, now],
      );

      db.run(
        `INSERT INTO attempts (id, run_id, attempt_no, status, started_at)
         VALUES (?, ?, ?, ?, ?)`,
        ["att_1", "run_1", 1, "running", now],
      );

      expect(() => {
        db.run(
          `INSERT INTO attempts (id, run_id, attempt_no, status, started_at)
           VALUES (?, ?, ?, ?, ?)`,
          ["att_dup", "run_1", 1, "running", now],
        );
      }).toThrow();

      db.run(
        `INSERT INTO run_events (run_id, attempt_id, seq, type, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ["run_1", "att_1", 1, "run.accepted", "{}", now],
      );

      expect(() => {
        db.run(
          `INSERT INTO run_events (run_id, attempt_id, seq, type, payload_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          ["run_1", "att_1", 1, "run.queued", "{}", now],
        );
      }).toThrow();

      // Negative control: run_events is append-only (REC-02) — UPDATE and DELETE must be blocked
      expect(() => {
        db.run("UPDATE run_events SET type = 'tampered' WHERE run_id = ?", ["run_1"]);
      }).toThrow();
      expect(() => {
        db.run("DELETE FROM run_events WHERE run_id = ?", ["run_1"]);
      }).toThrow();
    } finally {
      db.close();
    }
  });

  test("rejects cross-user session or workspace reference on runs (ISO-02/03 DB invariant)", () => {
    const db = openDatabase(":memory:");
    const now = Date.now();

    try {
      db.run(
        "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
        ["usr_a", "a@example.com", "hash_a", "user", now],
      );
      db.run(
        "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
        ["usr_b", "b@example.com", "hash_b", "user", now],
      );
      db.run(
        "INSERT INTO sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        ["ses_a", "usr_a", "A session", now, now],
      );
      db.run(
        "INSERT INTO sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        ["ses_b", "usr_b", "B session", now, now],
      );
      db.run(
        "INSERT INTO workspaces (id, user_id, name, root_path, created_at) VALUES (?, ?, ?, ?, ?)",
        ["ws_a", "usr_a", "A ws", "/tmp/ws-a", now],
      );

      // User B cannot attach a run to User A's session
      expect(() => {
        db.run(
          `INSERT INTO runs (id, user_id, session_id, prompt, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ["run_cross_ses", "usr_b", "ses_a", "hijack", "accepted", now, now],
        );
      }).toThrow();

      // User B cannot attach a run to User A's workspace even with B's own session
      expect(() => {
        db.run(
          `INSERT INTO runs (id, user_id, session_id, workspace_id, prompt, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ["run_cross_ws", "usr_b", "ses_b", "ws_a", "hijack", "accepted", now, now],
        );
      }).toThrow();

      // User B with own session and NULL workspace_id still succeeds
      db.run(
        `INSERT INTO runs (id, user_id, session_id, workspace_id, prompt, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ["run_b_ok", "usr_b", "ses_b", null, "legit", "accepted", now, now],
      );
      const row = db
        .query<{ id: string }, [string]>("SELECT id FROM runs WHERE id = ?")
        .get("run_b_ok");
      expect(row?.id).toBe("run_b_ok");
    } finally {
      db.close();
    }
  });

  test("applies incremental forward migrations and rolls back atomically on failure", () => {
    const db = openDatabase(":memory:");
    const baseVersions = MIGRATIONS.map((m) => m.version);
    const nextVersion = Math.max(...baseVersions) + 1;

    try {
      const brokenMigrations = [
        ...MIGRATIONS,
        {
          version: nextVersion,
          name: "999_broken",
          sql: `
            CREATE TABLE partial_table (id TEXT PRIMARY KEY);
            THIS IS INVALID SQL;
          `,
        },
      ];

      expect(() => applyMigrations(db, brokenMigrations)).toThrow();

      // Partial DDL must have been rolled back and nextVersion must not be recorded
      const partialTable = db
        .query<{ name: string }, []>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'partial_table'",
        )
        .get();
      expect(partialTable).toBeNull();

      const versionsAfterFailure = db
        .query<{ version: number }, []>(
          "SELECT version FROM schema_migrations ORDER BY version",
        )
        .all()
        .map((r) => r.version);
      expect(versionsAfterFailure).toEqual(baseVersions);

      // Valid forward migration applies cleanly on top of existing versions
      applyMigrations(db, [
        ...MIGRATIONS,
        {
          version: nextVersion,
          name: "999_valid_ext",
          sql: "CREATE TABLE ext_probe (id TEXT PRIMARY KEY);",
        },
      ]);

      const versionsAfterSuccess = db
        .query<{ version: number }, []>(
          "SELECT version FROM schema_migrations ORDER BY version",
        )
        .all()
        .map((r) => r.version);
      expect(versionsAfterSuccess).toEqual([...baseVersions, nextVersion]);
    } finally {
      db.close();
    }
  });
});
