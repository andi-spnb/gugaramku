import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getSuperadmin } from '@/lib/superadmin/auth';
import { APP_NAME, BACKUP_DIR, PM2_BIN, run, writeAudit } from '@/lib/superadmin/system';

export const dynamic = 'force-dynamic';

const DB_NAME = process.env.SUPERADMIN_DB_NAME || 'gugaramku';

type ActionDef = {
  label: string;
  description: string;
  dangerous: boolean;
  execute: () => Promise<{ ok: boolean; output: string }>;
};

async function backupDatabase(): Promise<{ ok: boolean; output: string }> {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const target = path.join(BACKUP_DIR, `${DB_NAME}-${stamp}.dump`);
  // User postgres tidak boleh menulis ke /root, jadi dump ke /tmp dulu
  // lalu dipindahkan sebagai root.
  const tmpTarget = path.join('/tmp', `${DB_NAME}-${stamp}.dump`);
  const result = await run(
    'runuser',
    ['-u', 'postgres', '--', 'pg_dump', '-Fc', '-f', tmpTarget, DB_NAME],
    120000
  );
  if (!result.ok) {
    await fs.rm(tmpTarget, { force: true });
    return { ok: false, output: result.out || 'pg_dump gagal.' };
  }

  try {
    await fs.rename(tmpTarget, target);
  } catch {
    await fs.copyFile(tmpTarget, target);
    await fs.rm(tmpTarget, { force: true });
  }
  await fs.chmod(target, 0o600);

  // Simpan 7 backup terbaru, sisanya dibuang.
  const files = (await fs.readdir(BACKUP_DIR))
    .filter((f) => f.endsWith('.dump'))
    .sort()
    .reverse();
  const removed: string[] = [];
  for (const old of files.slice(7)) {
    await fs.rm(path.join(BACKUP_DIR, old), { force: true });
    removed.push(old);
  }
  const stat = await fs.stat(target);
  return {
    ok: true,
    output: `Backup dibuat: ${target} (${(stat.size / 1024 / 1024).toFixed(2)} MB).` +
      (removed.length ? ` Dihapus ${removed.length} backup lama.` : ''),
  };
}

const ACTIONS: Record<string, ActionDef> = {
  restart_app: {
    label: 'Restart aplikasi',
    description: 'Menghentikan lalu menyalakan ulang proses gugaramku-web. Pengguna akan terputus sekitar 5 detik.',
    dangerous: true,
    execute: async () => {
      const r = await run(PM2_BIN, ['restart', APP_NAME], 60000);
      return { ok: r.ok, output: r.out };
    },
  },
  reload_app: {
    label: 'Reload aplikasi (tanpa putus)',
    description: 'Memuat ulang worker tanpa memutus koneksi yang sedang berjalan.',
    dangerous: false,
    execute: async () => {
      const r = await run(PM2_BIN, ['reload', APP_NAME], 60000);
      return { ok: r.ok, output: r.out };
    },
  },
  restart_nginx: {
    label: 'Restart nginx',
    description: 'Menyegarkan konfigurasi web server.',
    dangerous: true,
    execute: async () => {
      const check = await run('nginx', ['-t'], 15000);
      if (!check.ok) return { ok: false, output: `Konfigurasi nginx tidak valid:\n${check.out}` };
      const r = await run('systemctl', ['restart', 'nginx'], 30000);
      return { ok: r.ok, output: `nginx -t: OK\n${r.out}` };
    },
  },
  backup_db: {
    label: 'Backup database',
    description: 'Membuat dump terkompresi ke /root/backups, menyimpan 7 backup terakhir.',
    dangerous: false,
    execute: backupDatabase,
  },
  vacuum_db: {
    label: 'Optimalkan database',
    description: 'Menjalankan VACUUM ANALYZE untuk membersihkan ruang dan memperbarui statistik query.',
    dangerous: false,
    execute: async () => {
      const r = await run(
        'runuser',
        ['-u', 'postgres', '--', 'psql', '-d', DB_NAME, '-c', 'VACUUM ANALYZE'],
        120000
      );
      return { ok: r.ok, output: r.out };
    },
  },
  flush_logs: {
    label: 'Kosongkan log aplikasi',
    description: 'Menghapus isi log PM2 agar mudah membaca masalah terbaru.',
    dangerous: false,
    execute: async () => {
      const r = await run(PM2_BIN, ['flush', APP_NAME], 30000);
      return { ok: r.ok, output: r.out };
    },
  },
};

function ipOf(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown';
}

export async function GET() {
  const session = await getSuperadmin();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Tidak terautentikasi.' }, { status: 401 });
  }
  return NextResponse.json({
    success: true,
    data: Object.entries(ACTIONS).map(([key, def]) => ({
      key,
      label: def.label,
      description: def.description,
      dangerous: def.dangerous,
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await getSuperadmin();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Tidak terautentikasi.' }, { status: 401 });
  }

  let body: { action?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Permintaan tidak valid.' }, { status: 400 });
  }

  const action = body.action || '';
  const def = ACTIONS[action];
  if (!def) {
    return NextResponse.json({ success: false, error: 'Aksi tidak dikenal.' }, { status: 400 });
  }

  const startedAt = Date.now();
  let outcome: { ok: boolean; output: string };
  try {
    outcome = await def.execute();
  } catch (error) {
    outcome = { ok: false, output: error instanceof Error ? error.message : 'Aksi gagal.' };
  }

  await writeAudit({
    action,
    detail: `${outcome.ok ? 'ok' : 'gagal'} dalam ${Date.now() - startedAt} ms`,
    ip: ipOf(req),
    ok: outcome.ok,
  });

  return NextResponse.json({
    success: outcome.ok,
    data: { action, label: def.label, durationMs: Date.now() - startedAt },
    output: outcome.output.slice(-4000),
  });
}
