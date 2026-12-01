import { Database } from "bun:sqlite";
import { MIGRATIONS, type Migration } from "./migrations.ts";

export function applyMigrations(
  db: Database,
  migrations: readonly Migration[] = MIGRATIONS,
): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const applied = new Set(
    db
      .query<{ version: number }, []>("SELECT version FROM schema_migrations")
      .all()
      .map((row) => row.version),
  );

  const ordered = [...migrations].sort((a, b) => a.version - b.version);

  for (const migration of ordered) {
    if (applied.has(migration.version)) {
      continue;
    }

    const runOne = db.transaction(() => {
      db.exec(migration.sql);
      db.run(
        "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
        [migration.version, migration.name, Date.now()],
      );
    });

    runOne();
  }
}

export function openDatabase(filename: string = ":memory:"): Database {
  const db = new Database(filename, { create: true });

  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  if (filename !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }

  applyMigrations(db);
  return db;
}
