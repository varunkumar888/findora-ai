import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase, runMigrations } from '../db/database.js';
import { loadConfig } from '../config.js';

export function measureDirectoryBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isFile()) {
      total += fs.statSync(full).size;
    } else if (entry.isDirectory()) {
      total += measureDirectoryBytes(full);
    }
  }
  return total;
}

export function checkDatabaseIntegrity(db: DatabaseSync): {
  integrityOk: boolean;
  integrityResult: string;
  fkViolationsCount: number;
} {
  const ic = db.prepare('PRAGMA integrity_check;').get() as { integrity_check: string };
  const fkc = db.prepare('PRAGMA foreign_key_check;').all() as Array<Record<string, unknown>>;
  const integrityResult = ic?.integrity_check ?? 'unknown';
  return {
    integrityOk: integrityResult === 'ok' && fkc.length === 0,
    integrityResult,
    fkViolationsCount: fkc.length,
  };
}

export interface BackupManifest {
  createdAt: string;
  backupDir: string;
  backupDbPath: string;
  backupUploadsDir: string;
  databaseBytes: number;
  uploadedFilesCount: number;
  uploadedBytes: number;
  integrityOk: boolean;
}

/**
 * Creates a transactionally consistent hot snapshot of SQLite (`VACUUM INTO`)
 * alongside all uploaded evidence files without stopping or mutating the live DB.
 */
export function createConsistentBackup(params: {
  databasePath: string;
  uploadStorageDir: string;
  backupRootDir: string;
}): BackupManifest {
  if (!fs.existsSync(params.databasePath)) {
    throw new Error(`Source SQLite database does not exist: ${params.databasePath}`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.resolve(params.backupRootDir, `backup-${stamp}`);
  const backupDbPath = path.join(backupDir, 'findora.sqlite');
  const backupUploadsDir = path.join(backupDir, 'uploads');

  fs.mkdirSync(backupDir, { recursive: true });
  fs.mkdirSync(backupUploadsDir, { recursive: true });

  const db = openDatabase(params.databasePath);
  try {
    const escaped = backupDbPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}';`);
  } finally {
    db.close();
  }

  const verifyDb = openDatabase(backupDbPath);
  let integrityOk: boolean;
  try {
    integrityOk = checkDatabaseIntegrity(verifyDb).integrityOk;
  } finally {
    verifyDb.close();
  }

  if (!integrityOk) {
    throw new Error(`Backup integrity check failed on ${backupDbPath}`);
  }

  let uploadedFilesCount = 0;
  if (fs.existsSync(params.uploadStorageDir)) {
    for (const entry of fs.readdirSync(params.uploadStorageDir, { withFileTypes: true })) {
      if (entry.isFile()) {
        fs.copyFileSync(
          path.join(params.uploadStorageDir, entry.name),
          path.join(backupUploadsDir, entry.name),
        );
        uploadedFilesCount += 1;
      }
    }
  }

  const databaseBytes = fs.statSync(backupDbPath).size;
  const uploadedBytes = measureDirectoryBytes(backupUploadsDir);
  const manifest: BackupManifest = {
    createdAt: new Date().toISOString(),
    backupDir,
    backupDbPath,
    backupUploadsDir,
    databaseBytes,
    uploadedFilesCount,
    uploadedBytes,
    integrityOk,
  };

  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

/**
 * Restores a backup archive into an isolated directory (NEVER overwriting the live DB)
 * and runs migrations, integrity checks, FK checks, and table row count checks.
 */
export function verifyRestoreInIsolatedDir(params: {
  backupDir: string;
  restoreWorkDir: string;
}): {
  ok: boolean;
  integrityOk: boolean;
  migrationVersion: number;
  restoredUploadsCount: number;
  counts: {
    users: number;
    reports: number;
    verificationSessions: number;
    handovers: number;
    notifications: number;
  };
} {
  const srcDb = path.join(params.backupDir, 'findora.sqlite');
  const srcUploads = path.join(params.backupDir, 'uploads');
  if (!fs.existsSync(srcDb)) {
    throw new Error(`Backup SQLite snapshot missing at ${srcDb}`);
  }

  fs.mkdirSync(params.restoreWorkDir, { recursive: true });
  const targetDbPath = path.join(params.restoreWorkDir, 'restored.sqlite');
  const targetUploadsDir = path.join(params.restoreWorkDir, 'uploads');
  fs.mkdirSync(targetUploadsDir, { recursive: true });

  fs.copyFileSync(srcDb, targetDbPath);
  let restoredUploadsCount = 0;
  if (fs.existsSync(srcUploads)) {
    for (const entry of fs.readdirSync(srcUploads, { withFileTypes: true })) {
      if (entry.isFile()) {
        fs.copyFileSync(
          path.join(srcUploads, entry.name),
          path.join(targetUploadsDir, entry.name),
        );
        restoredUploadsCount += 1;
      }
    }
  }

  const db = openDatabase(targetDbPath);
  try {
    const mig = runMigrations(db);
    const check = checkDatabaseIntegrity(db);
    const countOf = (table: string) =>
      (db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number }).cnt;

    return {
      ok: check.integrityOk,
      integrityOk: check.integrityOk,
      migrationVersion: mig.currentVersion,
      restoredUploadsCount,
      counts: {
        users: countOf('users'),
        reports: countOf('reports'),
        verificationSessions: countOf('verification_sessions'),
        handovers: countOf('handovers'),
        notifications: countOf('notifications'),
      },
    };
  } finally {
    db.close();
  }
}

if (process.argv[1]?.endsWith('backupRestore.ts') || process.argv[1]?.endsWith('backupRestore.js')) {
  const mode = process.argv[2] ?? 'backup';
  const config = loadConfig();
  const backupRoot = path.resolve(path.dirname(config.databasePath), 'backups');

  if (mode === 'backup') {
    const manifest = createConsistentBackup({
      databasePath: config.databasePath,
      uploadStorageDir: config.uploadStorageDir,
      backupRootDir: backupRoot,
    });
    console.log(JSON.stringify({ ok: true, action: 'backup', manifest }, null, 2));
  } else if (mode === 'check') {
    const db = openDatabase(config.databasePath);
    try {
      const check = checkDatabaseIntegrity(db);
      console.log(JSON.stringify({ ok: check.integrityOk, ...check }, null, 2));
      if (!check.integrityOk) process.exit(1);
    } finally {
      db.close();
    }
  }
}
