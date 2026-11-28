import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const NODE_BIN_DIR = path.dirname(process.execPath);

export const PM2_BIN = process.env.PM2_BIN || path.join(NODE_BIN_DIR, 'pm2');
export const APP_NAME = process.env.PM2_APP_NAME || 'gugaramku-web';
export const PM2_LOG_DIR = process.env.PM2_LOG_DIR || '/root/.pm2/logs';
export const BACKUP_DIR = process.env.BACKUP_DIR || '/root/backups';
export const AUDIT_LOG = process.env.SUPERADMIN_AUDIT_LOG || '/root/gugaramku/logs/superadmin-audit.log';

export type ExecResult = { ok: boolean; code: number; out: string };

/**
 * Jalankan perintah tanpa shell (execFile), hanya dengan argv tetap.
 * Tidak ada input pengguna yang masuk ke baris perintah.
 */
export function run(
  file: string,
  args: string[],
  timeoutMs = 20000
): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, PATH: `${NODE_BIN_DIR}:${process.env.PATH || ''}` },
      },
      (error, stdout, stderr) => {
        const out = `${stdout || ''}${stderr || ''}`.trim();
        const code = error && typeof (error as NodeJS.ErrnoException).code === 'number'
          ? Number((error as NodeJS.ErrnoException).code)
          : error
            ? 1
            : 0;
        resolve({ ok: !error, code, out });
      }
    );
  });
}

/** Baca N baris terakhir dari sebuah file log tanpa memuat seluruh file. */
export async function tailFile(file: string, lines: number): Promise<string[]> {
  const limit = Math.min(Math.max(lines, 1), 500);
  let handle: fs.FileHandle | undefined;
  try {
    const stat = await fs.stat(file);
    const readSize = Math.min(stat.size, 256 * 1024);
    handle = await fs.open(file, 'r');
    const buffer = Buffer.alloc(readSize);
    await handle.read(buffer, 0, readSize, stat.size - readSize);
    const text = buffer.toString('utf8');
    const parts = text.split('\n').filter((line) => line.trim().length > 0);
    return parts.slice(-limit);
  } catch {
    return [];
  } finally {
    if (handle) await handle.close();
  }
}

/** Catat aksi superadmin ke berkas audit (JSON lines). */
export async function writeAudit(entry: {
  action: string;
  detail?: string;
  ip?: string;
  ok: boolean;
}): Promise<void> {
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n';
  try {
    await fs.mkdir(path.dirname(AUDIT_LOG), { recursive: true });
    await fs.appendFile(AUDIT_LOG, line, 'utf8');
  } catch {
    // Audit tidak boleh menggagalkan aksi utama.
  }
}
