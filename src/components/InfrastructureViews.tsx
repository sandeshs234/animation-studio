import React, { useState } from 'react';
import {
  Activity,
  Archive,
  CheckCircle2,
  Cpu,
  Download,
  PlugZap,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  AccentColor,
  AppCatalogItem,
  AuditLogEntry,
  BackupRecord,
  BackupRestoreResult,
  DEFAULT_BRAND_WATERMARK,
  DensityMode,
  HardwareTelemetry,
  IntegrationItem,
  ReleaseArtifact,
  RuntimeItem,
  ThemeMode,
  UpdateCheckReport,
  VersionHistoryEntry,
  WorkstationSettings,
} from '../types/workstation';
import { formatBytes, formatMb, formatShortTime } from '../lib/api';
import { WatermarkSettingsPanel } from './WatermarkSettingsPanel';

/* 1. RUNTIME MANAGER */
export const RuntimeManagerView: React.FC<{
  runtimes: RuntimeItem[];
  onVerifyRuntime: (id: string) => Promise<void>;
}> = ({ runtimes, onVerifyRuntime }) => (
  <div className="space-y-4">
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 text-xs text-slate-500 dark:text-slate-400">
      All runtimes stay isolated inside <code className="font-mono">D:\AI-Workstation-Hub\Runtime</code> so global Python, CUDA, and <code className="font-mono">D:\video agent</code> are untouched.
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {runtimes.map((rt) => (
        <div key={rt.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-slate-500">{rt.kind} · v{rt.version}</span>
            <span className={`text-xs font-medium ${rt.status === 'ready' ? 'text-emerald-500' : 'text-amber-500'}`}>
              {rt.status}
            </span>
          </div>
          <h3 className="text-base font-semibold">{rt.name}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{rt.healthMessage}</p>
          <div className="text-[11px] font-mono text-slate-500 space-y-0.5">
            <div>Isolated: {rt.isolatedPath}</div>
            <div>Detected: {rt.hostDetectedPath || 'Unavailable on host'}</div>
          </div>
          <button
            onClick={() => onVerifyRuntime(rt.id)}
            className="w-full py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
          >
            Re-Verify Runtime Binary
          </button>
        </div>
      ))}
    </div>
  </div>
);

/* 2. INTEGRATION MANAGER */
export const IntegrationManagerView: React.FC<{
  integrations: IntegrationItem[];
  onVerifyIntegration: (id: string) => Promise<void>;
}> = ({ integrations, onVerifyIntegration }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
    {integrations.map((item) => (
      <div key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-slate-500">{item.protocol}</div>
            <h3 className="text-base font-semibold">{item.name}</h3>
          </div>
          <span
            className={`text-xs font-medium ${
              item.status === 'verified' ? 'text-emerald-500' : item.status === 'degraded' ? 'text-amber-500' : 'text-slate-500'
            }`}
          >
            {item.status} {item.latencyMs !== null ? `(${item.latencyMs}ms)` : ''}
          </span>
        </div>
        <div className="text-xs font-mono text-slate-500 truncate">{item.endpointOrPath}</div>
        <p className="text-xs text-slate-600 dark:text-slate-400">{item.details}</p>
        <button
          onClick={() => onVerifyIntegration(item.id)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
        >
          <PlugZap className="w-3.5 h-3.5" /> Verify Real Connection
        </button>
      </div>
    ))}
  </div>
);

/* 3. RESOURCE MONITOR & RESOURCE ESTIMATOR */
export const ResourceMonitorView: React.FC<{
  telemetry: HardwareTelemetry;
  history: Array<{ timestamp: string; cpuPct: number; ramUsedMb: number; vramUsedMb: number | null }>;
  onEstimate: (payload: { estimatedVramMb: number; estimatedRamMb: number; diskRequiredMb: number }) => Promise<{
    verdict: string;
    effectiveVramLimitMb: number;
    effectiveRamAvailMb: number;
    primaryDriveFreeMb: number;
    warnings: string[];
  }>;
}> = ({ telemetry, history, onEstimate }) => {
  const [vramNeed, setVramNeed] = useState(3200);
  const [ramNeed, setRamNeed] = useState(6144);
  const [diskNeed, setDiskNeed] = useState(2200);
  const [estResult, setEstResult] = useState<Awaited<ReturnType<typeof onEstimate>> | null>(null);

  const runEstimate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onEstimate({ estimatedVramMb: vramNeed, estimatedRamMb: ramNeed, diskRequiredMb: diskNeed });
    setEstResult(res);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Sampled Telemetry History */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2"><Activity className="w-4 h-4 ws-accent-text" /> Sampled Host CPU &amp; RAM</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">{history.length} samples</span>
          </div>
          {history.length < 2 ? (
            <div className="h-36 flex items-center justify-center text-xs text-slate-500">
              Collecting live OS samples...
            </div>
          ) : (
            <svg viewBox="0 0 360 110" className="w-full h-36 bg-slate-50 dark:bg-[#111317] rounded-lg border border-slate-200 dark:border-slate-800 p-2">
              <polyline
                fill="none"
                stroke="#06B6D4"
                strokeWidth="2"
                points={history
                  .map((pt, i) => {
                    const x = (i / Math.max(1, history.length - 1)) * 340 + 10;
                    const y = 95 - (pt.cpuPct / 100) * 80;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />
            </svg>
          )}
          <div className="text-xs text-slate-500">{telemetry.gpuTelemetryNote}</div>
        </div>

        {/* Resource Estimator */}
        <form onSubmit={runEstimate} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 ws-accent-text" />
            <h3 className="text-sm font-semibold">Pre-Flight Resource Estimator (RTX 3050 4GB / 16GB RAM)</h3>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block mb-1 text-slate-500">VRAM (MB)</label>
              <input type="number" value={vramNeed} onChange={(e) => setVramNeed(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums" />
            </div>
            <div>
              <label className="block mb-1 text-slate-500">RAM (MB)</label>
              <input type="number" value={ramNeed} onChange={(e) => setRamNeed(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums" />
            </div>
            <div>
              <label className="block mb-1 text-slate-500">Disk (MB)</label>
              <input type="number" value={diskNeed} onChange={(e) => setDiskNeed(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums" />
            </div>
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950">
            Evaluate Workload Safety
          </button>

          {estResult && (
            <div className={`p-3 rounded-lg border text-xs space-y-1 ${
              estResult.verdict === 'safe'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                : estResult.verdict === 'caution'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
            }`}>
              <div className="font-semibold uppercase">Verdict: {estResult.verdict}</div>
              {estResult.warnings.length === 0 ? (
                <div>Workload fits comfortably within configured VRAM, RAM, and free storage limits.</div>
              ) : (
                estResult.warnings.map((w, i) => <div key={i}>• {w}</div>)
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

/* 4. VERSION & UPDATE MANAGER */
export const UpdatesRollbackView: React.FC<{
  apps: AppCatalogItem[];
  history: VersionHistoryEntry[];
  onRepair: (id: string) => Promise<void>;
  onRollback: (id: string) => Promise<void>;
  onUpdate?: (id: string) => Promise<void>;
  onCheckUpdates?: () => Promise<UpdateCheckReport>;
}> = ({ apps, history, onRepair, onRollback, onUpdate, onCheckUpdates }) => {
  const installed = apps.filter((a) => a.installedVersion);
  const [checking, setChecking] = useState(false);
  const [checkReport, setCheckReport] = useState<UpdateCheckReport | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCheck = async () => {
    if (!onCheckUpdates) return;
    setChecking(true);
    try {
      const report = await onCheckUpdates();
      setCheckReport(report);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">Installed Component Versions &amp; Rollback Controls</span>
          {onCheckUpdates && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheck()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking...' : 'Check Updates & Compatibility'}
            </button>
          )}
        </div>

        {checkReport && (
          <div className="px-5 py-3 bg-slate-50 dark:bg-[#111317] border-b border-slate-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              Checked {checkReport.items.length} component(s) on Workstation v{checkReport.workstationVersion}:{' '}
              <strong className="text-emerald-500">{checkReport.compatibleCount} compatible</strong> ·{' '}
              <strong className="text-cyan-400">{checkReport.updatesAvailableCount} update(s) available</strong>
            </span>
            <span className="font-mono text-slate-500">{formatShortTime(checkReport.checkedAt)}</span>
          </div>
        )}

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {installed.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">No isolated applications installed yet.</div>
          ) : (
            installed.map((a) => {
              const hasUpdate = a.installedVersion !== a.latestVersion || a.status === 'update_available';
              return (
                <div key={a.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="text-sm font-medium">{a.name}</div>
                    <div className="text-slate-500 font-mono">
                      Installed: v{a.installedVersion} · Latest: v{a.latestVersion} · Health: {a.healthStatus}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {onUpdate && (
                      <button
                        disabled={busyId === a.id}
                        onClick={async () => {
                          setBusyId(a.id);
                          try {
                            await onUpdate(a.id);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded font-medium ${
                          hasUpdate
                            ? 'ws-accent-bg text-slate-950 font-semibold'
                            : 'border border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5" /> {hasUpdate ? `Update to v${a.latestVersion}` : 'Reinstall Latest'}
                      </button>
                    )}
                    <button onClick={() => void onRepair(a.id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                      <Wrench className="w-3.5 h-3.5" /> Repair
                    </button>
                    <button onClick={() => void onRollback(a.id)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                      <RotateCcw className="w-3.5 h-3.5" /> Rollback
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
        <h3 className="text-sm font-semibold">Version &amp; Update History</h3>
        <div className="space-y-2 text-xs">
          {history.map((h) => (
            <div key={h.id} className="flex items-start justify-between gap-3 py-2 border-b border-slate-200/60 dark:border-slate-800">
              <div>
                <span className="font-medium">{h.componentName}</span> · <span className="font-mono">{h.action} v{h.version}</span>
                <div className="text-slate-500 mt-0.5">{h.notes}</div>
              </div>
              <span className="font-mono text-slate-500 shrink-0">{formatShortTime(h.timestamp)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 5. BACKUP & RESTORE CENTRE */
export const BackupRestoreView: React.FC<{
  backups: BackupRecord[];
  onCreateBackup: (opts: { includeSettings: boolean; includeProjects: boolean; includeRigs: boolean }) => Promise<void>;
  onRestoreBackup: (id: string) => Promise<BackupRestoreResult | void>;
}> = ({ backups, onCreateBackup, onRestoreBackup }) => {
  const [incSettings, setIncSettings] = useState(true);
  const [incProjects, setIncProjects] = useState(true);
  const [incRigs, setIncRigs] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Backup &amp; Restore Centre</h2>
            <p className="text-xs text-slate-500">Creates SHA256-verified ZIP snapshots excluding API keys and secrets, and creates an automatic pre-restore checkpoint before restoring.</p>
          </div>
          <button
            onClick={async () => {
              await onCreateBackup({ includeSettings: incSettings, includeProjects: incProjects, includeRigs: incRigs });
              setMsg('Backup ZIP created and checksummed.');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
          >
            <Archive className="w-3.5 h-3.5" /> Create Verified Backup
          </button>
        </div>
        <div className="flex flex-wrap gap-4 text-xs">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={incSettings} onChange={(e) => setIncSettings(e.target.checked)} className="accent-cyan-500" /> Settings</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={incProjects} onChange={(e) => setIncProjects(e.target.checked)} className="accent-cyan-500" /> Cartoon Projects</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={incRigs} onChange={(e) => setIncRigs(e.target.checked)} className="accent-cyan-500" /> Character Rigs</label>
        </div>
        {msg && <div className="p-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-400">{msg}</div>}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] divide-y divide-slate-200 dark:divide-slate-800">
        {backups.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No backups created yet.</div>
        ) : (
          backups.map((b) => (
            <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="text-sm font-medium font-mono">{b.filename}</div>
                <div className="text-slate-500 font-mono">
                  {formatBytes(b.sizeBytes)} · SHA256: {b.sha256.slice(0, 16)}...
                </div>
              </div>
              <div className="flex gap-2">
                <a href={`/api/backups/download/${b.filename}`} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">Download ZIP</a>
                <button
                  disabled={restoringId === b.id}
                  onClick={async () => {
                    setRestoringId(b.id);
                    try {
                      const res = await onRestoreBackup(b.id);
                      if (res && res.restoredCounts) {
                        setMsg(
                          `Restored ${b.filename}: ${res.restoredCounts.projects} project(s), ${res.restoredCounts.characters} character(s), ${res.restoredCounts.workflows} workflow(s). Safety checkpoint saved as ${res.safetyBackupFilename || 'checkpoint.zip'}.`
                        );
                      } else {
                        setMsg(`Verified SHA256 and restored ${b.filename}.`);
                      }
                    } finally {
                      setRestoringId(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded font-semibold ws-accent-bg text-slate-950"
                >
                  {restoringId === b.id ? 'Restoring...' : 'Verify & Restore'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* 6. SETTINGS */
export const SettingsView: React.FC<{
  settings: WorkstationSettings;
  onSaveSettings: (patch: Partial<WorkstationSettings>) => Promise<void>;
}> = ({ settings, onSaveSettings }) => {
  const [draft, setDraft] = useState(settings);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      await onSaveSettings(draft);
      setSavedMsg('Settings saved to SQLite.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5 max-w-4xl">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6 space-y-5">
        <h2 className="text-base font-semibold">Appearance &amp; Theme</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block mb-1 text-slate-500">Theme</label>
            <select
              value={draft.theme}
              onChange={(e) => {
                const theme = e.target.value as ThemeMode;
                setDraft({ ...draft, theme });
                onSaveSettings({ theme });
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="dark">Dark (Charcoal Default)</option>
              <option value="light">Light</option>
              <option value="system">System</option>
            </select>
          </div>
          <div>
            <label className="block mb-1 text-slate-500">Accent Color</label>
            <select
              value={draft.accent}
              onChange={(e) => {
                const accent = e.target.value as AccentColor;
                setDraft({ ...draft, accent });
                onSaveSettings({ accent });
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="cyan">Electric Cyan</option>
              <option value="cobalt">Studio Cobalt</option>
              <option value="emerald">Terminal Emerald</option>
              <option value="amber">Warm Amber</option>
            </select>
          </div>
          <div>
            <label className="block mb-1 text-slate-500">UI Density</label>
            <select
              value={draft.density}
              onChange={(e) => setDraft({ ...draft, density: e.target.value as DensityMode })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6 space-y-4 text-xs">
        <h2 className="text-base font-semibold">Storage Locations &amp; Security Isolation</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(
            [
              ['Workstation Root', 'storageRoot'],
              ['Applications Directory', 'appsDir'],
              ['Centralized Models Directory', 'modelsDir'],
              ['Workspaces Directory', 'workspacesDir'],
              ['Output Directory', 'outputDir'],
              ['Backups Directory', 'backupsDir'],
            ] as const
          ).map(([label, key]) => (
            <div key={key}>
              <label className="block mb-1 text-slate-500">{label}</label>
              <input
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono"
              />
            </div>
          ))}
        </div>
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Protected Paths (Write Blocked): {settings.protectedPaths.join(', ')}</span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6 space-y-4 text-xs">
        <h2 className="text-base font-semibold">Offline Mode &amp; Resource Limits</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block mb-1 text-slate-500">VRAM Cap (MB)</label>
            <input type="number" value={draft.gpuVramLimitMb} onChange={(e) => setDraft({ ...draft, gpuVramLimitMb: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono" />
          </div>
          <div>
            <label className="block mb-1 text-slate-500">RAM Cap (MB)</label>
            <input type="number" value={draft.ramLimitMb} onChange={(e) => setDraft({ ...draft, ramLimitMb: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono" />
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={draft.offlineMode} onChange={(e) => setDraft({ ...draft, offlineMode: e.target.checked })} className="accent-cyan-500" />
              Offline-First Mode (Block remote APIs)
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={draft.serializeGpuJobs} onChange={(e) => setDraft({ ...draft, serializeGpuJobs: e.target.checked })} className="accent-cyan-500" />
              Serialize Heavy GPU Jobs (1 at a time)
            </label>
          </div>
        </div>

        {errorMsg && <div className="text-rose-400">{errorMsg}</div>}
        {savedMsg && <div className="text-emerald-400">{savedMsg}</div>}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <a
            href="/api/settings/export"
            download="workstation-config-safe.json"
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
          >
            Export Config JSON (No Secrets)
          </a>
          <button type="submit" className="px-5 py-2 font-semibold rounded-lg ws-accent-bg text-slate-950">
            Save Workstation Settings
          </button>
        </div>
      </div>

      <WatermarkSettingsPanel
        value={draft.watermark || DEFAULT_BRAND_WATERMARK}
        onChange={(wm) => setDraft({ ...draft, watermark: wm })}
        onSave={async (wm) => {
          setDraft({ ...draft, watermark: wm });
          await onSaveSettings({ watermark: wm });
          setSavedMsg('Default export watermark settings saved to SQLite.');
        }}
        title="Default Export Brand Watermark Settings"
        subtitle="Global default logo badge, corner placement, and opacity applied across Video Studio and Auto Builder MP4 exports."
        saveLabel="Save Default Watermark"
      />
    </form>
  );
};

/* 7. HELP, DELIVERABLES & DIAGNOSTICS */
export const HelpDiagnosticsView: React.FC<{
  releaseArtifacts: ReleaseArtifact[];
  auditLogs: AuditLogEntry[];
  telemetry: HardwareTelemetry;
  onRebuildRelease: () => Promise<void>;
}> = ({ releaseArtifacts, auditLogs, telemetry, onRebuildRelease }) => {
  const [building, setBuilding] = useState(false);

  return (
    <div className="space-y-6">
      {/* Downloadable Windows Release Deliverables */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">1-Click PC Installer &amp; Windows Release Packages</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Download <code className="font-mono">Local-AI-Workstation-Setup.cmd</code> and double-click for 1-click install, or extract <code className="font-mono">Local-AI-Workstation-Portable.zip</code> to <code className="font-mono">D:\AI-Workstation-Hub</code> and run <code className="font-mono">INSTALL-WORKSTATION.bat</code>.
            </p>
          </div>
          <button
            disabled={building}
            onClick={async () => {
              setBuilding(true);
              try {
                await onRebuildRelease();
              } finally {
                setBuilding(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${building ? 'animate-spin' : ''}`} />
            {building ? 'Packaging...' : 'Rebuild Installer Packages'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {releaseArtifacts.map((art) => (
            <div key={art.filename} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs text-emerald-500 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified Artifact
                </div>
                <h3 className="text-sm font-semibold mt-1">{art.name}</h3>
                <p className="text-xs text-slate-500 mt-1">{art.description}</p>
                <div className="mt-2 text-[11px] font-mono text-slate-500 break-all">
                  {formatBytes(art.sizeBytes)} · SHA256: {art.sha256.slice(0, 16)}...
                </div>
              </div>
              <a
                href={art.downloadUrl}
                download={art.filename}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
              >
                <Download className="w-3.5 h-3.5" /> Download {art.filename}
              </a>
            </div>
          ))}
        </div>

        <div className="p-3 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
          <strong>Offline &amp; EXE Setup Notes:</strong> <code className="font-mono">INSTALL-WORKSTATION.bat</code> automatically provisions Node.js 22 and FFmpeg into <code className="font-mono">Runtime\</code>, registers Desktop/Start Menu shortcuts and Windows Apps &amp; Features uninstaller, and runs the full-stack production server locally. To compile a signed <code className="font-mono">.exe</code> on Windows, run <code className="font-mono">Hub\desktop\installer\BUILD-WINDOWS-EXE.bat</code>.
        </div>
      </section>

      {/* Hardware Compatibility & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-2 text-xs">
          <h3 className="text-sm font-semibold">Hardware Compatibility Report ({telemetry.targetProfile.name})</h3>
          <p className="text-slate-500">Target GPU: {telemetry.targetProfile.gpu} ({formatMb(telemetry.targetProfile.vramMb)} VRAM) · {formatMb(telemetry.targetProfile.ramMb)} RAM.</p>
          <ul className="space-y-1.5 pt-2 text-slate-400">
            <li>• <strong>Optimal:</strong> 2D Puppet Rigging, FFmpeg MP4 Export, Piper TTS (Nepali/English), Whisper Small, Rhubarb Lip Sync, Qwen2.5-3B Q4_K_M.</li>
            <li>• <strong>Constrained (4GB VRAM):</strong> ComfyUI SD 1.5 with <code className="font-mono">--lowvram</code> and serialized GPU queue.</li>
            <li>• <strong>Not Recommended:</strong> FLUX.1 12B, 7B+ FP16 LLMs, or long un-tiled diffusion video renders.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-2">
          <h3 className="text-sm font-semibold">Security &amp; Audit Logs</h3>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {auditLogs.slice(0, 15).map((l) => (
              <div key={l.id} className="py-1.5 flex justify-between gap-2">
                <span className="truncate"><strong className="font-mono">{l.level}</strong> [{l.category}] {l.message}</span>
                <span className="font-mono text-slate-500 shrink-0">{formatShortTime(l.timestamp)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
