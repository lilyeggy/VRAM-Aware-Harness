import type { Database } from "bun:sqlite";

export type FileMap = Record<string, string | Uint8Array>;
export type Tree = Record<string, string>;

export interface CommitInput {
  readonly workspaceId: string;
  readonly branch: string;
  readonly files: FileMap;
  readonly message?: string;
  /** undefined = no check; null = expect an empty branch; string = compare-and-swap. */
  readonly expectedHead?: string | null;
  readonly idempotencyKey?: string;
  readonly now?: number;
}

export interface CommitResult {
  readonly commitId: string;
  readonly workspaceId: string;
  readonly branch: string;
  readonly parentCommit: string | null;
  readonly tree: Tree;
  readonly created: boolean;
}

export interface CheckpointInput {
  readonly id: string;
  readonly runId: string;
  readonly attemptId: string;
  readonly sandboxSnapshotRef: string;
  readonly workspaceId: string;
  readonly branch: string;
  readonly commitIdempotencyKey: string;
  readonly now?: number;
}

export interface CheckpointState {
  readonly checkpointId: string;
  readonly status: "pending" | "committed" | "unknown" | "discarded";
  readonly workspaceCommitId: string | null;
}

export class StaleHeadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaleHeadError";
  }
}

export class BranchNotFoundError extends Error {
  constructor(workspaceId: string, branch: string) {
    super(`Branch ${branch} not found in workspace ${workspaceId}`);
    this.name = "BranchNotFoundError";
  }
}

export class CheckpointNotFoundError extends Error {
  constructor(id: string) {
    super(`Checkpoint ${id} not found`);
    this.name = "CheckpointNotFoundError";
  }
}

function sha256(data: string | Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

function toBytes(value: string | Uint8Array): Uint8Array {
  return typeof value === "string" ? new TextEncoder().encode(value) : value;
}

function canonicalTree(tree: Tree): string {
  const ordered: Tree = {};
  for (const path of Object.keys(tree).sort()) {
    ordered[path] = tree[path]!;
  }
  return JSON.stringify(ordered);
}

export function createBranch(
  db: Database,
  workspaceId: string,
  name: string,
  baseCommit: string | null = null,
  now: number = Date.now(),
): void {
  db.run(
    `INSERT INTO workspace_branches (workspace_id, name, head_commit, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (workspace_id, name) DO NOTHING`,
    [workspaceId, name, baseCommit, now, now],
  );
}

export function forkBranch(
  db: Database,
  workspaceId: string,
  from: string,
  to: string,
  now: number = Date.now(),
): void {
  const head = getBranchHead(db, workspaceId, from);
  createBranch(db, workspaceId, to, head, now);
}

export function getBranchHead(db: Database, workspaceId: string, branch: string): string | null {
  const row = db
    .query<{ head_commit: string | null }, [string, string]>(
      "SELECT head_commit FROM workspace_branches WHERE workspace_id = ? AND name = ?",
    )
    .get(workspaceId, branch);
  if (!row) {
    throw new BranchNotFoundError(workspaceId, branch);
  }
  return row.head_commit;
}

interface CommitRow {
  id: string;
  workspace_id: string;
  branch: string;
  parent_commit: string | null;
  tree_json: string;
  message: string;
  idempotency_key: string | null;
  created_at: number;
}

function toCommitResult(row: CommitRow, created: boolean): CommitResult {
  return {
    commitId: row.id,
    workspaceId: row.workspace_id,
    branch: row.branch,
    parentCommit: row.parent_commit,
    tree: JSON.parse(row.tree_json) as Tree,
    created,
  };
}

/**
 * Captures a file map as an immutable, deduplicated tree and publishes it as a
 * Commit on a Branch with compare-and-swap on the branch head.
 *
 * Safety properties:
 * - object bytes are written once per content hash (INSERT OR IGNORE);
 * - a stale expectedHead aborts the whole transaction;
 * - a repeated idempotencyKey returns the existing Commit instead of writing.
 */
export function commitWorkspace(db: Database, input: CommitInput): CommitResult {
  const now = input.now ?? Date.now();
  const message = input.message ?? "Apply filesystem changes";

  const tx = db.transaction((): CommitResult => {
    if (input.idempotencyKey !== undefined) {
      const existing = db
        .query<CommitRow, [string, string]>(
          `SELECT * FROM workspace_commits
           WHERE workspace_id = ? AND idempotency_key = ?`,
        )
        .get(input.workspaceId, input.idempotencyKey);
      if (existing) {
        return toCommitResult(existing, false);
      }
    }

    const parent = getBranchHead(db, input.workspaceId, input.branch);
    if (input.expectedHead !== undefined && input.expectedHead !== parent) {
      throw new StaleHeadError(
        `Expected head ${String(input.expectedHead)}, found ${String(parent)}`,
      );
    }

    const tree: Tree = {};
    for (const path of Object.keys(input.files).sort()) {
      const bytes = toBytes(input.files[path]!);
      const hash = sha256(bytes);
      db.run(
        "INSERT OR IGNORE INTO workspace_objects (hash, size, bytes) VALUES (?, ?, ?)",
        [hash, bytes.byteLength, bytes],
      );
      tree[path] = hash;
    }

    const treeJson = canonicalTree(tree);
    const commitId = `cmt_${sha256(
      JSON.stringify([
        input.workspaceId,
        input.branch,
        parent,
        treeJson,
        message,
        input.idempotencyKey ?? null,
      ]),
    )}`;

    db.run(
      `INSERT INTO workspace_commits
         (id, workspace_id, branch, parent_commit, tree_json, message, idempotency_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        commitId,
        input.workspaceId,
        input.branch,
        parent,
        treeJson,
        message,
        input.idempotencyKey ?? null,
        now,
      ],
    );

    const moved = db.run(
      `UPDATE workspace_branches
         SET head_commit = ?, updated_at = ?
       WHERE workspace_id = ? AND name = ?
         AND COALESCE(head_commit, '') = COALESCE(?, '')`,
      [commitId, now, input.workspaceId, input.branch, parent],
    );
    if (moved.changes !== 1) {
      throw new StaleHeadError("Branch head moved during commit");
    }

    return {
      commitId,
      workspaceId: input.workspaceId,
      branch: input.branch,
      parentCommit: parent,
      tree,
      created: true,
    };
  });

  return tx();
}

export function readFile(db: Database, commitId: string, path: string): Uint8Array | null {
  const commit = db
    .query<{ tree_json: string }, [string]>(
      "SELECT tree_json FROM workspace_commits WHERE id = ?",
    )
    .get(commitId);
  if (!commit) {
    return null;
  }
  const tree = JSON.parse(commit.tree_json) as Tree;
  const hash = tree[path];
  if (!hash) {
    return null;
  }
  const object = db
    .query<{ bytes: Uint8Array }, [string]>(
      "SELECT bytes FROM workspace_objects WHERE hash = ?",
    )
    .get(hash);
  return object ? new Uint8Array(object.bytes) : null;
}

function findCommitByKey(
  db: Database,
  workspaceId: string,
  idempotencyKey: string,
): string | null {
  const row = db
    .query<{ id: string }, [string, string]>(
      "SELECT id FROM workspace_commits WHERE workspace_id = ? AND idempotency_key = ?",
    )
    .get(workspaceId, idempotencyKey);
  return row?.id ?? null;
}

function getCheckpointRow(db: Database, id: string): CheckpointRow | null {
  return (
    db
      .query<CheckpointRow, [string]>("SELECT * FROM checkpoints WHERE id = ?")
      .get(id) ?? null
  );
}

interface CheckpointRow {
  id: string;
  run_id: string;
  attempt_id: string;
  sandbox_snapshot_ref: string;
  workspace_id: string;
  branch: string;
  commit_idempotency_key: string;
  workspace_commit_id: string | null;
  status: CheckpointState["status"];
  created_at: number;
  updated_at: number;
}

/**
 * Binds a compute snapshot (sandbox snapshot reference) to a durable workspace
 * commit. If the commit is not visible yet, the checkpoint is recorded as
 * "unknown" — the outcome must be resolved by querying, never by redoing it.
 */
export function createCheckpoint(db: Database, input: CheckpointInput): CheckpointState {
  const now = input.now ?? Date.now();
  const existing = getCheckpointRow(db, input.id);
  if (existing) {
    return {
      checkpointId: existing.id,
      status: existing.status,
      workspaceCommitId: existing.workspace_commit_id,
    };
  }

  const commitId = findCommitByKey(db, input.workspaceId, input.commitIdempotencyKey);
  const status: CheckpointState["status"] = commitId ? "committed" : "unknown";

  db.run(
    `INSERT INTO checkpoints
       (id, run_id, attempt_id, sandbox_snapshot_ref, workspace_id, branch,
        commit_idempotency_key, workspace_commit_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.id,
      input.runId,
      input.attemptId,
      input.sandboxSnapshotRef,
      input.workspaceId,
      input.branch,
      input.commitIdempotencyKey,
      commitId,
      status,
      now,
      now,
    ],
  );

  return { checkpointId: input.id, status, workspaceCommitId: commitId };
}

/**
 * Resolves an unclear checkpoint by querying the store.
 * - commit found: mark committed;
 * - commit absent: mark pending (safe to retry the capture), never commit blindly.
 */
export function resolveCheckpoint(
  db: Database,
  checkpointId: string,
  now: number = Date.now(),
): CheckpointState {
  const row = getCheckpointRow(db, checkpointId);
  if (!row) {
    throw new CheckpointNotFoundError(checkpointId);
  }
  if (row.status === "committed" || row.status === "discarded") {
    return {
      checkpointId: row.id,
      status: row.status,
      workspaceCommitId: row.workspace_commit_id,
    };
  }

  const commitId = findCommitByKey(db, row.workspace_id, row.commit_idempotency_key);
  const status: CheckpointState["status"] = commitId ? "committed" : "pending";
  db.run("UPDATE checkpoints SET status = ?, workspace_commit_id = ?, updated_at = ? WHERE id = ?", [
    status,
    commitId,
    now,
    checkpointId,
  ]);
  return { checkpointId, status, workspaceCommitId: commitId };
}
