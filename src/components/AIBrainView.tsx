import React, { useEffect, useState } from 'react';
import { BookOpen, Brain, CheckCircle2, Cpu, ExternalLink, KeyRound, Plug, Plus, RefreshCw, Search, Shield, Sparkles, Trash2, WifiOff, Wrench } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { AIProvider, BrainGenerateResult, BrainMemoryItem, ResearchDossier, TaskRoutingRule } from '../types/workstation';

interface BrainEcosystemStatus {
  machineTierLabel: string;
  activeProfile: string;
  offlineMode: boolean;
  enabledSkillsCount: number;
  enabledSkills: Array<{ skillId: string; name: string; classification: string; functions: string[] }>;
  recommendedModels: Array<{ id: string; name: string; taskDomain: string; placement: string; score: number }>;
  savedReferencesCount: number;
}

interface AIBrainViewProps {
  providers: AIProvider[];
  routingRules: TaskRoutingRule[];
  brainMemory?: BrainMemoryItem[];
  offlineMode: boolean;
  onSaveProvider: (
    id: string,
    patch: Partial<AIProvider> & { apiKey?: string }
  ) => Promise<void>;
  onTestProvider: (id: string) => Promise<{ ok: boolean; error: string | null; models: string[]; latencyMs: number }>;
  onUpdateRouting: (rule: TaskRoutingRule) => Promise<void>;
  onRefresh?: () => Promise<void>;
}

export const AIBrainView: React.FC<AIBrainViewProps> = ({
  providers,
  routingRules,
  brainMemory = [],
  offlineMode,
  onSaveProvider,
  onTestProvider,
  onUpdateRouting,
  onRefresh,
}) => {
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [endpointDrafts, setEndpointDrafts] = useState<Record<string, string>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testMessages, setTestMessages] = useState<Record<string, string>>({});
  const [memScope, setMemScope] = useState<'all' | BrainMemoryItem['scope']>('all');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [newMemScope, setNewMemScope] = useState<BrainMemoryItem['scope']>('project');
  const [researchQuery, setResearchQuery] = useState('Nepal Himalayan village architecture danphe');
  const [researching, setResearching] = useState(false);
  const [researchDossier, setResearchDossier] = useState<ResearchDossier | null>(null);
  const [savedFindingId, setSavedFindingId] = useState<string | null>(null);
  const [labRole, setLabRole] = useState<TaskRoutingRule['taskRole']>('story_writing');
  const [labPrompt, setLabPrompt] = useState('Write a 3-scene cheerful Nepali children cartoon moral beat about sharing water in a Himalayan village.');
  const [labRunning, setLabRunning] = useState(false);
  const [labResult, setLabResult] = useState<BrainGenerateResult | null>(null);
  const [labError, setLabError] = useState<string | null>(null);
  const [ecoStatus, setEcoStatus] = useState<BrainEcosystemStatus | null>(null);

  useEffect(() => {
    void apiRequest<BrainEcosystemStatus>('/api/brain/status')
      .then((res) => setEcoStatus(res))
      .catch(() => null);
  }, [providers, offlineMode]);

  const handleSave = async (p: AIProvider) => {
    const patch: Partial<AIProvider> & { apiKey?: string } = {
      endpoint: endpointDrafts[p.id] ?? p.endpoint,
    };
    if (keyDrafts[p.id]) {
      patch.apiKey = keyDrafts[p.id];
    }
    await onSaveProvider(p.id, patch);
    setKeyDrafts((prev) => ({ ...prev, [p.id]: '' }));
    setTestMessages((prev) => ({ ...prev, [p.id]: 'Saved securely in server vault.' }));
  };

  const handleTest = async (p: AIProvider) => {
    setTestingId(p.id);
    try {
      const res = await onTestProvider(p.id);
      setTestMessages((prev) => ({
        ...prev,
        [p.id]: res.ok
          ? `Connected in ${res.latencyMs}ms · ${res.models.length} models discovered`
          : res.error || 'Unavailable',
      }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <Shield className="w-4 h-4 ws-accent-text shrink-0" />
          <span>
            API credentials are encrypted on the backend vault and never exposed to client code or exported configurations.
            {offlineMode ? ' Offline Mode is active: remote providers are paused while Local Ollama and the Deterministic Planner remain available.' : ''}
          </span>
        </div>
      </div>

      {/* AI Brain Hardware, Model, Skill & Reference Awareness Status */}
      {ecoStatus && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Cpu className="w-4 h-4 ws-accent-text" /> AI Brain Ecosystem Integration Status
            </h3>
            <span className="font-mono text-xs text-cyan-500">
              {ecoStatus.machineTierLabel} · Profile: {ecoStatus.activeProfile}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-emerald-500" /> Enabled Skills ({ecoStatus.enabledSkillsCount})
              </div>
              <div className="text-slate-500">
                {ecoStatus.enabledSkills.map((s) => s.name).join(', ') || 'None enabled'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-semibold">Hardware-Matched Models ({ecoStatus.recommendedModels.length})</div>
              <div className="text-slate-500">
                {ecoStatus.recommendedModels.slice(0, 3).map((m) => `${m.name} (${m.score}%)`).join(', ')}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-semibold">Reference Studio Memory</div>
              <div className="text-slate-500 font-mono tabular-nums">
                {ecoStatus.savedReferencesCount} saved YouTube / TikTok / Local reference(s) ready for adaptation.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Providers Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {providers.map((p) => {
          const endpointVal = endpointDrafts[p.id] ?? p.endpoint;
          return (
            <div
              key={p.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold">{p.name}</h3>
                    <span className="text-xs text-slate-500">
                      · {p.isPaidService ? 'Paid Optional API' : 'Free / Local'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs">
                    {p.status === 'connected' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-500 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <WifiOff className="w-3.5 h-3.5" /> {p.status}
                      </span>
                    )}
                    {p.maskedKey && (
                      <span className="font-mono text-slate-500">· Key: {p.maskedKey}</span>
                    )}
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <span>{p.enabled ? 'Enabled' : 'Disabled'}</span>
                  <input
                    type="checkbox"
                    checked={p.enabled}
                    onChange={() => onSaveProvider(p.id, { enabled: !p.enabled })}
                    className="accent-cyan-500"
                  />
                </label>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block mb-1 text-slate-500">API Endpoint</label>
                  <input
                    value={endpointVal}
                    onChange={(e) => setEndpointDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono"
                  />
                </div>

                {p.kind !== 'ollama' && (
                  <div>
                    <label className="block mb-1 text-slate-500 flex items-center gap-1">
                      <KeyRound className="w-3 h-3" /> API Key (stored in server vault only)
                    </label>
                    <input
                      type="password"
                      value={keyDrafts[p.id] || ''}
                      onChange={(e) => setKeyDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder={p.hasApiKey ? 'Stored securely (enter new key to replace)' : 'Enter API key...'}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono"
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block mb-1 text-slate-500">Timeout (ms)</label>
                    <input
                      type="number"
                      value={p.timeoutMs}
                      onChange={(e) => onSaveProvider(p.id, { timeoutMs: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 text-slate-500">Retries</label>
                    <input
                      type="number"
                      value={p.maxRetries}
                      onChange={(e) => onSaveProvider(p.id, { maxRetries: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 text-slate-500">Spend Cap ($)</label>
                    <input
                      type="number"
                      value={p.spendingLimitUsd}
                      disabled={!p.isPaidService}
                      onChange={(e) => onSaveProvider(p.id, { spendingLimitUsd: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums disabled:opacity-50"
                    />
                  </div>
                </div>

                {p.availableModels.length > 0 && (
                  <div>
                    <label className="block mb-1 text-slate-500">Default Model (fetched from provider)</label>
                    <select
                      value={p.defaultModel}
                      onChange={(e) => onSaveProvider(p.id, { defaultModel: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono"
                    >
                      {p.availableModels.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {(testMessages[p.id] || p.lastError) && (
                <div className="text-xs px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-slate-400">
                  {testMessages[p.id] || p.lastError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  onClick={() => handleSave(p)}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                >
                  Save Config
                </button>
                <button
                  disabled={testingId === p.id}
                  onClick={() => handleTest(p)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
                >
                  {testingId === p.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plug className="w-3.5 h-3.5" />}
                  Test Connection
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Task Routing Matrix */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div>
          <h3 className="text-base font-semibold">AI Task Routing &amp; Offline Fallbacks</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Assign specific providers and fallback models to each workstation reasoning role.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-4 font-medium">Task Role</th>
                <th className="py-2 pr-4 font-medium">Primary Provider</th>
                <th className="py-2 pr-4 font-medium">Model ID</th>
                <th className="py-2 font-medium">Offline Fallback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {routingRules.map((rule) => (
                <tr key={rule.taskRole}>
                  <td className="py-2.5 pr-4 font-medium">{rule.label}</td>
                  <td className="py-2.5 pr-4">
                    <select
                      value={rule.providerId}
                      onChange={(e) => onUpdateRouting({ ...rule, providerId: e.target.value })}
                      className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                    >
                      <option value="offline-deterministic">Built-in Offline Planner</option>
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pr-4">
                    <input
                      value={rule.modelId}
                      onChange={(e) => onUpdateRouting({ ...rule, modelId: e.target.value })}
                      className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono w-48"
                    />
                  </td>
                  <td className="py-2.5 text-slate-500 font-mono">{rule.fallbackModelId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Scoped AI Brain Memory Inspector */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Brain className="w-4 h-4 ws-accent-text" /> Scoped AI Brain Memory
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Inspectable, editable rules for visual style, character locks, continuity constraints, and custom storytelling instructions.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(['all', 'global', 'project', 'character', 'continuity', 'instructions'] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setMemScope(sc)}
                className={`px-2.5 py-1 rounded-lg capitalize ${
                  memScope === sc ? 'ws-accent-bg text-slate-950 font-semibold' : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {sc}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiRequest('/api/brain/memory', {
              method: 'POST',
              body: JSON.stringify({ scope: newMemScope, title: memTitle, content: memContent }),
            });
            setMemTitle('');
            setMemContent('');
            await onRefresh?.();
          }}
          className="grid grid-cols-1 md:grid-cols-12 gap-2 text-xs p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800"
        >
          <select
            value={newMemScope}
            onChange={(e) => setNewMemScope(e.target.value as BrainMemoryItem['scope'])}
            className="md:col-span-2 px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
          >
            <option value="global">Global</option>
            <option value="project">Project</option>
            <option value="character">Character</option>
            <option value="continuity">Continuity</option>
            <option value="instructions">Instructions</option>
          </select>
          <input
            required
            value={memTitle}
            onChange={(e) => setMemTitle(e.target.value)}
            placeholder="Memory rule title..."
            className="md:col-span-3 px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
          />
          <input
            required
            value={memContent}
            onChange={(e) => setMemContent(e.target.value)}
            placeholder="Memory instruction or visual lock..."
            className="md:col-span-5 px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
          />
          <button
            type="submit"
            className="md:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 font-semibold rounded-lg ws-accent-bg text-slate-950"
          >
            <Plus className="w-3.5 h-3.5" /> Add Memory
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {brainMemory
            .filter((m) => memScope === 'all' || m.scope === memScope)
            .map((m) => (
              <div key={m.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">{m.title}</div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-cyan-500 capitalize">{m.scope}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/brain/memory/${m.id}`, { method: 'DELETE' });
                        await onRefresh?.();
                      }}
                      className="text-slate-500 hover:text-rose-400"
                      title="Delete memory item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-slate-400 leading-relaxed">{m.content}</p>
              </div>
            ))}
        </div>
      </section>

      {/* Story & Cultural Research Dossier */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <BookOpen className="w-4 h-4 ws-accent-text" /> Cultural, Character &amp; Story Research Engine
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {offlineMode
                ? 'Offline Mode active: searching built-in Himalayan cultural, wildlife, and storycraft dossiers.'
                : 'Queries live Wikipedia & curated cultural references, extracting visual cues & Nepali dialogue starters.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['Nepali village life', 'Danphe bird', 'Dhaka topi', 'Fox fables'].map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={async () => {
                  setResearchQuery(topic);
                  setResearching(true);
                  try {
                    const res = await apiRequest<ResearchDossier>('/api/research/query', {
                      method: 'POST',
                      body: JSON.stringify({ query: topic }),
                    });
                    setResearchDossier(res);
                  } finally {
                    setResearching(false);
                  }
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500/60"
              >
                {topic}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setResearching(true);
            try {
              const res = await apiRequest<ResearchDossier>('/api/research/query', {
                method: 'POST',
                body: JSON.stringify({ query: researchQuery }),
              });
              setResearchDossier(res);
            } finally {
              setResearching(false);
            }
          }}
          className="flex flex-wrap gap-2 text-xs"
        >
          <input
            value={researchQuery}
            onChange={(e) => setResearchQuery(e.target.value)}
            placeholder="Research Nepali folklore, village costumes, mountain animals, lighting..."
            className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
          />
          <button
            type="submit"
            disabled={researching}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            {researching ? 'Researching...' : 'Run Research'}
          </button>
        </form>

        {researchDossier && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {researchDossier.findings.map((f) => (
              <div key={f.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm">{f.title}</div>
                    <div className="text-[11px] text-slate-500">{f.sourceName} · {f.liveVerified ? 'Live Web Verified' : 'Offline Reference'}</div>
                  </div>
                  <a href={f.sourceUrl} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline inline-flex items-center gap-1 shrink-0">
                    Source <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-slate-300 leading-relaxed">{f.summary}</p>
                <div className="text-[11px] text-slate-400">
                  <span className="text-slate-500">Visual Cues:</span> {f.visualCues.join(' · ')}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/api/brain/memory', {
                      method: 'POST',
                      body: JSON.stringify({
                        scope: f.category === 'character' ? 'character' : 'continuity',
                        title: `Research: ${f.title}`,
                        content: `${f.summary} Visual cues: ${f.visualCues.join(', ')}.`,
                      }),
                    });
                    setSavedFindingId(f.id);
                    await onRefresh?.();
                  }}
                  className="px-3 py-1 rounded border border-cyan-500/40 text-cyan-400 font-medium"
                >
                  {savedFindingId === f.id ? 'Saved to Brain Memory' : 'Save Finding to Brain Memory'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
      {/* Interactive AI Brain Prompt & Story Lab */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 ws-accent-text" /> AI Brain Interactive Prompt &amp; Routing Lab
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Test live routed Ollama / OpenRouter execution or built-in offline reasoning with your active Scoped Brain Memory locks applied automatically.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              { label: 'Story Beat', role: 'story_writing' as const, prompt: 'Outline a warm bilingual cartoon opening set at a Nepali stone tap with Muna and Bhalu Dai.' },
              { label: 'Character Lock', role: 'character_prompt' as const, prompt: 'Create visual identity & viseme rules for a cheerful mountain bird guide.' },
              { label: 'QC Check', role: 'quality_check' as const, prompt: 'List continuity and child-safety checks before rendering an episode.' },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setLabRole(p.role);
                  setLabPrompt(p.prompt);
                }}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500/60"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLabRunning(true);
            setLabError(null);
            try {
              const res = await apiRequest<BrainGenerateResult>('/api/brain/generate', {
                method: 'POST',
                body: JSON.stringify({ taskRole: labRole, prompt: labPrompt }),
              });
              setLabResult(res);
            } catch (err) {
              setLabError(err instanceof Error ? err.message : 'AI Brain execution failed');
            } finally {
              setLabRunning(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <select
              value={labRole}
              onChange={(e) => setLabRole(e.target.value as TaskRoutingRule['taskRole'])}
              className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              {routingRules.map((r) => (
                <option key={r.taskRole} value={r.taskRole}>{r.label}</option>
              ))}
            </select>
            <input
              required
              value={labPrompt}
              onChange={(e) => setLabPrompt(e.target.value)}
              placeholder="Enter prompt to route through AI Brain..."
              className="md:col-span-7 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <button
              type="submit"
              disabled={labRunning}
              className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {labRunning ? 'Running...' : 'Run Prompt'}
            </button>
          </div>
        </form>

        {labError && (
          <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-400">
            {labError}
          </div>
        )}

        {labResult && (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-emerald-500 font-semibold">
                {labResult.providerName} · {labResult.modelUsed}
              </span>
              <span className="text-slate-500">
                {labResult.liveLlmUsed ? 'Live LLM' : 'Offline Brain'} · {labResult.memoryRulesApplied} memory rule(s) · {labResult.latencyMs}ms
              </span>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-slate-200 leading-relaxed">{labResult.output}</pre>
          </div>
        )}
      </section>
    </div>
  );
};
