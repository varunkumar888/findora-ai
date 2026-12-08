import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, 'migrations');

export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}

export function runMigrations(db: DatabaseSync): { applied: string[]; currentVersion: number } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db
    .prepare('SELECT version, filename FROM schema_migrations ORDER BY version ASC')
    .all() as Array<{ version: number; filename: string }>;
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort();

  const newlyApplied: string[] = [];

  for (const filename of files) {
    const version = Number(filename.split('_')[0]);
    if (appliedVersions.has(version)) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
    const disableFk = sql.includes('-- pragma:disable-fk');
    if (disableFk) {
      db.exec('PRAGMA foreign_keys = OFF;');
    }
    db.exec('BEGIN;');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version, filename) VALUES (?, ?)').run(
        version,
        filename,
      );
      db.exec('COMMIT;');
      newlyApplied.push(filename);
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      if (disableFk) {
        db.exec('PRAGMA foreign_keys = ON;');
      }
    }
  }

  const latest = db
    .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
    .get() as { version: number };

  return { applied: newlyApplied, currentVersion: latest.version };
}
