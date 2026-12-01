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
];
