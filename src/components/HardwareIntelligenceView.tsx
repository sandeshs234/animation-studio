import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Gauge,
  HardDrive,
  Laptop,
  MemoryStick,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  HardwareAuditReport,
  HardwareBenchmarkResult,
  ResourceProfileId,
} from '../types/workstation';

interface HardwareIntelligenceViewProps {
  activeProfile: ResourceProfileId;
  onProfileChange: (profileId: ResourceProfileId) => Promise<void>;
}

const PROFILE_OPTIONS: Array<{
  id: ResourceProfileId;
  title: string;
  summary: string;
}> = [
  {
    id: 'low_resource',
    title: 'Low-Resource Mode',
    summary: '4GB VRAM safe cap · Q4_K_M · 720p · Unloads models immediately after each task.',
  },
  {
    id: 'balanced',
    title: 'Balanced Mode',
    summary: 'Adaptive GPU/CPU hybrid offload · 720p–1080p · Serialized GPU scheduling.',
  },
  {
    id: 'max_quality',
    title: 'Maximum-Quality Mode',
    summary: '1080p high-frame export · Larger context & FP16 where VRAM permits.',
  },
  {
    id: 'offline',
    title: 'Offline Mode',
    summary: '100% local models, local FFmpeg, local TTS & zero external API calls.',
  },
];

export const HardwareIntelligenceView: React.FC<HardwareIntelligenceViewProps> = ({
  activeProfile,
  onProfileChange,
}) => {
  const [audit, setAudit] = useState<HardwareAuditReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [benchmarking, setBenchmarking] = useState(false);
  const [switchingProfile, setSwitchingProfile] = useState<ResourceProfileId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAudit = useCallback(async (forceRefresh = false) => {
    setError(null);
    if (forceRefresh) setRefreshing(true);
    try {
      const res = await apiRequest<{ audit: HardwareAuditReport }>(
        `/api/hardware/audit${forceRefresh ? '?refresh=1' : ''}`
      );
      setAudit(res.audit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load hardware audit.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAudit(false);
  }, [loadAudit]);

  const handleBenchmark = async () => {
    setBenchmarking(true);
    setError(null);
    try {
      const res = await apiRequest<{ benchmark: HardwareBenchmarkResult; audit: HardwareAuditReport }>(
        '/api/hardware/benchmark',
        { method: 'POST' }
      );
      setAudit(res.audit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setBenchmarking(false);
    }
  };

  const handleSelectProfile = async (id: ResourceProfileId) => {
    setSwitchingProfile(id);
    try {
      await onProfileChange(id);
      await loadAudit(true);
    } finally {
      setSwitchingProfile(null);
    }
  };

  if (loading && !audit) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-8 text-center text-sm text-slate-500">
        Scanning CPU, GPU, RAM, storage, Python runtimes, and installed AI engines...
      </div>
    );
  }

  if (!audit) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-6 text-sm text-rose-500">
        {error || 'Hardware audit unavailable.'}
      </div>
    );
  }

  const tierTone =
    audit.machineTier === 'professional'
      ? 'text-emerald-500'
      : audit.machineTier === 'advanced'
        ? 'text-cyan-500'
        : audit.machineTier === 'intermediate'
          ? 'text-amber-500'
          : 'text-slate-400';

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Classification Header */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wide text-slate-500">
            <Laptop className="w-4 h-4 ws-accent-text" />
            <span>Automatic Hardware Detection &amp; System Audit</span>
            <span>·</span>
            <span className={`font-semibold ${tierTone}`}>{audit.machineTierLabel}</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {audit.cpu.manufacturer} {audit.cpu.model} · {audit.gpu.detected ? audit.gpu.model : 'CPU / Hybrid Host'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">{audit.tierReasoning}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void loadAudit(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Scanning...' : 'Re-Scan System'}
          </button>
          <button
            onClick={handleBenchmark}
            disabled={benchmarking}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ws-accent-bg text-slate-950 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {benchmarking ? 'Running Safe Probe...' : 'Run Safe Micro-Benchmark'}
          </button>
          <a
            href="/api/hardware/export-md"
            download="HARDWARE_AUDIT.md"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
          >
            <Download className="w-3.5 h-3.5" /> Export Audit MD
          </a>
        </div>
      </div>

      {/* Primary Compute KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Processor (CPU)</span>
            <Cpu className="w-4 h-4 ws-accent-text" />
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums">
            {audit.cpu.physicalCores}C / {audit.cpu.logicalThreads}T
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {audit.cpu.clockMhz > 0 ? `${audit.cpu.clockMhz} MHz` : 'Clock nominal'} ·{' '}
            {audit.cpu.utilizationPct !== null ? `${audit.cpu.utilizationPct}% load` : 'Idle'}
          </div>
          <div className="text-[11px] font-mono text-slate-500 truncate" title={audit.cpu.instructionSets.join(', ')}>
            ISA: {audit.cpu.instructionSets.join(', ') || 'Baseline'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Graphics (GPU)</span>
            <Zap className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums">
            {audit.gpu.dedicatedVramMb !== null ? `${audit.gpu.dedicatedVramMb} MB VRAM` : 'No Dedicated GPU'}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            CUDA: {audit.gpu.cudaSupported ? audit.gpu.cudaVersion || 'Yes' : 'No'} · DirectML:{' '}
            {audit.gpu.directMlSupported ? 'Yes' : 'No'}
          </div>
          <div className="text-[11px] text-slate-500 line-clamp-2">{audit.gpu.compatibilityNote}</div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>System Memory (RAM)</span>
            <MemoryStick className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums">
            {(audit.ram.availableMb / 1024).toFixed(1)} GB Free
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {(audit.ram.totalMb / 1024).toFixed(1)} GB Total · Pressure: {audit.ram.pressureLevel}
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {audit.ram.speedMhz ? `Speed: ${audit.ram.speedMhz} MT/s` : `Max Param: ${audit.recommendedConfiguration.maxRecommendedParamB}`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Recommended Target</span>
            <Gauge className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums">
            {audit.recommendedConfiguration.recommendedQuantization} · {audit.recommendedConfiguration.recommendedVideoResolution}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Threads: {audit.recommendedConfiguration.cpuThreadsForInference} · GPU Jobs: {audit.recommendedConfiguration.maxConcurrentGpuJobs}
          </div>
          <div className="text-[11px] text-emerald-500 font-medium flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Protected: {audit.storage.protectedPaths.join(', ')}
          </div>
        </div>
      </div>

      {/* Resource Profile Selector */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">Adaptive Workstation Resource Profiles</h3>
            <p className="text-xs text-slate-500">
              Automatically tunes batch size, resolution, quantization, GPU offload layers, and cache behavior before tasks run.
            </p>
          </div>
          <span className="text-xs font-mono text-cyan-500">Active: {activeProfile}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {PROFILE_OPTIONS.map((p) => {
            const isActive = activeProfile === p.id;
            return (
              <button
                key={p.id}
                onClick={() => void handleSelectProfile(p.id)}
                disabled={switchingProfile !== null}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  isActive
                    ? 'border-cyan-500 bg-cyan-500/10'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#1F242D]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">{p.title}</span>
                  {isActive && <CheckCircle2 className="w-3.5 h-3.5 text-cyan-500" />}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">{p.summary}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Safe Micro-Benchmark Results + Bottlenecks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4 ws-accent-text" /> Safe Micro-Benchmark Probe
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {audit.latestBenchmark ? `${audit.latestBenchmark.durationMs}ms · Safe Mode` : 'Not executed yet'}
            </span>
          </div>
          {audit.latestBenchmark ? (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">CPU Throughput</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold">
                  {audit.latestBenchmark.cpuSingleThreadOpsPerSec.toLocaleString()} ops/s
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">RAM Buffer Speed</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold">
                  {audit.latestBenchmark.ramBandwidthEstimateMbSec.toLocaleString()} MB/s
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Disk Scratch Write</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold">
                  {audit.latestBenchmark.diskTempWriteMbSec} MB/s
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">FFmpeg 10-Frame Encode</div>
                <div className="mt-0.5 font-mono tabular-nums font-semibold">
                  {audit.latestBenchmark.ffmpegFrameEncodeMs !== null
                    ? `${audit.latestBenchmark.ffmpegFrameEncodeMs} ms`
                    : 'Unavailable'}
                </div>
              </div>
              <div className="col-span-2 text-[11px] text-slate-500">{audit.latestBenchmark.notes}</div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Click "Run Safe Micro-Benchmark" to measure real CPU ops/sec, RAM bandwidth, disk throughput, and FFmpeg latency cleanly without overloading the host.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> Bottlenecks &amp; Workload Boundaries
          </h3>
          <div className="space-y-2 text-xs">
            {audit.bottlenecks.map((b, i) => (
              <div key={i} className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-300">
                {b}
              </div>
            ))}
            <div>
              <div className="font-medium text-emerald-500 mb-1">Supported Local Workloads</div>
              <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                {audit.supportedWorkloads.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-medium text-rose-400 mb-1">Unsupported / Cloud-Recommended Workloads</div>
              <ul className="space-y-1 text-slate-500 list-disc pl-4">
                {audit.unsupportedWorkloads.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Existing AI Runtimes & Storage Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Terminal className="w-4 h-4 ws-accent-text" /> Installed AI Runtimes &amp; Engines ({audit.aiEnvironment.filter((e) => e.detected).length}/{audit.aiEnvironment.length} detected)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3 font-medium">Runtime</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {audit.aiEnvironment.map((env) => (
                  <tr key={env.id}>
                    <td className="py-2 pr-3 font-medium">{env.name}</td>
                    <td className="py-2 pr-3 font-mono">
                      {env.serviceOnline ? (
                        <span className="text-emerald-500">Active</span>
                      ) : env.detected ? (
                        <span className="text-cyan-500">Installed</span>
                      ) : (
                        <span className="text-slate-500">Missing</span>
                      )}
                    </td>
                    <td className="py-2 text-slate-500">{env.version || env.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <HardDrive className="w-4 h-4 ws-accent-text" /> Storage Volumes &amp; OS Environment
          </h3>
          <div className="text-xs text-slate-500 space-y-1">
            <div>
              OS: <span className="font-mono text-slate-700 dark:text-slate-300">{audit.os.distroOrEdition} ({audit.os.architecture})</span>
            </div>
            <div>
              Python: <span className="font-mono text-slate-700 dark:text-slate-300">{audit.os.pythonVersions.join(', ') || 'None on PATH'}</span>
            </div>
            <div>
              Recommended Models Dir: <span className="font-mono text-cyan-500">{audit.storage.recommendedModelsDir}</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3 font-medium">Mount</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 font-medium text-right">Free / Total</th>
                  <th className="py-2 font-medium">Recommended Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {audit.storage.drives.map((d) => (
                  <tr key={d.mount}>
                    <td className="py-2 pr-3 font-mono font-medium">{d.mount}</td>
                    <td className="py-2 pr-3">{d.mediaType}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">
                      {d.freeGb} / {d.totalGb} GB
                    </td>
                    <td className="py-2 text-slate-500">{d.recommendedRole}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
