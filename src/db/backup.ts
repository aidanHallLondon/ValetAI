import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import type Database from "better-sqlite3";
import { db } from "./index";

export interface BackupMetadata {
  filename: string;
  filePath: string;
  sizeBytes: number;
  uncompressedSizeBytes?: number;
  createdAt: string;
}

const DEFAULT_BACKUP_DIR = path.resolve(process.cwd(), "data", "backups");

/**
 * Ensures the backup directory exists.
 */
export function ensureBackupDir(dir: string = DEFAULT_BACKUP_DIR): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * Creates a compressed SQLite online backup snapshot (.db.gz).
 * Uses SQLite's online backup API so no locks block readers or writers.
 */
export async function createDatabaseBackup(
  options: {
    destinationDir?: string;
    database?: Database.Database;
    keepCount?: number;
  } = {}
): Promise<BackupMetadata> {
  const dir = options.destinationDir || DEFAULT_BACKUP_DIR;
  ensureBackupDir(dir);

  const database = options.database || db;
  const now = new Date();
  const timestamp = now
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace("T", "_")
    .replace("Z", "");
  const baseName = `valet-backup_${timestamp}`;
  const tempPath = path.join(dir, `${baseName}.tmp.db`);
  const finalFilename = `${baseName}.db.gz`;
  const finalGzPath = path.join(dir, finalFilename);

  try {
    // 1. Perform SQLite online backup to temp file
    await database.backup(tempPath);
    const uncompressedSize = fs.statSync(tempPath).size;

    // 2. Compress backup with Gzip
    await pipeline(
      fs.createReadStream(tempPath),
      zlib.createGzip({ level: 9 }),
      fs.createWriteStream(finalGzPath)
    );

    const compressedSize = fs.statSync(finalGzPath).size;

    // 3. Remove temporary uncompressed file
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }

    // 4. Prune old backups
    cleanupOldBackups(options.keepCount ?? 10, dir);

    console.log(
      `[Database Backup] Created backup ${finalFilename} (${(compressedSize / 1024 / 1024).toFixed(2)} MB, compressed from ${(uncompressedSize / 1024 / 1024).toFixed(2)} MB)`
    );

    return {
      filename: finalFilename,
      filePath: finalGzPath,
      sizeBytes: compressedSize,
      uncompressedSizeBytes: uncompressedSize,
      createdAt: now.toISOString(),
    };
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {}
    }
    console.error("[Database Backup] Failed to create database backup:", err);
    throw err;
  }
}

/**
 * Lists all existing database backup files sorted by creation time descending.
 */
export function listDatabaseBackups(
  options: { destinationDir?: string } = {}
): BackupMetadata[] {
  const dir = options.destinationDir || DEFAULT_BACKUP_DIR;
  if (!fs.existsSync(dir)) {
    return [];
  }

  const files = fs.readdirSync(dir);
  const backups: BackupMetadata[] = [];

  for (const file of files) {
    if (file.endsWith(".db.gz")) {
      const fullPath = path.join(dir, file);
      try {
        const stat = fs.statSync(fullPath);
        backups.push({
          filename: file,
          filePath: fullPath,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        });
      } catch {}
    }
  }

  return backups.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Returns the most recent database backup metadata or null.
 */
export function getLatestBackup(
  options: { destinationDir?: string } = {}
): BackupMetadata | null {
  const backups = listDatabaseBackups(options);
  return backups[0] || null;
}

/**
 * Retains the latest N backups and removes older snapshot files.
 */
export function cleanupOldBackups(
  keepCount: number = 10,
  dir: string = DEFAULT_BACKUP_DIR
): number {
  const backups = listDatabaseBackups({ destinationDir: dir });
  if (backups.length <= keepCount) {
    return 0;
  }

  const toRemove = backups.slice(keepCount);
  let removedCount = 0;

  for (const b of toRemove) {
    try {
      if (fs.existsSync(b.filePath)) {
        fs.unlinkSync(b.filePath);
        removedCount++;
      }
    } catch (err) {
      console.warn(`[Database Backup] Failed to delete old backup ${b.filename}:`, err);
    }
  }

  return removedCount;
}

let backupTimer: NodeJS.Timeout | null = null;

/**
 * Schedules recurring automated database backups.
 */
export function startAutomatedBackups(
  intervalHours: number = 24
): NodeJS.Timeout {
  if (backupTimer) {
    clearInterval(backupTimer);
  }

  const intervalMs = intervalHours * 60 * 60 * 1000;
  console.log(
    `[Database Backup] Automated backup scheduler registered (interval=${intervalHours}h)`
  );

  backupTimer = setInterval(() => {
    void createDatabaseBackup().catch((err) => {
      console.error("[Database Backup] Automated scheduled backup failed:", err);
    });
  }, intervalMs);

  return backupTimer;
}

