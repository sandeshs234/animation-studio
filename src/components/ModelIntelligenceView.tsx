import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Cpu,
  Download,
  Gauge,
  Layers,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  ModelBenchmarkResult,
  ModelCompatibilityAnalysis,
  ModelTaskDomain,
  PreFlightResourceCheck,
  ResourceProfileId,
} from '../types/workstation';

interface ModelIntelligenceViewProps {
  initialTab?: 'discover' | 'compatibility' | 'benchmarking';
  activeProfile: ResourceProfileId;
  onRefreshWorkstation: () => Promise<void>;
}

const DOMAIN_OPTIONS: Array<{ id: ModelTaskDomain | 'all'; label: string }> = [
  { id: 'all', label: 'All 6 Task Domains' },
  { id: 'ai_brain', label: 'A. AI Brain / Orchestration' },
  { id: 'story_script', label: 'B. Story, Script & Nepali' },
  { id: 'image_generation', label: 'C. Image Generation' },
  { id: 'video_generation', label: 'D. Video Generation' },
  { id: 'voice_audio', label: 'E. Voice, TTS & Speech' },
  { id: 'animation_lipsync', label: 'F. 2D Animation & Lip-Sync' },
];

export const ModelIntelligenceView: React.FC<ModelIntelligenceViewProps> = ({
  initialTab = 'discover',
  activeProfile,
  onRefreshWorkstation,
}) => {
  const [tab, setTab] = useState<'discover' | 'compatibility' | 'benchmarking'>(initialTab);
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState<ModelTaskDomain | 'all'>('all');
  const [analyses, setAnalyses] = useState<ModelCompatibilityAnalysis[]>([]);
  const [machineTier, setMachineTier] = useState<string>('');
  const [liveSource, setLiveSource] = useState(false);
  const [loading, setLoading] = useState(true);
  const [benchmarks, setBenchmarks] = useState<ModelBenchmarkResult[]>([]);
  const [preflight, setPreflight] = useState<PreFlightResourceCheck | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approvalId, setApprovalId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [discRes, benchRes] = await Promise.all([
        apiRequest<{
          liveSource: boolean;
          machineTier: string;
          analyses: ModelCompatibilityAnalysis[];
        }>(`/api/models/discover?q=${encodeURIComponent(query)}&domain=${domain}&profile=${activeProfile}`),
        apiRequest<{ benchmarks: ModelBenchmarkResult[] }>('/api/models/benchmarks'),
      ]);
      setAnalyses(discRes.analyses);
      setMachineTier(discRes.machineTier);
      setLiveSource(discRes.liveSource);
      setBenchmarks(benchRes.benchmarks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model intelligence.');
    } finally {
      setLoading(false);
    }
  }, [query, domain, activeProfile]);

  useEffect(() => {
    void loadDiscovery();
  }, [loadDiscovery]);

  const handleBenchmarkModel = async (modelId: string) => {
    setBusyId(modelId);
    setError(null);
    try {
      const res = await apiRequest<{ benchmark: ModelBenchmarkResult }>('/api/models/benchmark', {
        method: 'POST',
        body: JSON.stringify({ modelId }),
      });
      setMessage(`Benchmarked ${res.benchmark.modelName}: ${res.benchmark.status} (${res.benchmark.latencyMs}ms).`);
      await loadDiscovery();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleInstallApproved = async (modelId: string) => {
    setBusyId(modelId);
    setError(null);
    try {
      await apiRequest(`/api/models/${modelId}/manage`, {
        method: 'POST',
        body: JSON.stringify({ action: 'install', approvedByUser: true }),
      });
      setApprovalId(null);
      setMessage('Model staged/configured safely with user approval.');
      await loadDiscovery();
      await onRefreshWorkstation();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Model installation blocked.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (modelId: string) => {
    setBusyId(modelId);
    try {
      await apiRequest(`/api/models/${modelId}/manage`, {
        method: 'POST',
        body: JSON.stringify({ action: 'remove', approvedByUser: true }),
      });
      setMessage('Removed model configuration.');
      await loadDiscovery();
      await onRefreshWorkstation();
    } finally {
      setBusyId(null);
    }
  };

  const handlePreFlight = async (a: ModelCompatibilityAnalysis) => {
    const res = await apiRequest<{ check: PreFlightResourceCheck }>('/api/models/preflight', {
      method: 'POST',
      body: JSON.stringify({
        taskTitle: `Run ${a.model.name}`,
        estimatedVramMb: a.estimatedVramMb,
        estimatedRamMb: a.estimatedRamMb,
        estimatedDiskMb: a.model.diskStorageMb,
        profileId: activeProfile,
      }),
    });
    setPreflight(res.check);
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
            <Layers className="w-4 h-4 ws-accent-text" />
            <span>Intelligent Model Discovery · Compatibility · Benchmarking</span>
            <span>·</span>
            <span className="text-cyan-500">Profile: {activeProfile}</span>
            {machineTier && <span>· Tier: {machineTier}</span>}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Evaluates VRAM, RAM, quantization, CUDA/CPU fallback, Nepali language accuracy, license, and adaptive settings across 6 domains.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['discover', 'compatibility', 'benchmarking'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                tab === t
                  ? 'ws-accent-bg text-slate-950 border-transparent font-semibold'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]'
              }`}
            >
              {t === 'discover'
                ? 'Model Discovery'
                : t === 'compatibility'
                  ? 'Compatibility Matrix'
                  : 'Model Benchmarking'}
            </button>
          ))}
          <a
            href="/api/models/compatibility-report"
            download="MODEL_COMPATIBILITY_REPORT.md"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
          >
            <Download className="w-3.5 h-3.5" /> Export Matrix MD
          </a>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-500 flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="underline">Dismiss</button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="underline">Dismiss</button>
        </div>
      )}

      {preflight && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-cyan-500" />
              Pre-Flight Resource Check: {preflight.taskTitle}
            </span>
            <button onClick={() => setPreflight(null)} className="text-slate-500 hover:text-slate-300">Close</button>
          </div>
          <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
            Status: {preflight.canCompleteSafely ? 'SAFE / ADAPTIVE READY' : 'EXCEEDS CAPACITY'} · VRAM{' '}
            {preflight.estimatedVramMb}/{preflight.availableVramMb}MB · RAM {preflight.estimatedRamMb}/{preflight.availableRamMb}MB ·{' '}
            Config: {preflight.adaptiveConfig.quantization} / {preflight.adaptiveConfig.resolution} / {preflight.adaptiveConfig.cpuThreads}T
          </div>
          <ul className="list-disc pl-4 text-slate-500">
            {preflight.recommendations.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Search Bar */}
      {tab !== 'benchmarking' && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search HuggingFace, Ollama, GitHub, Civitai models (e.g. qwen nepali whisper animatediff)..."
              className="w-full pl-9 pr-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111317]"
            />
          </div>
          <select
            value={domain}
            onChange={(e) => setDomain(e.target.value as ModelTaskDomain | 'all')}
            className="px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111317]"
          >
            {DOMAIN_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>{d.label}</option>
            ))}
          </select>
          <button
            onClick={() => void loadDiscovery()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Search {liveSource ? '(Live HF + Catalog)' : ''}
          </button>
        </div>
      )}

      {tab === 'discover' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {analyses.map((a) => {
            const { model } = a;
            const awaitingApproval = approvalId === model.id;
            return (
              <div
                key={model.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">{model.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {model.repositorySource} · {model.architecture} · {model.parameterCount} · {model.license}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-bold text-cyan-500">{a.compatibilityScore}%</div>
                    <div className="text-[11px] text-slate-500">{a.placement}</div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300">{model.subTask}</p>

                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums bg-slate-50 dark:bg-[#111317] p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div>VRAM: {model.requiredVramMb}MB</div>
                  <div>RAM: {model.requiredRamMb}MB</div>
                  <div>Disk: {model.diskStorageMb}MB</div>
                  <div>Quant: {a.adaptiveConfig.quantization}</div>
                  <div>Nepali: {model.nepaliSupportScore}%</div>
                  <div>Commercial: {model.commercialAllowed ? 'Yes' : 'Restricted'}</div>
                </div>

                {a.rankBadges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                    {a.rankBadges.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-500 border border-cyan-500/20"
                      >
                        <Award className="w-3 h-3" /> {b.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}

                {a.limitationReason && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-600 dark:text-amber-300 space-y-1">
                    <div className="font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> {a.placementLabel}: {a.limitationReason}
                    </div>
                    {a.alternatives.length > 0 && (
                      <div className="text-slate-500 dark:text-slate-400">
                        Alternatives: {a.alternatives.map((alt) => alt.suggestion).join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                <div className="text-[11px] text-slate-500">
                  Speed expectation: <span className="font-mono">{a.expectedSpeedRange}</span> · Deps: {model.dependencies.join(', ')}
                </div>

                {awaitingApproval ? (
                  <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 space-y-2 text-xs">
                    <div className="font-medium">
                      Confirm approval to stage "{model.name}" ({model.diskStorageMb}MB)? No large weights download silently.
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => void handleInstallApproved(model.id)}
                        disabled={busyId === model.id}
                        className="px-3 py-1 rounded ws-accent-bg text-slate-950 font-semibold"
                      >
                        Approve &amp; Stage
                      </button>
                      <button
                        onClick={() => setApprovalId(null)}
                        className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {model.installed ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-500 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                        </span>
                        <button
                          onClick={() => void handleRemove(model.id)}
                          disabled={busyId === model.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setApprovalId(model.id)}
                        disabled={busyId === model.id || a.placement === 'not_supported'}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ws-accent-bg text-slate-950 disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" /> Approve &amp; Configure
                      </button>
                    )}
                    <button
                      onClick={() => void handleBenchmarkModel(model.id)}
                      disabled={busyId === model.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                    >
                      <Gauge className="w-3.5 h-3.5" /> Benchmark
                    </button>
                    <button
                      onClick={() => void handlePreFlight(a)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                    >
                      <Cpu className="w-3.5 h-3.5" /> Pre-Flight Check
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'compatibility' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 pr-3 font-medium">Model</th>
                <th className="py-2 pr-3 font-medium">Domain</th>
                <th className="py-2 pr-3 font-medium">Placement</th>
                <th className="py-2 pr-3 font-medium text-right">Score</th>
                <th className="py-2 pr-3 font-medium">Adaptive Profile Settings</th>
                <th className="py-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {analyses.map((a) => (
                <tr key={a.model.id}>
                  <td className="py-2.5 pr-3 font-medium">{a.model.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-500">{a.model.taskDomain}</td>
                  <td className="py-2.5 pr-3">{a.placementLabel}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold">{a.compatibilityScore}%</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-500">
                    batch={a.adaptiveConfig.batchSize} · {a.adaptiveConfig.quantization} · {a.adaptiveConfig.resolution} · {a.adaptiveConfig.cpuThreads}T
                  </td>
                  <td className="py-2.5">
                    <button
                      onClick={() => void handlePreFlight(a)}
                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                    >
                      Pre-Flight
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'benchmarking' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500">
              Safe bounded model latency &amp; resource probes. Never claims real-time generation without verification.
            </div>
            <div className="flex gap-2">
              {analyses.slice(0, 3).map((a) => (
                <button
                  key={a.model.id}
                  onClick={() => void handleBenchmarkModel(a.model.id)}
                  disabled={busyId === a.model.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                >
                  <Play className="w-3 h-3" /> Test {a.model.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3 font-medium">Tested Model</th>
                  <th className="py-2 pr-3 font-medium">Mode</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium text-right">Latency</th>
                  <th className="py-2 pr-3 font-medium text-right">Throughput</th>
                  <th className="py-2 pr-3 font-medium text-right">Peak RAM</th>
                  <th className="py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {benchmarks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No model benchmarks recorded yet. Run a benchmark from above or from any discovered model card.
                    </td>
                  </tr>
                ) : (
                  benchmarks.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2.5 pr-3 font-medium">{b.modelName}</td>
                      <td className="py-2.5 pr-3 font-mono">{b.executionMode}</td>
                      <td className="py-2.5 pr-3 font-mono">{b.status}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{b.latencyMs} ms</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {b.estimatedTokensOrFramesPerSec} {b.taskDomain.includes('image') || b.taskDomain.includes('video') ? 'fps' : 'tok/s'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{b.peakRamMb} MB</td>
                      <td className="py-2.5 text-slate-500">{b.notes}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
