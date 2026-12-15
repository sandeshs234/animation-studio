import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  GitBranch,
  History,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  GitHubRepoInspection,
  InstallAuditEvent,
  IntegratedSkillEntry,
} from '../types/workstation';

interface GitHubSkillsViewsProps {
  mode: 'explorer' | 'integrated-tools';
  onRegistryChanged: () => Promise<void>;
}

export const GitHubSkillsViews: React.FC<GitHubSkillsViewsProps> = ({
  mode,
  onRegistryChanged,
}) => {
  const [categories, setCategories] = useState<string[]>(['All Categories']);
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [query, setQuery] = useState('');
  const [repos, setRepos] = useState<GitHubRepoInspection[]>([]);
  const [inspected, setInspected] = useState<GitHubRepoInspection | null>(null);
  const [skills, setSkills] = useState<IntegratedSkillEntry[]>([]);
  const [logs, setLogs] = useState<InstallAuditEvent[]>([]);
  const [approvalRepo, setApprovalRepo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [catRes, searchRes, regRes, logRes] = await Promise.all([
        apiRequest<{ categories: string[] }>('/api/github-skills/categories'),
        apiRequest<{ items: GitHubRepoInspection[] }>(
          `/api/github-skills/search?q=${encodeURIComponent(query)}&category=${encodeURIComponent(selectedCategory)}`
        ),
        apiRequest<{ skills: IntegratedSkillEntry[] }>('/api/github-skills/registry'),
        apiRequest<{ logs: InstallAuditEvent[] }>('/api/install-logs'),
      ]);
      setCategories(catRes.categories);
      setRepos(searchRes.items);
      setSkills(regRes.skills);
      setLogs(logRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load GitHub Skills Ecosystem.');
    }
  }, [query, selectedCategory]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleInspect = async (repoFullName: string) => {
    setBusy(`inspect-${repoFullName}`);
    setError(null);
    try {
      const res = await apiRequest<{ inspection: GitHubRepoInspection }>('/api/github-skills/inspect', {
        method: 'POST',
        body: JSON.stringify({ repoFullName }),
      });
      setInspected(res.inspection);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Repository inspection failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleApproveInstall = async (repoFullName: string) => {
    setBusy(`install-${repoFullName}`);
    setError(null);
    try {
      const res = await apiRequest<{ skill: IntegratedSkillEntry }>('/api/github-skills/install', {
        method: 'POST',
        body: JSON.stringify({ repoFullName, approvedByUser: true }),
      });
      setApprovalRepo(null);
      setMessage(`Installed "${res.skill.name}" into isolated workspace directory (${res.skill.classification}).`);
      await loadData();
      await onRegistryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Skill installation blocked.');
    } finally {
      setBusy(null);
    }
  };

  const handleSkillAction = async (skillId: string, action: 'test' | 'toggle' | 'rollback') => {
    setBusy(`${action}-${skillId}`);
    setError(null);
    try {
      const res = await apiRequest<{ skill: IntegratedSkillEntry }>(`/api/github-skills/${skillId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setMessage(
        action === 'test'
          ? `Test result for ${res.skill.name}: ${res.skill.testSummary}`
          : action === 'rollback'
            ? `Rolled back ${res.skill.name} cleanly.`
            : `${res.skill.name} is now ${res.skill.enabled ? 'enabled' : 'disabled'}.`
      );
      await loadData();
      await onRegistryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Action ${action} failed.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wide text-slate-500">
            {mode === 'explorer' ? (
              <GitBranch className="w-4 h-4 ws-accent-text" />
            ) : (
              <Wrench className="w-4 h-4 ws-accent-text" />
            )}
            <span>
              {mode === 'explorer'
                ? 'GitHub Skills & Open-Source Tool Discovery (20 Categories)'
                : 'Integrated Tools Manager · Isolated Sandbox & Rollback'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Inspects real README/dependencies/licenses, runs static security risk scans, classifies skill types, and requires explicit approval before isolated staging.
          </p>
        </div>
        <button
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Registry
        </button>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-500 flex justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="underline">Dismiss</button>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="underline">Dismiss</button>
        </div>
      )}

      {mode === 'explorer' && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search open-source GitHub repositories, MCP servers, animation/TTS/whisper tools..."
                className="w-full pl-9 pr-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111317]"
              />
            </div>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111317]"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {inspected && (
            <div className="rounded-xl border border-cyan-500/40 bg-white dark:bg-[#181B22] p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">{inspected.repoFullName}</h3>
                  <div className="font-mono text-[11px] text-slate-500">
                    License: {inspected.license} · Class: {inspected.classification} · Hardware: {inspected.hardwareFit} · Windows 11:{' '}
                    {inspected.windows11Compatible ? 'Compatible' : 'Check OS Notes'}
                  </div>
                </div>
                <button onClick={() => setInspected(null)} className="text-slate-500 hover:text-slate-300">
                  Close Inspector
                </button>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{inspected.readmeExcerpt}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold mb-1">Dependencies &amp; Key Files</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    Deps: {inspected.dependencies.join(', ')} | Files: {inspected.keyFiles.join(', ')}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold flex items-center gap-1 mb-1">
                    {inspected.securityVerdict === 'safe' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                    )}
                    Security Scan: {inspected.securityVerdict.toUpperCase()}
                  </div>
                  <div className="text-[11px] text-slate-500">{inspected.securityFindings.join('; ')}</div>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {repos.map((r) => {
              const awaiting = approvalRepo === r.repoFullName;
              const alreadyInstalled = skills.some(
                (s) => s.repoFullName.toLowerCase() === r.repoFullName.toLowerCase() && s.installStatus === 'installed'
              );
              return (
                <div
                  key={r.repoFullName}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm">{r.repoFullName}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {r.category} · {r.classification} · {r.license} · ★ {r.stars.toLocaleString()}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-cyan-500">{r.hardwareFit}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{r.description}</p>
                  <div className="text-[11px] font-mono text-slate-500">
                    Functions: {r.availableFunctions.join(', ')} · RAM ~{r.estimatedRamMb}MB
                  </div>

                  {awaiting ? (
                    <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 space-y-2">
                      <div className="font-medium">
                        Approve isolated installation of "{r.repoFullName}" into workstation Skills folder?
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => void handleApproveInstall(r.repoFullName)}
                          disabled={busy !== null}
                          className="px-3 py-1 rounded ws-accent-bg text-slate-950 font-semibold"
                        >
                          Approve &amp; Install Isolated
                        </button>
                        <button
                          onClick={() => setApprovalRepo(null)}
                          className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        onClick={() => void handleInspect(r.repoFullName)}
                        disabled={busy === `inspect-${r.repoFullName}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                      >
                        <Search className="w-3.5 h-3.5" /> Deep Inspect README &amp; Security
                      </button>
                      {alreadyInstalled ? (
                        <span className="inline-flex items-center gap-1 text-emerald-500 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Registered
                        </span>
                      ) : (
                        <button
                          onClick={() => setApprovalRepo(r.repoFullName)}
                          disabled={r.securityVerdict === 'flagged'}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold ws-accent-bg text-slate-950 disabled:opacity-40"
                        >
                          <Download className="w-3.5 h-3.5" /> Approve &amp; Integrate
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {mode === 'integrated-tools' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 overflow-x-auto">
            <h3 className="text-sm font-semibold mb-3">Registered Skills &amp; Integrated Tools ({skills.length})</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3 font-medium">Tool / Skill</th>
                  <th className="py-2 pr-3 font-medium">Classification</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Security &amp; Test</th>
                  <th className="py-2 pr-3 font-medium">Functions</th>
                  <th className="py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {skills.map((s) => (
                  <tr key={s.skillId}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{s.repoFullName} · {s.license}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{s.classification}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      {s.installStatus} · {s.enabled ? 'Enabled' : 'Disabled'}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1 font-mono text-[11px]">
                        {s.securityVerdict === 'safe' ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                        )}
                        <span>{s.securityVerdict}</span> · <span>test: {s.testStatus}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{s.testSummary}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                      {s.availableFunctions.join(', ')}
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          onClick={() => void handleSkillAction(s.skillId, 'test')}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                        >
                          <Play className="w-3 h-3" /> Test
                        </button>
                        <button
                          onClick={() => void handleSkillAction(s.skillId, 'toggle')}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                        >
                          <Power className="w-3 h-3" /> {s.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          onClick={() => void handleSkillAction(s.skillId, 'rollback')}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                        >
                          <RotateCcw className="w-3 h-3" /> Rollback
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <History className="w-4 h-4 ws-accent-text" /> Installation &amp; Rollback Audit Log ({logs.length})
            </h3>
            <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
              {logs.length === 0 ? (
                <div className="text-slate-500">No install/rollback events logged yet.</div>
              ) : (
                logs.map((l) => (
                  <div
                    key={l.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono font-semibold text-cyan-500">[{l.action}]</span>{' '}
                      <span className="font-medium">{l.targetName}</span> —{' '}
                      <span className="text-slate-500">{l.details}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">{l.timestamp}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
