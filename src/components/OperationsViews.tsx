import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  GitBranch,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AppCatalogItem,
  DownloadJob,
  StudioProject,
  TaskQueueJob,
  WorkflowNode,
  WorkflowRunResult,
  WorkflowTemplate,
} from '../types/workstation';
import { formatBytes, formatShortTime } from '../lib/api';

/* 1. PROJECTS VIEW */
export const ProjectsView: React.FC<{
  projects: StudioProject[];
  onOpenStudio: (projectId?: string) => void;
  onRenderProject: (id: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
}> = ({ projects, onOpenStudio, onRenderProject, onDeleteProject }) => (
  <div className="space-y-4">
    <div className="flex items-center justify-between">
      <h2 className="text-base font-semibold">Saved Production Projects</h2>
      <button
        onClick={() => onOpenStudio()}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
      >
        <Plus className="w-3.5 h-3.5" /> New Story Project
      </button>
    </div>
    {projects.length === 0 ? (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-12 text-center space-y-3">
        <p className="text-sm text-slate-500">No cartoon production projects created yet.</p>
        <button onClick={() => onOpenStudio()} className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950">
          Open Video Production Studio
        </button>
      </div>
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {projects.map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">{p.title}</h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  {p.language} · {p.aspectRatio} · {p.scenes.length} scenes · {p.status}
                </div>
              </div>
              <span className="font-mono text-xs tabular-nums ws-accent-text">{p.progress}%</span>
            </div>
            <div className="text-xs text-slate-500">Planner: {p.plannerSource}</div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex gap-2">
                <button onClick={() => onOpenStudio(p.id)} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700">
                  <FolderOpen className="w-3.5 h-3.5" /> Open Studio
                </button>
                <button onClick={() => onRenderProject(p.id)} className="px-3 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950">
                  Render MP4
                </button>
                {p.outputVideoUrl && (
                  <a href={p.outputVideoUrl} download className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white">
                    Download
                  </a>
                )}
              </div>
              <button onClick={() => onDeleteProject(p.id)} className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-md" title="Delete project">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

/* 2. DOWNLOAD CENTRE */
export const DownloadsView: React.FC<{
  downloads: DownloadJob[];
  onAction: (id: string, action: 'pause' | 'resume' | 'retry' | 'cancel') => Promise<void>;
}> = ({ downloads, onAction }) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] overflow-hidden">
    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
      <h2 className="text-sm font-semibold">Download &amp; Verification Centre</h2>
      <span className="text-xs font-mono tabular-nums text-slate-500">{downloads.length} total jobs</span>
    </div>
    {downloads.length === 0 ? (
      <div className="p-10 text-center text-xs text-slate-500">
        No downloads queued yet. Install an app or download a model to track progress and SHA256 verification here.
      </div>
    ) : (
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {downloads.map((d) => {
          const pct = d.totalBytes > 0 ? Math.round((d.downloadedBytes / d.totalBytes) * 100) : 0;
          return (
            <div key={d.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium truncate">{d.title}</span>
                  <span className="text-xs text-slate-500">· {d.requester}</span>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500">
                  {formatBytes(d.downloadedBytes)} / {formatBytes(d.totalBytes)} ({pct}%) · Status: {d.status} ·{' '}
                  {d.verified ? 'SHA256 Verified' : 'Pending Checksum'}
                </div>
                <div className="h-1.5 w-full max-w-md rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full ws-accent-bg" style={{ width: `${pct}%` }} />
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {d.status === 'downloading' && (
                  <button onClick={() => onAction(d.id, 'pause')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700">
                    <Pause className="w-3.5 h-3.5" /> Pause
                  </button>
                )}
                {(d.status === 'paused' || d.status === 'downloading') && (
                  <button onClick={() => onAction(d.id, 'resume')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950">
                    <Play className="w-3.5 h-3.5" /> Complete &amp; Verify
                  </button>
                )}
                {d.status === 'failed' && (
                  <button onClick={() => onAction(d.id, 'retry')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700">
                    <RotateCcw className="w-3.5 h-3.5" /> Retry
                  </button>
                )}
                {(d.status === 'downloading' || d.status === 'paused' || d.status === 'queued') && (
                  <button onClick={() => onAction(d.id, 'cancel')} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-rose-500/30 text-rose-500">
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    )}
  </div>
);

/* 3. PERSISTENT TASK QUEUE */
export const TaskQueueView: React.FC<{
  tasks: TaskQueueJob[];
  serializeGpu: boolean;
  onAction: (id: string, action: 'pause' | 'resume' | 'retry' | 'cancel') => Promise<void>;
}> = ({ tasks, serializeGpu, onAction }) => {
  const [openLogId, setOpenLogId] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 flex items-center justify-between text-xs">
        <span>GPU Task Serialization (4GB VRAM Protection): <strong>{serializeGpu ? 'Active (1 GPU job max)' : 'Parallel'}</strong></span>
        <span className="font-mono tabular-nums text-slate-500">{tasks.length} persisted tasks</span>
      </div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] divide-y divide-slate-200 dark:divide-slate-800">
        {tasks.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">No tasks queued yet. Run a workflow or render a video project.</div>
        ) : (
          tasks.map((t) => (
            <div key={t.id} className="p-4 space-y-2">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{t.title}</div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {t.engine} · {t.stage} · {t.progress}% · {t.estimatedVramMb} MB VRAM · {formatShortTime(t.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {t.status === 'running' && (
                    <button onClick={() => onAction(t.id, 'pause')} className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700">Pause</button>
                  )}
                  {(t.status === 'paused' || t.status === 'queued' || t.status === 'failed') && (
                    <button onClick={() => onAction(t.id, 'resume')} className="px-2.5 py-1 text-xs font-semibold rounded ws-accent-bg text-slate-950">Resume</button>
                  )}
                  {(t.status === 'running' || t.status === 'queued' || t.status === 'paused') && (
                    <button onClick={() => onAction(t.id, 'cancel')} className="px-2.5 py-1 text-xs rounded border border-rose-500/30 text-rose-500">Cancel Safely</button>
                  )}
                  <button
                    onClick={() => setOpenLogId(openLogId === t.id ? null : t.id)}
                    className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700"
                  >
                    {openLogId === t.id ? 'Hide Logs' : 'Logs'}
                  </button>
                </div>
              </div>
              {openLogId === t.id && (
                <pre className="p-3 rounded-lg bg-slate-950 text-slate-300 text-[11px] font-mono overflow-x-auto">
                  {t.logs.join('\n')}
                </pre>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* 4. VISUAL WORKFLOW BUILDER */
export const WorkflowsBuilderView: React.FC<{
  workflows: WorkflowTemplate[];
  projects?: StudioProject[];
  onSaveWorkflow: (wf: WorkflowTemplate) => Promise<void>;
  onRunWorkflow: (id: string, projectId?: string) => Promise<WorkflowRunResult | void>;
}> = ({ workflows, projects = [], onSaveWorkflow, onRunWorkflow }) => {
  const [selected, setSelected] = useState<WorkflowTemplate>(workflows[0]);
  const [targetProjectId, setTargetProjectId] = useState<string>(projects[0]?.id || '');
  const [newNodeTitle, setNewNodeTitle] = useState('');
  const [newNodeEngine, setNewNodeEngine] = useState('Piper TTS');
  const [newNodeVram, setNewNodeVram] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [stepOutputs, setStepOutputs] = useState<string[]>([]);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (selected) {
      const updated = workflows.find((w) => w.id === selected.id);
      if (updated) setSelected(updated);
    } else if (workflows[0]) {
      setSelected(workflows[0]);
    }
  }, [workflows]);

  useEffect(() => {
    if (!targetProjectId && projects[0]) {
      setTargetProjectId(projects[0].id);
    }
  }, [projects, targetProjectId]);

  const addNode = async () => {
    if (!newNodeTitle.trim() || !selected) return;
    const node: WorkflowNode = {
      id: `node-${Date.now()}`,
      title: newNodeTitle.trim(),
      engine: newNodeEngine,
      action: 'Custom pipeline step',
      requiresGpu: newNodeVram > 0,
      estimatedVramMb: Number(newNodeVram) || 0,
      config: {},
    };
    const updated = { ...selected, nodes: [...selected.nodes, node] };
    setSelected(updated);
    await onSaveWorkflow(updated);
    setNewNodeTitle('');
    setStatusMsg('Node added & saved to SQLite.');
  };

  const removeNode = async (nodeId: string) => {
    if (!selected) return;
    const updated = { ...selected, nodes: selected.nodes.filter((n) => n.id !== nodeId) };
    setSelected(updated);
    await onSaveWorkflow(updated);
  };

  const createNewWorkflow = async () => {
    const wf: WorkflowTemplate = {
      id: `wf-${Date.now()}`,
      name: `Custom Pipeline ${workflows.length + 1}`,
      description: 'User-built modular workstation workflow',
      category: 'Custom',
      lastRunAt: null,
      lastStatus: 'idle',
      nodes: [
        { id: `n-${Date.now()}`, title: 'Input Prep', engine: 'Local Agent', action: 'Prepare inputs', requiresGpu: false, estimatedVramMb: 0, config: {} },
      ],
    };
    await onSaveWorkflow(wf);
    setSelected(wf);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Saved Workflows</h2>
          <button onClick={createNewWorkflow} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950">
            <Plus className="w-3.5 h-3.5" /> New
          </button>
        </div>
        <div className="space-y-2">
          {workflows.map((w) => (
            <button
              key={w.id}
              onClick={() => setSelected(w)}
              className={`w-full text-left p-3 rounded-lg border ${
                selected?.id === w.id ? 'ws-accent-border ws-accent-soft' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="text-sm font-medium">{w.name}</div>
              <div className="text-xs text-slate-500 mt-0.5">{w.nodes.length} nodes · {w.lastStatus}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        {selected && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">{selected.name}</h3>
                <p className="text-xs text-slate-500">{selected.description}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {projects.length > 0 && (
                  <select
                    value={targetProjectId}
                    onChange={(e) => setTargetProjectId(e.target.value)}
                    className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>Target: {p.title}</option>
                    ))}
                  </select>
                )}
                <button
                  disabled={running}
                  onClick={async () => {
                    setRunning(true);
                    setStepOutputs([]);
                    try {
                      const res = await onRunWorkflow(selected.id, targetProjectId || undefined);
                      if (res?.summary) {
                        setStatusMsg(res.summary);
                        setStepOutputs(res.stepOutputs || []);
                      } else {
                        setStatusMsg('Workflow executed and logged in Task Queue.');
                      }
                    } finally {
                      setRunning(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
                >
                  <Play className="w-3.5 h-3.5" /> {running ? 'Executing...' : 'Execute Workflow'}
                </button>
              </div>
            </div>

            {statusMsg && (
              <div className="p-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-400 space-y-1">
                <div className="font-semibold">{statusMsg}</div>
                {stepOutputs.map((line, i) => (
                  <div key={i} className="text-[11px] text-emerald-300">• {line}</div>
                ))}
              </div>
            )}

            {/* Visual Node Graph */}
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-3">
              {selected.nodes.map((node, idx) => (
                <div key={node.id} className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-full border border-cyan-500/40 flex items-center justify-center text-xs font-mono shrink-0">
                    {idx + 1}
                  </div>
                  <div className="flex-1 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">{node.title}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {node.engine} · {node.action} · {node.estimatedVramMb} MB VRAM
                      </div>
                    </div>
                    <button onClick={() => removeNode(node.id)} className="p-1 text-slate-400 hover:text-rose-500">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Node Form */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <input value={newNodeTitle} onChange={(e) => setNewNodeTitle(e.target.value)} placeholder="New Step Title" className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]" />
              <select value={newNodeEngine} onChange={(e) => setNewNodeEngine(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]">
                <option value="AI Brain">AI Brain</option>
                <option value="ComfyUI (--lowvram)">ComfyUI (--lowvram)</option>
                <option value="Synfig Studio">Synfig Studio</option>
                <option value="Piper TTS">Piper TTS</option>
                <option value="Rhubarb Lip Sync">Rhubarb Lip Sync</option>
                <option value="FFmpeg">FFmpeg</option>
              </select>
              <button onClick={addNode} className="px-3 py-2 rounded-lg font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]">
                + Add Node
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Node VRAM Estimate (MB):</span>
              <input type="number" value={newNodeVram} onChange={(e) => setNewNodeVram(Number(e.target.value))} className="w-24 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-transparent font-mono" />
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* 5. GITHUB EXPLORER */
export const GitHubExplorerView: React.FC<{
  offlineMode: boolean;
  onStageRepo: (repo: AppCatalogItem) => Promise<void>;
  onInstallApp: (id: string) => Promise<void>;
}> = ({ offlineMode, onStageRepo, onInstallApp }) => {
  const [query, setQuery] = useState('comfyui');
  const [results, setResults] = useState<AppCatalogItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState('');
  const [loading, setLoading] = useState(false);

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    try {
      const r = await fetch(`/api/github/search?q=${encodeURIComponent(query)}`);
      const json = (await r.json()) as { source: string; repositories: AppCatalogItem[] };
      setResults(json.repositories || []);
      setSourceLabel(json.source);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={search} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search GitHub AI repos, ComfyUI custom nodes, animation rigs, skills..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
          />
        </div>
        <button type="submit" disabled={loading} className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950 whitespace-nowrap">
          {loading ? 'Searching...' : offlineMode ? 'Search Offline Catalog' : 'Search GitHub + Catalog'}
        </button>
      </form>

      {sourceLabel && (
        <div className="text-xs text-slate-500">
          Source: <span className="font-mono">{sourceLabel}</span> · Unverified external GitHub repos require license &amp; script inspection before installation.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {results.map((repo) => (
          <div key={repo.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5" /> {repo.license} · {repo.maintenanceStatus}
                </div>
                <h3 className="text-base font-semibold mt-1">{repo.name}</h3>
              </div>
              {repo.verifiedFacts.includes('live from GitHub') ? (
                <span className="text-xs text-amber-500 inline-flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Unverified</span>
              ) : (
                <span className="text-xs text-emerald-500 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Verified</span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{repo.shortDescription}</p>
            <div className="text-[11px] text-slate-500">{repo.securityNotes}</div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
              <a href={repo.githubRepo} target="_blank" rel="noreferrer" className="text-xs ws-accent-text inline-flex items-center gap-1 hover:underline">
                View Source <ExternalLink className="w-3 h-3" />
              </a>
              <button
                onClick={async () => {
                  await onStageRepo(repo);
                  await onInstallApp(repo.id);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
              >
                <Download className="w-3.5 h-3.5" /> Safe Staged Install
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* 6. PLUGINS & SKILLS */
export const PluginsSkillsView: React.FC<{
  apps: AppCatalogItem[];
  onToggle: (id: string) => Promise<void>;
  onInstall: (id: string) => Promise<void>;
}> = ({ apps, onToggle, onInstall }) => {
  const plugins = apps.filter((a) => a.kind === 'plugin' || a.kind === 'skill' || a.kind === 'github_repo');
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {plugins.map((p) => (
        <div key={p.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">{p.category} · {p.license}</div>
              <h3 className="text-base font-semibold">{p.name}</h3>
            </div>
            {p.status === 'installed' ? (
              <label className="inline-flex items-center gap-2 text-xs">
                <span>{p.enabled ? 'Enabled' : 'Disabled'}</span>
                <input type="checkbox" checked={p.enabled} onChange={() => onToggle(p.id)} className="accent-cyan-500" />
              </label>
            ) : (
              <button onClick={() => onInstall(p.id)} className="px-3 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950">
                Stage &amp; Install
              </button>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">{p.shortDescription}</p>
          <div className="text-[11px] text-slate-500">{p.compatibilityNote}</div>
        </div>
      ))}
    </div>
  );
};
