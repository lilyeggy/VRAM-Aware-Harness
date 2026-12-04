import { describe, expect, test } from "bun:test";
import { openDatabase } from "../../src/db/client.ts";
import {
  StaleHeadError,
  commitWorkspace,
  createBranch,
  createCheckpoint,
  forkBranch,
  getBranchHead,
  readFile,
  resolveCheckpoint,
} from "../../src/workspace/store.ts";

function seed(db: ReturnType<typeof openDatabase>): void {
  const now = Date.now();
  db.run(
    "INSERT INTO users (id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
    ["usr_1", "ws@example.com", "hash", "user", now],
  );
  db.run(
    "INSERT INTO sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ["ses_1", "usr_1", "s", now, now],
  );
  db.run(
    "INSERT INTO workspaces (id, user_id, name, root_path, created_at) VALUES (?, ?, ?, ?, ?)",
    ["ws_1", "usr_1", "w", "/tmp/ws", now],
  );
  db.run(
    `INSERT INTO runs (id, user_id, session_id, prompt, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ["run_1", "usr_1", "ses_1", "p", "running", now, now],
  );
  db.run(
    "INSERT INTO attempts (id, run_id, attempt_no, status, started_at) VALUES (?, ?, ?, ?, ?)",
    ["att_1", "run_1", 1, "running", now],
  );
}

describe("workspace store (T1, LayerFS-inspired)", () => {
  test("commits content-addressed objects and deduplicates identical bytes across paths", () => {
    const db = openDatabase(":memory:");
    seed(db);
    createBranch(db, "ws_1", "agent");

    const result = commitWorkspace(db, {
      workspaceId: "ws_1",
      branch: "agent",
      files: { "a.txt": "hello", "b.txt": "hello", "c.txt": "world" },
      message: "first",
      idempotencyKey: "k1",
    });

    expect(result.created).toBe(true);
    expect(result.parentCommit).toBeNull();
    expect(Object.keys(result.tree).sort()).toEqual(["a.txt", "b.txt", "c.txt"]);
    expect(result.tree["a.txt"]).toBe(result.tree["b.txt"]);
    expect(result.tree["a.txt"]).not.toBe(result.tree["c.txt"]);

    const objectCount = db
      .query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM workspace_objects")
      .get();
    expect(objectCount?.cnt).toBe(2);
    expect(new TextDecoder().decode(readFile(db, result.commitId, "a.txt")!)).toBe("hello");
    expect(getBranchHead(db, "ws_1", "agent")).toBe(result.commitId);
  });

  test("forking a branch reuses history and child commits never move the parent", () => {
    const db = openDatabase(":memory:");
    seed(db);
    createBranch(db, "ws_1", "agent");

    const c1 = commitWorkspace(db, {
      workspaceId: "ws_1",
      branch: "agent",
      files: { "a.txt": "v1" },
      idempotencyKey: "c1",
    });
    forkBranch(db, "ws_1", "agent", "child");

    const c2 = commitWorkspace(db, {
      workspaceId: "ws_1",
      branch: "child",
      files: { "a.txt": "v2" },
      idempotencyKey: "c2",
      expectedHead: c1.commitId,
    });

    expect(c2.parentCommit).toBe(c1.commitId);
    expect(getBranchHead(db, "ws_1", "agent")).toBe(c1.commitId);
    expect(getBranchHead(db, "ws_1", "child")).toBe(c2.commitId);
    expect(new TextDecoder().decode(readFile(db, c1.commitId, "a.txt")!)).toBe("v1");
    expect(new TextDecoder().decode(readFile(db, c2.commitId, "a.txt")!)).toBe("v2");
  });

  test("rejects a stale expected head without moving the branch or writing a commit (CAS)", () => {
    const db = openDatabase(":memory:");
    seed(db);
    createBranch(db, "ws_1", "agent");
    const c1 = commitWorkspace(db, {
      workspaceId: "ws_1",
      branch: "agent",
      files: { "a.txt": "v1" },
      idempotencyKey: "c1",
    });

    expect(() =>
      commitWorkspace(db, {
        workspaceId: "ws_1",
        branch: "agent",
        files: { "a.txt": "stale" },
        idempotencyKey: "c2",
        expectedHead: "cmt_does_not_exist",
      }),
    ).toThrow(StaleHeadError);

    expect(getBranchHead(db, "ws_1", "agent")).toBe(c1.commitId);
    const commits = db
      .query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM workspace_commits")
      .get();
    expect(commits?.cnt).toBe(1);
  });

  test("is idempotent by key: a repeated commit returns the existing commit and writes nothing", () => {
    const db = openDatabase(":memory:");
    seed(db);
    createBranch(db, "ws_1", "agent");

    const first = commitWorkspace(db, {
      workspaceId: "ws_1",
      branch: "agent",
      files: { "a.txt": "v1" },
      idempotencyKey: "same-key",
    });
    const objectsAfterFirst = db
      .query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM workspace_objects")
      .get()?.cnt;

    const second = commitWorkspace(db, {
      workspaceId: "ws_1",
      branch: "agent",
      files: { "a.txt": "v1" },
      idempotencyKey: "same-key",
    });

    expect(second.created).toBe(false);
    expect(second.commitId).toBe(first.commitId);
    expect(
      db.query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM workspace_commits").get()?.cnt,
    ).toBe(1);
    expect(
      db.query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM workspace_objects").get()?.cnt,
    ).toBe(objectsAfterFirst);
  });

  test("checkpoint resolves an unknown commit outcome by querying, never by redoing the commit", () => {
    const db = openDatabase(":memory:");
    seed(db);
    createBranch(db, "ws_1", "agent");

    // Outcome unknown: no commit with this key exists yet
    const pending = createCheckpoint(db, {
      id: "ckpt_1",
      runId: "run_1",
      attemptId: "att_1",
      sandboxSnapshotRef: "snap_1",
      workspaceId: "ws_1",
      branch: "agent",
      commitIdempotencyKey: "ckpt-key",
    });
    expect(pending.status).toBe("unknown");
    expect(pending.workspaceCommitId).toBeNull();

    expect(resolveCheckpoint(db, "ckpt_1").status).toBe("pending");
    expect(
      db.query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM workspace_commits").get()?.cnt,
    ).toBe(0);

    // The commit actually happened; resolution discovers it instead of re-running
    const committed = commitWorkspace(db, {
      workspaceId: "ws_1",
      branch: "agent",
      files: { "a.txt": "v1" },
      idempotencyKey: "ckpt-key",
    });
    const resolved = resolveCheckpoint(db, "ckpt_1");
    expect(resolved.status).toBe("committed");
    expect(resolved.workspaceCommitId).toBe(committed.commitId);
    expect(
      db.query<{ cnt: number }, []>("SELECT COUNT(*) AS cnt FROM workspace_commits").get()?.cnt,
    ).toBe(1);
  });
});
