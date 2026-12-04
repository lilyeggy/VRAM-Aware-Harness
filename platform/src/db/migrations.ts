export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: "001_core_schema",
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
        created_at INTEGER NOT NULL
      );

      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id),
        UNIQUE (id, user_id)
      );

      CREATE INDEX idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE workspaces (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        root_path TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id),
        UNIQUE (id, user_id)
      );

      CREATE INDEX idx_workspaces_user_id ON workspaces(user_id);

      CREATE TABLE runs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        workspace_id TEXT,
        prompt TEXT NOT NULL,
        status TEXT NOT NULL CHECK (
          status IN ('accepted', 'queued', 'running', 'completed', 'failed', 'cancelled')
        ),
        wait_reason TEXT,
        error_message TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (session_id, user_id) REFERENCES sessions(id, user_id),
        FOREIGN KEY (workspace_id, user_id) REFERENCES workspaces(id, user_id)
      );

      CREATE INDEX idx_runs_user_id ON runs(user_id);
      CREATE INDEX idx_runs_status ON runs(status);

      CREATE TABLE attempts (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
        status TEXT NOT NULL CHECK (
          status IN ('running', 'completed', 'failed', 'cancelled')
        ),
        started_at INTEGER NOT NULL,
        finished_at INTEGER,
        error_message TEXT,
        FOREIGN KEY (run_id) REFERENCES runs(id),
        UNIQUE (run_id, attempt_no)
      );

      CREATE INDEX idx_attempts_run_id ON attempts(run_id);

      CREATE TABLE run_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        attempt_id TEXT,
        seq INTEGER NOT NULL CHECK (seq >= 1),
        type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (run_id) REFERENCES runs(id),
        FOREIGN KEY (attempt_id) REFERENCES attempts(id),
        UNIQUE (run_id, seq)
      );

      CREATE INDEX idx_run_events_run_id_seq ON run_events(run_id, seq);

      CREATE TRIGGER trg_run_events_no_update
      BEFORE UPDATE ON run_events
      BEGIN
        SELECT RAISE(ABORT, 'run_events is append-only');
      END;

      CREATE TRIGGER trg_run_events_no_delete
      BEFORE DELETE ON run_events
      BEGIN
        SELECT RAISE(ABORT, 'run_events is append-only');
      END;
    `,
  },
  {
    version: 2,
    name: "002_auth_tokens",
    sql: `
      CREATE TABLE api_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('session', 'api_key')),
        name TEXT NOT NULL,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at INTEGER,
        revoked_at INTEGER,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );

      CREATE INDEX idx_api_tokens_user_id ON api_tokens(user_id);
      CREATE INDEX idx_api_tokens_token_hash ON api_tokens(token_hash);
    `,
  },
  {
    version: 3,
    name: "003_workspace_store_and_checkpoints",
    sql: `
      CREATE TABLE workspace_objects (
        hash TEXT PRIMARY KEY,
        size INTEGER NOT NULL,
        bytes BLOB NOT NULL
      );

      CREATE TABLE workspace_branches (
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        head_commit TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (workspace_id, name),
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
        FOREIGN KEY (head_commit) REFERENCES workspace_commits(id)
      );

      CREATE TABLE workspace_commits (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        branch TEXT NOT NULL,
        parent_commit TEXT,
        tree_json TEXT NOT NULL,
        message TEXT NOT NULL,
        idempotency_key TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
        FOREIGN KEY (parent_commit) REFERENCES workspace_commits(id),
        UNIQUE (workspace_id, idempotency_key)
      );

      CREATE INDEX idx_workspace_commits_branch
        ON workspace_commits(workspace_id, branch, created_at);

      CREATE TABLE checkpoints (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        attempt_id TEXT NOT NULL,
        sandbox_snapshot_ref TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        branch TEXT NOT NULL,
        commit_idempotency_key TEXT NOT NULL,
        workspace_commit_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('pending', 'committed', 'unknown', 'discarded')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (run_id) REFERENCES runs(id),
        FOREIGN KEY (attempt_id) REFERENCES attempts(id),
        FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
        FOREIGN KEY (workspace_commit_id) REFERENCES workspace_commits(id),
        UNIQUE (run_id, attempt_id)
      );
    `,
  },
];
