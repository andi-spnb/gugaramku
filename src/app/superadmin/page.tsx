'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Database,
  HardDrive,
  Loader2,
  LogOut,
  MemoryStick,
  Package,
  Play,
  Receipt,
  RefreshCw,
  Server,
  Store,
  Terminal,
  Users,
  XCircle,
} from 'lucide-react';

type Overview = {
  generatedAt: string;
  host: {
    hostname: string;
    uptime: string;
    uptimeSeconds: number;
    load: { one: number; five: number; fifteen: number };
    cpuCount: number;
    disk: { used: number; available: number; usedPercent: number };
    memory: { total: number; used: number };
  };
  services: { postgres: string; nginx: string; databaseReady: boolean };
  app: {
    name: string;
    status: string;
    cpu: number;
    memory: string;
    restarts: number;
    uptime: string;
    pid: number;
  } | null;
  counts: Record<string, number>;
  recentErrors: string[];
};

type ActionItem = {
  key: string;
  label: string;
  description: string;
  dangerous: boolean;
};

const fmtGB = (bytes: number) => `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;

function fmtUptime(seconds: number) {
  if (!seconds) return '-';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (days > 0) return `${days} hari ${hours} jam`;
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours} jam ${minutes} menit`;
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${
        ok
          ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/25'
          : 'bg-rose-500/10 text-rose-300 ring-rose-500/25'
      }`}
    >
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
      {label}
    </span>
  );
}

function Meter({ percent, label }: { percent: number; label: string }) {
  const tone = percent > 90 ? 'bg-rose-500' : percent > 75 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
        <span>{label}</span>
        <span className="font-medium text-slate-300">{percent}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
    </div>
  );
}

export default function SuperadminPage() {
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [logs, setLogs] = useState<{ type: string; lines: string[] }>({ type: 'app', lines: [] });
  const [logType, setLogType] = useState<'app' | 'error' | 'audit'>('app');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);
  const [pending, setPending] = useState<ActionItem | null>(null);
  const [runningKey, setRunningKey] = useState('');
  const [output, setOutput] = useState<{ text: string; ok: boolean; label: string } | null>(null);
  const [toast, setToast] = useState('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const [ov, ac] = await Promise.all([
        fetch('/api/superadmin/overview', { cache: 'no-store' }),
        fetch('/api/superadmin/actions', { cache: 'no-store' }),
      ]);
      if (ov.status === 401) {
        setUnauthorized(true);
        return;
      }
      const ovJson = await ov.json();
      const acJson = await ac.json();
      if (ovJson.success) setOverview(ovJson.data);
      if (acJson.success) setActions(acJson.data);
    } catch {
      setToast('Gagal memuat data server.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLogs = useCallback(async (type: 'app' | 'error' | 'audit') => {
    try {
      const res = await fetch(`/api/superadmin/logs?type=${type}&lines=200`, { cache: 'no-store' });
      if (res.status === 401) {
        setUnauthorized(true);
        return;
      }
      const json = await res.json();
      if (json.success) setLogs({ type, lines: json.data.lines });
    } catch {
      setToast('Gagal memuat log.');
    }
  }, []);

  useEffect(() => {
    load();
    loadLogs('app');
  }, [load, loadLogs]);

  useEffect(() => {
    if (!autoRefresh || unauthorized) return;
    timer.current = setInterval(() => {
      load();
      loadLogs(logType);
    }, 15000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [autoRefresh, unauthorized, load, loadLogs, logType]);

  useEffect(() => {
    if (unauthorized) router.replace('/superadmin/login');
  }, [unauthorized, router]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  async function runAction(item: ActionItem) {
    setPending(null);
    setRunningKey(item.key);
    setOutput(null);
    try {
      const res = await fetch('/api/superadmin/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: item.key }),
      });
      const json = await res.json();
      if (res.status === 401) {
        setUnauthorized(true);
        return;
      }
      setOutput({
        text: json.output || json.error || 'Tidak ada keluaran.',
        ok: Boolean(json.success),
        label: item.label,
      });
      setToast(json.success ? `${item.label}: berhasil.` : `${item.label}: gagal.`);
      await load();
    } catch {
      setOutput({ text: 'Tidak dapat menghubungi server.', ok: false, label: item.label });
    } finally {
      setRunningKey('');
    }
  }

  async function logout() {
    await fetch('/api/superadmin/logout', { method: 'POST' });
    router.replace('/superadmin/login');
  }

  if (loading && !overview) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Memuat status server...
      </div>
    );
  }

  const appOk = overview?.app?.status === 'online';
  const memPercent = overview
    ? Math.round((overview.host.memory.used / Math.max(overview.host.memory.total, 1)) * 100)
    : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Server className="h-5 w-5 text-emerald-400" />
            Kontrol Server
          </h1>
          <p className="mt-0.5 max-w-full truncate text-xs text-slate-400">
            {overview?.host.hostname || 'server'} · diperbarui{' '}
            {overview ? new Date(overview.generatedAt).toLocaleTimeString('id-ID') : '-'}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={() => {
              load();
              loadLogs(logType);
            }}
            className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 sm:h-9 sm:flex-none"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat ulang
          </button>
          <label className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 text-xs text-slate-300 sm:h-9 sm:flex-none">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-emerald-500"
            />
            Otomatis 15 dtk
          </label>
          <button
            type="button"
            onClick={logout}
            className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 px-3 text-xs font-medium text-rose-300 hover:bg-rose-500/10 sm:h-9 sm:flex-none"
          >
            <LogOut className="h-3.5 w-3.5" /> Keluar
          </button>
        </div>
      </header>

      {toast ? (
        <div className="mb-4 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">
          {toast}
        </div>
      ) : null}

      {/* Status utama */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wide text-slate-400">Aplikasi</span>
            <Activity className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mb-2 flex items-center gap-2">
            <StatusPill ok={appOk} label={overview?.app?.status || 'tidak diketahui'} />
          </div>
          <p className="text-xs text-slate-400">
            CPU {overview?.app?.cpu ?? 0}% · RAM {overview?.app?.memory || '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Restart total: {overview?.app?.restarts ?? 0} · PID {overview?.app?.pid || '-'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wide text-slate-400">Load server</span>
            <Cpu className="h-4 w-4 text-slate-500" />
          </div>
          <p className="text-2xl font-semibold">{overview?.host.load?.one?.toFixed(2) ?? '-'}</p>
          <p className="mt-1 text-xs text-slate-400">
            5m {overview?.host.load?.five?.toFixed(2) ?? '-'} · 15m {overview?.host.load?.fifteen?.toFixed(2) ?? '-'} ·{' '}
            {overview?.host.cpuCount ?? '-'} core
          </p>
          <p className="mt-1 text-xs text-slate-500">Hidup {fmtUptime(overview?.host.uptimeSeconds ?? 0)}</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wide text-slate-400">Memori</span>
            <MemoryStick className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mb-2 text-sm font-medium">
            {overview ? `${fmtGB(overview.host.memory.used)} / ${fmtGB(overview.host.memory.total)}` : '-'}
          </p>
          <Meter percent={memPercent} label="terpakai" />
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wide text-slate-400">Disk</span>
            <HardDrive className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mb-2 text-sm font-medium">
            {overview
              ? `${fmtGB(overview.host.disk.used)} / ${fmtGB(overview.host.disk.used + overview.host.disk.available)}`
              : '-'}
          </p>
          <Meter percent={overview?.host.disk.usedPercent ?? 0} label="kapasitas" />
        </div>
      </div>

      {/* Layanan */}
      <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-center gap-2 text-xs uppercase tracking-wide text-slate-400">
          <Database className="h-4 w-4" /> Layanan
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusPill ok={overview?.services.nginx === 'active'} label={`nginx: ${overview?.services.nginx}`} />
          <StatusPill ok={overview?.services.postgres === 'active'} label={`postgres: ${overview?.services.postgres}`} />
          <StatusPill ok={Boolean(overview?.services.databaseReady)} label="koneksi database" />
          <StatusPill ok={appOk} label={`pm2: ${overview?.app?.status || '-'}`} />
        </div>
      </div>

      {/* Data */}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { icon: Users, label: 'Pengguna', key: 'users' },
          { icon: Store, label: 'Cabang', key: 'branches' },
          { icon: Package, label: 'Produk', key: 'products' },
          { icon: Receipt, label: 'Transaksi', key: 'transactions' },
          { icon: Activity, label: 'Log aktivitas', key: 'activityLogs' },
        ].map((item) => (
          <div key={item.key} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <item.icon className="mb-2 h-4 w-4 text-slate-500" />
            <p className="text-lg font-semibold">{overview?.counts?.[item.key] ?? '-'}</p>
            <p className="text-xs text-slate-400">{item.label}</p>
          </div>
        ))}
      </div>

      {/* Aksi */}
      <section className="mt-6">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Play className="h-4 w-4 text-emerald-400" /> Tindakan perbaikan
        </h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {actions.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setPending(item)}
              disabled={Boolean(runningKey)}
              className="group rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-left transition hover:border-emerald-500/40 hover:bg-slate-900 disabled:opacity-50"
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-100">{item.label}</span>
                {runningKey === item.key ? (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                ) : item.dangerous ? (
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 -rotate-90 text-slate-600 group-hover:text-emerald-400" />
                )}
              </div>
              <p className="text-xs leading-relaxed text-slate-400">{item.description}</p>
            </button>
          ))}
        </div>

        {output ? (
          <div className="mt-3 rounded-xl border border-slate-800 bg-black/60 p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className={output.ok ? 'text-emerald-400' : 'text-rose-400'}>
                {output.ok ? 'Berhasil' : 'Gagal'}: {output.label}
              </span>
              <button type="button" onClick={() => setOutput(null)} className="text-slate-500 hover:text-slate-300">
                tutup
              </button>
            </div>
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-300">
              {output.text}
            </pre>
          </div>
        ) : null}
      </section>

      {/* Log */}
      <section className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Terminal className="h-4 w-4 text-emerald-400" /> Log server
          </h2>
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 p-1">
            {(['app', 'error', 'audit'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setLogType(type);
                  loadLogs(type);
                }}
                className={`min-h-10 rounded-md px-3 text-xs font-medium capitalize ${
                  logType === type ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {type === 'app' ? 'aplikasi' : type === 'error' ? 'error' : 'aktivitas admin'}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-80 overflow-auto rounded-xl border border-slate-800 bg-black/60 p-3">
          {logs.lines.length ? (
            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-300">
              {logs.lines.join('\n')}
            </pre>
          ) : (
            <p className="text-xs text-slate-500">Tidak ada baris log.</p>
          )}
        </div>
      </section>

      {/* Konfirmasi aksi */}
      {pending ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5">
            <h3 className="mb-1 text-base font-semibold">{pending.label}</h3>
            <p className="mb-4 text-sm leading-relaxed text-slate-400">{pending.description}</p>
            {pending.dangerous ? (
              <p className="mb-4 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 ring-1 ring-amber-500/25">
                Tindakan ini memengaruhi pengguna yang sedang aktif. Lanjutkan hanya jika memang perlu.
              </p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPending(null)}
                className="h-11 flex-1 rounded-lg border border-slate-700 text-sm font-medium text-slate-300 hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => runAction(pending)}
                className="h-11 flex-1 rounded-lg bg-emerald-500 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Jalankan
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
