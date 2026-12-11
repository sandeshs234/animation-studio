import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderInput,
  Globe,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ModelCategory, ModelItem, OnlineModelCandidate } from '../types/workstation';
import { apiRequest, formatMb } from '../lib/api';

interface ModelLibraryProps {
  models: ModelItem[];
  modelsDir: string;
  offlineMode?: boolean;
  onRefresh?: () => Promise<void>;
  onDownload: (id: string, force?: boolean) => Promise<void>;
  onVerify: (id: string) => Promise<void>;
  onImport: (payload: { name: string; category: ModelCategory; filePath: string; sizeMb: number; engine: string }) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

const CATEGORIES: Array<'All' | ModelCategory> = [
  'All',
  'Ollama',
  'GGUF',
  'Checkpoint',
  'Diffusion',
  'LoRA',
  'VAE',
  'TTS',
  'Speech Recognition',
  'Animation',
  'Embedding',
];

export const ModelLibrary: React.FC<ModelLibraryProps> = ({
  models,
  modelsDir,
  offlineMode = false,
  onRefresh,
  onDownload,
  onVerify,
  onImport,
  onRemove,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ModelCategory>('All');
  const [showImport, setShowImport] = useState(false);
  const [warningModel, setWarningModel] = useState<ModelItem | null>(null);
  const [warningOnlineCandidate, setWarningOnlineCandidate] = useState<OnlineModelCandidate | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<ModelItem | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [hubQuery, setHubQuery] = useState('');
  const [hubResults, setHubResults] = useState<OnlineModelCandidate[]>([]);
  const [hubLiveSource, setHubLiveSource] = useState(false);
  const [hubSearching, setHubSearching] = useState(false);
  const [stagingId, setStagingId] = useState<string | null>(null);

  const [impName, setImpName] = useState('');
  const [impCat, setImpCat] = useState<ModelCategory>('GGUF');
  const [impPath, setImpPath] = useState('D:\\AI-Workstation-Hub\\Models\\LLM\\custom-model.gguf');
  const [impSize, setImpSize] = useState('1800');
  const [impEngine, setImpEngine] = useState('Ollama / llama.cpp');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (category !== 'All' && m.category !== category) return false;
      if (!q) return true;
      return `${m.name} ${m.category} ${m.architecture} ${m.engine} ${m.description}`.toLowerCase().includes(q);
    });
  }, [models, category, query]);

  const installedTotalMb = models
    .filter((m) => m.status === 'installed' || m.status === 'imported')
    .reduce((acc, m) => acc + m.downloadSizeMb, 0);

  const handleDownloadClick = async (m: ModelItem) => {
    setErrorMsg(null);
    if (m.compatibility === 'exceeds_4gb') {
      setWarningModel(m);
      return;
    }
    try {
      await onDownload(m.id, false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download check failed');
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await onImport({
        name: impName,
        category: impCat,
        filePath: impPath,
        sizeMb: Number(impSize) || 500,
        engine: impEngine,
      });
      setShowImport(false);
      setImpName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleOnlineSearch = async (overrideQuery?: string) => {
    setHubSearching(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    const q = (overrideQuery ?? hubQuery).trim();
    if (overrideQuery !== undefined) setHubQuery(overrideQuery);
    try {
      const res = await apiRequest<{ liveSource: boolean; candidates: OnlineModelCandidate[] }>(
        `/api/models/online-search?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`
      );
      setHubLiveSource(res.liveSource);
      setHubResults(res.candidates);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Online model search failed');
    } finally {
      setHubSearching(false);
    }
  };

  const handleStageOnlineModel = async (cand: OnlineModelCandidate, confirmHighVram = false) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!cand.fit4Gb && !confirmHighVram) {
      setWarningOnlineCandidate(cand);
      return;
    }
    setStagingId(cand.id);
    try {
      const res = await apiRequest<{ model: ModelItem }>('/api/models/stage-online', {
        method: 'POST',
        body: JSON.stringify({ candidate: cand, confirmHighVram }),
      });
      setNoticeMsg(`Added "${res.model.name}" to your centralized Model Library.`);
      await onRefresh?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to stage online model');
    } finally {
      setStagingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Search */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Centralized Model Directory: <code className="font-mono text-slate-300">{modelsDir}</code> ·{' '}
            <span className="font-mono tabular-nums">{formatMb(installedTotalMb)}</span> stored locally (deduplicated)
          </div>
          <button
            onClick={() => setShowImport(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D] whitespace-nowrap self-start"
          >
            <FolderInput className="w-3.5 h-3.5 ws-accent-text" />
            Import Existing Model
          </button>
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search GGUF, Ollama, SD 1.5, Piper Nepali TTS, Whisper, LoRA..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] focus:outline-none focus:border-cyan-500"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as 'All' | ModelCategory)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400">
            {noticeMsg}
          </div>
        )}
      </div>

      {/* Search Online Model Hub (HuggingFace + Ollama + 4GB Filter) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <Globe className="w-4 h-4 ws-accent-text" /> Online AI Model Hub Search (HuggingFace &amp; Ollama)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {offlineMode
                ? 'Offline Mode active: browsing curated 4GB-compatible GGUF, Whisper & Piper catalog.'
                : 'Search live HuggingFace repositories & curated RTX 3050 4GB quantized weights.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {['qwen', 'whisper', 'piper', 'animatediff', 'llama'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void handleOnlineSearch(preset)}
                className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:border-cyan-500 whitespace-nowrap"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleOnlineSearch();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            value={hubQuery}
            onChange={(e) => setHubQuery(e.target.value)}
            placeholder="Find online models (e.g. Qwen2.5 GGUF, faster-whisper, piper ne_NP, animatediff)..."
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={hubSearching}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950 whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            {hubSearching ? 'Searching Hub...' : 'Search Model Hub'}
          </button>
        </form>

        {hubResults.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-[11px] text-slate-500">
              {hubLiveSource ? 'Live HuggingFace API + Curated 4GB Catalog' : 'Curated 4GB Workstation Catalog'} · {hubResults.length} match(es)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {hubResults.map((cand) => {
                const alreadyAdded = models.some(
                  (m) => m.name.toLowerCase() === cand.name.toLowerCase() || m.sourceUrl.toLowerCase() === cand.sourceUrl.toLowerCase()
                );
                return (
                  <div
                    key={cand.id}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] flex flex-col justify-between gap-2.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{cand.sourceName} · {cand.category} · {cand.quantization}</span>
                        <span className="font-mono tabular-nums">{formatMb(cand.downloadSizeMb)}</span>
                      </div>
                      <div className="font-semibold text-sm flex items-center gap-1.5">
                        <span className="truncate">{cand.name}</span>
                        <a href={cand.sourceUrl} target="_blank" rel="noreferrer" className="text-cyan-400 shrink-0" title="Open Model Card">
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400">{cand.description}</p>
                      <div className={`font-mono tabular-nums text-[11px] ${cand.fit4Gb ? 'text-emerald-500' : 'text-amber-500'}`}>
                        {cand.fit4Gb ? '4GB VRAM Fit Verified' : 'Exceeds 4GB VRAM Limit'} · Est. {cand.minVramGb}GB VRAM · {cand.license}
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={alreadyAdded || stagingId === cand.id}
                        onClick={() => void handleStageOnlineModel(cand)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold ws-accent-bg text-slate-950 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {alreadyAdded ? 'In Library' : stagingId === cand.id ? 'Staging...' : 'Add to Model Library'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Model Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((m) => {
          const isReady = m.status === 'installed' || m.status === 'imported';
          return (
            <div
              key={m.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{m.category} · {m.architecture} · {m.parameterSize}</span>
                  <span className="font-mono tabular-nums">{formatMb(m.downloadSizeMb)}</span>
                </div>
                <h3 className="text-base font-semibold mt-1">{m.name}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{m.description}</p>

                <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-1 text-xs">
                  <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Min RAM: {m.minRamGb}GB · Min VRAM: {m.minVramGb}GB · Engine: {m.engine} · {m.license}
                  </div>
                  <div
                    className={
                      m.compatibility === 'exceeds_4gb'
                        ? 'text-rose-500 font-medium'
                        : m.compatibility === 'constrained_4gb'
                          ? 'text-amber-500'
                          : 'text-emerald-500'
                    }
                  >
                    {m.compatibilityNote}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">
                    Path: {m.storagePath}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="text-xs font-medium">
                  {isReady ? (
                    <span className="inline-flex items-center gap-1 text-emerald-500">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {m.sha256Verified ? 'SHA256 Verified' : 'Installed'}
                    </span>
                  ) : m.status === 'downloading' ? (
                    <span className="text-cyan-400">Downloading (check Downloads)</span>
                  ) : (
                    <span className="text-slate-500">Catalog</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isReady ? (
                    <>
                      {!m.sha256Verified && (
                        <button
                          onClick={() => onVerify(m.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> Verify SHA256
                        </button>
                      )}
                      <button
                        onClick={() => setConfirmRemove(m)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </>
                  ) : (
                    <button
                      disabled={m.status === 'downloading'}
                      onClick={() => handleDownloadClick(m)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {m.status === 'downloading' ? 'Queued' : 'Download'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Online Candidate High-VRAM Warning Modal */}
      {warningOnlineCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/40 bg-white dark:bg-[#181B22] p-6 space-y-4">
            <div className="flex items-center gap-2 text-amber-500 font-semibold">
              <AlertTriangle className="w-5 h-5" />
              <span>Exceeds 4GB VRAM Hardware Limit</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <strong>{warningOnlineCandidate.name}</strong> estimates {warningOnlineCandidate.minVramGb}GB VRAM and{' '}
              {warningOnlineCandidate.minRamGb}GB RAM ({formatMb(warningOnlineCandidate.downloadSizeMb)}). Your configured limit is 3.6GB GPU VRAM.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setWarningOnlineCandidate(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const cand = warningOnlineCandidate;
                  setWarningOnlineCandidate(null);
                  await handleStageOnlineModel(cand, true);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950"
              >
                Stage Anyway (CPU Offload)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hardware Warning Modal */}
      {warningModel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/40 bg-white dark:bg-[#181B22] p-6 space-y-4">
            <div className="flex items-center gap-2 text-amber-500 font-semibold">
              <AlertTriangle className="w-5 h-5" />
              <span>Hardware Compatibility Warning</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <strong>{warningModel.name}</strong> requires {warningModel.minVramGb}GB VRAM and {warningModel.minRamGb}GB RAM ({formatMb(warningModel.downloadSizeMb)}).
              {warningModel.compatibilityNote}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setWarningModel(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const id = warningModel.id;
                  setWarningModel(null);
                  await onDownload(id, true);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950"
              >
                Download Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove Confirmation Modal */}
      {confirmRemove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6 space-y-4">
            <h3 className="text-base font-semibold">Remove Local Model?</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Remove <strong>{confirmRemove.name}</strong> from centralized storage ({confirmRemove.storagePath})?
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmRemove(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">
                Cancel
              </button>
              <button
                onClick={async () => {
                  const id = confirmRemove.id;
                  setConfirmRemove(null);
                  await onRemove(id);
                }}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white"
              >
                Confirm Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Existing Model Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleImportSubmit}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Import Existing Local Model</h3>
              <button type="button" onClick={() => setShowImport(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block mb-1 text-slate-400">Model Display Name</label>
                <input required value={impName} onChange={(e) => setImpName(e.target.value)} placeholder="e.g. Mistral-7B-Q4_K_M" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 text-slate-400">Category</label>
                  <select value={impCat} onChange={(e) => setImpCat(e.target.value as ModelCategory)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]">
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-slate-400">Size (MB)</label>
                  <input type="number" value={impSize} onChange={(e) => setImpSize(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]" />
                </div>
              </div>
              <div>
                <label className="block mb-1 text-slate-400">Local File Path (D:\video agent is blocked)</label>
                <input required value={impPath} onChange={(e) => setImpPath(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono" />
              </div>
              <div>
                <label className="block mb-1 text-slate-400">Compatible Engine</label>
                <input value={impEngine} onChange={(e) => setImpEngine(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowImport(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950">Register Model</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
