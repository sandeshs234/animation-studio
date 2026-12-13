import React from 'react';
import {
  Activity,
  Bot,
  Cpu,
  Download,
  Film,
  FolderPlus,
  HardDrive,
  Layers,
  Package,
  Search,
  ShieldCheck,
  Thermometer,
} from 'lucide-react';
import {
  AppCatalogItem,
  AuditLogEntry,
  DownloadJob,
  HardwareTelemetry,
  ModelItem,
  NavSectionId,
  ReleaseArtifact,
  StudioProject,
  TaskQueueJob,
  WorkstationSettings,
} from '../types/workstation';
import { formatBytes, formatMb, formatShortTime } from '../lib/api';

interface HomeDashboardProps {
  settings: WorkstationSettings;
  telemetry: HardwareTelemetry;
  apps: AppCatalogItem[];
  models: ModelItem[];
  tasks: TaskQueueJob[];
  downloads: DownloadJob[];
  projects: StudioProject[];
  auditLogs: AuditLogEntry[];
  releaseArtifacts: ReleaseArtifact[];
  onNavigate: (section: NavSectionId, focusItemId?: string) => void;
  onRunAudit: () => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  settings,
  telemetry,
  apps,
  models,
  tasks,
  downloads,
  projects,
  auditLogs,
  releaseArtifacts,
  onNavigate,
  onRunAudit,
}) => {
  const installedApps = apps.filter((a) => a.status === 'installed');
  const installedModels = models.filter((m) => m.status === 'installed' || m.status === 'imported');
  const activeTasks = tasks.filter((t) => t.status === 'running' || t.status === 'queued');
  const recommendedApps = apps.filter((a) => a.status === 'not_installed' && a.recommendedTier === 'recommended');
  const repairNeeded = apps.filter((a) => a.healthStatus === 'needs_repair' || a.status === 'update_available');

  const ramPct = telemetry.ramTotalMb > 0 ? Math.round((telemetry.ramUsedMb / telemetry.ramTotalMb) * 100) : 0;
  const vramPct =
    telemetry.vramTotalMb && telemetry.vramUsedMb !== null
      ? Math.round((telemetry.vramUsedMb / telemetry.vramTotalMb) * 100)
      : null;

  const portableArtifact = releaseArtifacts.find((r) => r.filename === 'Local-AI-Workstation-Portable.zip');
  const oneClickArtifact = releaseArtifacts.find((r) => r.filename === 'Local-AI-Workstation-Setup.cmd');

  return (
    <div className="space-y-6">
      {/* Top Hero Welcome Bar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{settings.firstRunCompleted ? 'Ready' : 'Initial Setup Available'}</span>
              <span aria-hidden="true">·</span>
              <span>{settings.offlineMode ? 'Offline Mode Active' : telemetry.networkOnline ? 'Online' : 'Network Offline'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{installedApps.length} apps installed</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{installedModels.length} local models</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{activeTasks.length} active tasks</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight mt-1.5">
              Your Local AI Workstation
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
              Isolated desktop environment tuned for 4GB VRAM and 16GB RAM workflows. Existing directory{' '}
              <code className="text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#111317] font-mono">
                D:\video agent
              </code>{' '}
              is protected.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {oneClickArtifact && (
              <a
                href={oneClickArtifact.downloadUrl}
                download={oneClickArtifact.filename}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold ws-accent-bg text-slate-950 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                1-Click PC Installer (.cmd)
              </a>
            )}
            {portableArtifact && (
              <a
                href={portableArtifact.downloadUrl}
                download={portableArtifact.filename}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  oneClickArtifact
                    ? 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]'
                    : 'ws-accent-bg text-slate-950'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                Portable ZIP ({formatBytes(portableArtifact.sizeBytes)})
              </a>
            )}
            <button
              onClick={onRunAudit}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 ws-accent-text" />
              Run Hardware Audit
            </button>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-5 pt-5 border-t border-slate-200 dark:border-slate-800">
          <button
            onClick={() => onNavigate('auto-builder')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-cyan-500/10 border border-cyan-500/40 text-cyan-700 dark:text-cyan-300 hover:border-cyan-500 transition-colors"
          >
            <Bot className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Auto AI Director</span>
          </button>
          <button
            onClick={() => onNavigate('applications')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors"
          >
            <Search className="w-3.5 h-3.5 ws-accent-text shrink-0" />
            <span className="truncate">Search Apps</span>
          </button>
          <button
            onClick={() => onNavigate('models')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors"
          >
            <Layers className="w-3.5 h-3.5 ws-accent-text shrink-0" />
            <span className="truncate">Browse Models</span>
          </button>
          <button
            onClick={() => onNavigate('video-studio')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors"
          >
            <Film className="w-3.5 h-3.5 ws-accent-text shrink-0" />
            <span className="truncate">Open Video Studio</span>
          </button>
          <button
            onClick={() => onNavigate('projects')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 ws-accent-text shrink-0" />
            <span className="truncate">Create Project</span>
          </button>
          <button
            onClick={() => onNavigate('models')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors"
          >
            <Package className="w-3.5 h-3.5 ws-accent-text shrink-0" />
            <span className="truncate">Import Model</span>
          </button>
          <button
            onClick={() => onNavigate('resource-monitor')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-colors"
          >
            <Activity className="w-3.5 h-3.5 ws-accent-text shrink-0" />
            <span className="truncate">Check Compatibility</span>
          </button>
        </div>
      </section>

      {/* Hardware Telemetry Cards */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">Live Hardware Telemetry</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {telemetry.osPlatform} {telemetry.osRelease} · {telemetry.architecture}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* CPU */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5"><Cpu className="w-3.5 h-3.5" /> CPU Load</span>
              <span className="font-mono tabular-nums">{telemetry.cpuCores} cores</span>
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
              {telemetry.cpuUtilizationPct !== null ? `${telemetry.cpuUtilizationPct}%` : 'Unavailable'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">{telemetry.cpuModel}</div>
          </div>

          {/* GPU */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>GPU Utilization</span>
              <span>{telemetry.gpuTelemetryAvailable ? 'nvidia-smi' : 'No host GPU'}</span>
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
              {telemetry.gpuUtilizationPct !== null ? `${telemetry.gpuUtilizationPct}%` : 'Unavailable'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
              {telemetry.gpuTelemetryAvailable ? telemetry.gpuModel : `Target: ${telemetry.targetProfile.gpu}`}
            </div>
          </div>

          {/* VRAM */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>VRAM Budget</span>
              <span className="font-mono tabular-nums">
                {telemetry.vramTotalMb ? formatMb(telemetry.vramTotalMb) : `${formatMb(settings.gpuVramLimitMb)} cap`}
              </span>
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
              {vramPct !== null ? `${vramPct}%` : 'Unavailable'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {telemetry.vramFreeMb !== null
                ? `${formatMb(telemetry.vramFreeMb)} free`
                : 'Profile calibrated for 4 GB VRAM'}
            </div>
          </div>

          {/* RAM */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>System Memory (RAM)</span>
              <span className="font-mono tabular-nums">{formatMb(telemetry.ramTotalMb)}</span>
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">{ramPct}%</div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {formatMb(telemetry.ramAvailableMb)} available · {formatMb(telemetry.ramUsedMb)} used
            </div>
          </div>

          {/* Storage */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> Storage Free</span>
              <span className="font-mono">{telemetry.drives[0]?.mount || '/'}</span>
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
              {telemetry.drives[0] ? formatBytes(telemetry.drives[0].freeBytes) : 'Unavailable'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {telemetry.drives[0]
                ? `of ${formatBytes(telemetry.drives[0].totalBytes)} total`
                : 'Disk metrics unavailable'}
            </div>
          </div>

          {/* Temperature */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5"><Thermometer className="w-3.5 h-3.5" /> GPU Temperature</span>
              <span>Thermal Guard</span>
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono tabular-nums">
              {telemetry.gpuTempC !== null ? `${telemetry.gpuTempC}°C` : 'Unavailable'}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {telemetry.gpuTelemetryAvailable ? 'Live sensor active' : 'Requires Windows NVIDIA host'}
            </div>
          </div>
        </div>
      </section>

      {/* Applications & Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Applications Section */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Installed &amp; Recommended Applications</h2>
            <button
              onClick={() => onNavigate('applications')}
              className="text-xs ws-accent-text hover:underline font-medium"
            >
              Open Marketplace
            </button>
          </div>

          <div className="space-y-2">
            {installedApps.slice(0, 4).map((app) => (
              <div
                key={app.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200/70 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{app.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {app.category} · v{app.installedVersion || app.latestVersion} · Installed
                  </div>
                </div>
                <button
                  onClick={() => onNavigate('applications', app.id)}
                  className="px-3 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
                >
                  Inspect
                </button>
              </div>
            ))}

            {recommendedApps.slice(0, 2).map((app) => (
              <div
                key={app.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{app.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Recommended · {formatMb(app.downloadSizeMb)} · {app.license}
                  </div>
                </div>
                <button
                  onClick={() => onNavigate('applications', app.id)}
                  className="px-3 py-1 text-xs font-semibold rounded-md ws-accent-bg text-slate-950 shrink-0"
                >
                  Review Install
                </button>
              </div>
            ))}

            {repairNeeded.length > 0 && (
              <div className="text-xs text-amber-500 pt-1">
                {repairNeeded.length} component(s) have updates or repair checks available.
              </div>
            )}
          </div>
        </section>

        {/* Activity Section */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Workstation Activity</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {projects.length} projects · {downloads.length} downloads
            </span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No recorded activity yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{log.category}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-600 dark:text-slate-400">{log.message}</span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                    {formatShortTime(log.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
