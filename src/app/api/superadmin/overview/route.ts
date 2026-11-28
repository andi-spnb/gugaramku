import os from 'node:os';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSuperadmin } from '@/lib/superadmin/auth';
import { APP_NAME, PM2_BIN, PM2_LOG_DIR, run, tailFile } from '@/lib/superadmin/system';

export const dynamic = 'force-dynamic';

function df(bytes?: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Number(bytes);
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export async function GET() {
  const session = await getSuperadmin();
  if (!session) {
    return NextResponse.json({ success: false, error: 'Tidak terautentikasi.' }, { status: 401 });
  }

  const disk = await run(`df`, ['-B1', '/'], 10000);
  const mem = await run(`free`, ['-b'], 10000);
  const uptime = await run(`uptime`, [], 10000);
  const svc = await run(`systemctl`, ['is-active', 'postgresql', 'nginx'], 15000);
  const pm2 = await run(PM2_BIN, ['jlist'], 20000);
  const db = await run(`pg_isready`, [], 10000);

  const load = os.loadavg();
  const cpuCount = os.cpus().length;
  const uptimeSeconds = Math.round(os.uptime());

  const diskLine = disk.out.split('\n')[1]?.split(/\s+/) || [];
  const memLine = mem.out.split('\n')[1]?.split(/\s+/) || [];
  const [postgresState, nginxState] = svc.out.split('\n').map((s) => s.trim());

  let app: {
    name: string; status: string; cpu: number; memory: string;
    restarts: number; uptime: string; pid: number; restartsExceed: boolean;
  } | null = null;
  try {
    const list = JSON.parse(pm2.out) as Array<{
      name: string;
      pm2_env: { status: string; restart_time?: number; unstable_restarts?: number; pm_uptime?: number };
      monit: { cpu?: number; memory?: number };
      pid?: number;
    }>;
    const item = list.find((x) => x.name === APP_NAME) || list[0];
    if (item) {
      app = {
        name: item.name,
        status: item.pm2_env.status,
        cpu: typeof item.monit.cpu === 'number' ? item.monit.cpu : 0,
        memory: df(item.monit.memory),
        restarts: item.pm2_env.restart_time ?? 0,
        uptime: item.pm2_env.pm_uptime ? new Date(item.pm2_env.pm_uptime).toISOString() : '',
        pid: item.pid ?? 0,
        restartsExceed: Boolean(item.pm2_env.unstable_restarts),
      };
    }
  } catch {
    app = null;
  }

  // Jumlah baris data penting untuk konteks operasional.
  let counts: Record<string, number> = {};
  try {
    const [users, branches, products, transactions, activityLogs] = await Promise.all([
      prisma.user.count(),
      prisma.cabang.count(),
      prisma.produk.count(),
      prisma.transaksi.count().catch(() => 0),
      prisma.logAktivitas.count().catch(() => 0),
    ]);
    counts = { users, branches, products, transactions, activityLogs };
  } catch {
    counts = {};
  }

  const errorLines = await tailFile(`${PM2_LOG_DIR}/gugaramku-error-0.log`, 25);

  const hostname = await (async () => {
    try {
      const fs = await import('node:fs');
      return (await fs.promises.readFile('/etc/hostname', 'utf8')).trim();
    } catch {
      return '';
    }
  })();

  return NextResponse.json(
    {
      success: true,
      data: {
        generatedAt: new Date().toISOString(),
        host: {
          hostname,
          uptime: uptime.out,
          uptimeSeconds,
          load: { one: Number(load[0].toFixed(2)), five: Number(load[1].toFixed(2)), fifteen: Number(load[2].toFixed(2)) },
          cpuCount,
          disk: {
            used: Number(diskLine[2]) || 0,
            available: Number(diskLine[3]) || 0,
            usedPercent: Number((diskLine[4] || '0%').replace('%', '')) || 0,
          },
          memory: { total: Number(memLine[1]) || 0, used: Number(memLine[2]) || 0 },
        },
        services: {
          postgres: postgresState || 'unknown',
          nginx: nginxState || 'unknown',
          databaseReady: db.ok,
        },
        app,
        counts,
        recentErrors: errorLines,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
