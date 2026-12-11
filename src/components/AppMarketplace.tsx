import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { AppCategory, AppCatalogItem } from '../types/workstation';
import { formatMb } from '../lib/api';

interface AppMarketplaceProps {
  apps: AppCatalogItem[];
  initialSelectedId?: string | null;
  onInstall: (id: string) => Promise<void>;
  onRepair: (id: string) => Promise<void>;
  onRollback: (id: string) => Promise<void>;
  onUninstall: (id: string) => Promise<void>;
}

const CATEGORIES: Array<'All' | AppCategory> = [
  'All',
  'AI Image Generation',
  'AI Video Generation',
  '2D Animation',
  '3D Animation',
  'Character Rigging',
  'Lip-sync and Facial Animation',
  'Text-to-Speech',
  'Speech-to-Text',
  'Voice Processing',
  'Audio and Music',
  'Video Editing',
  'Background and Asset Creation',
  'Local LLMs',
  'AI Agents',
  'Developer Tools',
  'GitHub Repositories',
  'Plugins and Extensions',
  'Skills and Workflows',
];

export const AppMarketplace: React.FC<AppMarketplaceProps> = ({
  apps,
  initialSelectedId,
  onInstall,
  onRepair,
  onRollback,
  onUninstall,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | AppCategory>('All');
  const [sortBy, setSortBy] = useState<'recommended' | 'lightweight' | 'updated' | 'alpha'>('recommended');
  const [statusFilter, setStatusFilter] = useState<'all' | 'installed' | 'available'>('all');
  const [detailApp, setDetailApp] = useState<AppCatalogItem | null>(
    () => (initialSelectedId ? apps.find((a) => a.id === initialSelectedId) || null : null)
  );
  const [confirmInstallApp, setConfirmInstallApp] = useState<AppCatalogItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = apps.filter((a) => {
      if (category !== 'All' && a.category !== category) return false;
      if (statusFilter === 'installed' && a.status !== 'installed') return false;
      if (statusFilter === 'available' && a.status === 'installed') return false;
      if (!q) return true;
      const hay = `${a.name} ${a.category} ${a.shortDescription} ${a.longDescription} ${a.tags.join(' ')} ${a.githubRepo}`.toLowerCase();
      return hay.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'lightweight') return a.diskSizeMb - b.diskSizeMb;
      if (sortBy === 'updated') return b.lastUpdated.localeCompare(a.lastUpdated);
      if (sortBy === 'alpha') return a.name.localeCompare(b.name);
      const tierScore = { minimal: 0, recommended: 1, optional: 2 };
      return tierScore[a.recommendedTier] - tierScore[b.recommendedTier];
    });
  }, [apps, category, query, sortBy, statusFilter]);

  const handleConfirmInstall = async () => {
    if (!confirmInstallApp) return;
    setBusyId(confirmInstallApp.id);
    try {
      await onInstall(confirmInstallApp.id);
      setConfirmInstallApp(null);
    } finally {
      setBusyId(null);
    }
  };

  const compatibilityLabel = (c: AppCatalogItem['compatibility']) => {
    switch (c) {
      case 'optimal':
        return { text: 'Optimal for 4GB VRAM / CPU', cls: 'text-emerald-500' };
      case 'compatible_cpu_fallback':
        return { text: 'Compatible (CPU Fallback)', cls: 'text-cyan-400' };
      case 'constrained_4gb':
        return { text: 'Constrained on 4GB VRAM', cls: 'text-amber-500' };
      default:
        return { text: 'Exceeds 4GB VRAM Budget', cls: 'text-rose-500' };
    }
  };

  return (
    <div className="space-y-5">
      {/* Search & Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search AI tools, 2D animation, Nepali TTS, ComfyUI nodes, GitHub skills..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as 'All' | AppCategory)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="recommended">Sort: Recommended</option>
              <option value="lightweight">Sort: Lightweight First</option>
              <option value="updated">Sort: Recently Updated</option>
              <option value="alpha">Sort: Alphabetical</option>
            </select>

            <div className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
              {(['all', 'installed', 'available'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1 text-xs rounded-md capitalize whitespace-nowrap ${
                    statusFilter === s
                      ? 'ws-accent-bg text-slate-950 font-semibold'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-12 text-center">
          <p className="text-sm font-medium">No matching applications or extensions found.</p>
          <button
            onClick={() => { setQuery(''); setCategory('All'); setStatusFilter('all'); }}
            className="mt-3 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((app) => {
            const comp = compatibilityLabel(app.compatibility);
            const isInstalled = app.status === 'installed' || app.status === 'update_available';
            return (
              <div
                key={app.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {app.category} · {app.license} · {app.offlineCapable ? 'Offline Ready' : 'Online'}
                  </div>
                  <h3 className="text-base font-semibold mt-1">{app.name}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-2">
                    {app.shortDescription}
                  </p>

                  <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-1 text-xs">
                    <div className={`font-medium ${comp.cls}`}>{comp.text}</div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      v{app.installedVersion || app.latestVersion} · {formatMb(app.downloadSizeMb)} DL · {app.minVramGb}GB VRAM min
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    onClick={() => setDetailApp(app)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D] whitespace-nowrap"
                  >
                    View Details
                  </button>

                  {isInstalled ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium text-emerald-500 inline-flex items-center gap-1 mr-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Installed
                      </span>
                      <button
                        onClick={() => onRepair(app.id)}
                        title="Repair & verify"
                        className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onRollback(app.id)}
                        title="Rollback version"
                        className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onUninstall(app.id)}
                        title="Uninstall"
                        className="p-1.5 rounded-md border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmInstallApp(app)}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950 whitespace-nowrap"
                    >
                      Install
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Application Detail Modal */}
      {detailApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500">{detailApp.category} · {detailApp.license}</div>
                <h3 className="text-lg font-semibold">{detailApp.name}</h3>
              </div>
              <button onClick={() => setDetailApp(null)} className="p-1.5 rounded-md hover:bg-slate-800/50">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto text-sm">
              <p className="text-slate-600 dark:text-slate-300">{detailApp.longDescription}</p>
              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-[#111317] p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div><span className="text-slate-500">Latest Version:</span> <span className="font-mono">{detailApp.latestVersion}</span></div>
                <div><span className="text-slate-500">Install Method:</span> {detailApp.installMethod}</div>
                <div><span className="text-slate-500">Download / Disk:</span> <span className="font-mono tabular-nums">{formatMb(detailApp.downloadSizeMb)} / {formatMb(detailApp.diskSizeMb)}</span></div>
                <div><span className="text-slate-500">Min RAM / VRAM:</span> <span className="font-mono tabular-nums">{detailApp.minRamGb}GB / {detailApp.minVramGb}GB</span></div>
              </div>
              <div className="space-y-2 text-xs">
                <div><strong className="text-slate-200">Verified Facts:</strong> <span className="text-slate-400">{detailApp.verifiedFacts}</span></div>
                <div><strong className="text-slate-200">Estimated RTX 3050 4GB Assessment:</strong> <span className="text-slate-400">{detailApp.compatibilityNote}</span></div>
                <div><strong className="text-slate-200">Security &amp; Permissions:</strong> <span className="text-slate-400">{detailApp.securityNotes} ({detailApp.permissions.join(', ')})</span></div>
                <div><strong className="text-slate-200">Known Limitations:</strong> <span className="text-slate-400">{detailApp.knownLimitations}</span></div>
              </div>
              <div className="flex flex-wrap gap-3 text-xs pt-2">
                <a href={detailApp.officialWebsite} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 ws-accent-text hover:underline">
                  Official Website <ExternalLink className="w-3 h-3" />
                </a>
                {detailApp.githubRepo && (
                  <a href={detailApp.githubRepo} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 ws-accent-text hover:underline">
                    GitHub Repository <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 dark:border-slate-800">
              <button onClick={() => setDetailApp(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">
                Close
              </button>
              {detailApp.status !== 'installed' && (
                <button
                  onClick={() => { const a = detailApp; setDetailApp(null); setConfirmInstallApp(a); }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
                >
                  Guided Install
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Guided Staged Installation Confirmation */}
      {confirmInstallApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold">Approve Staged Installation</h3>
                <p className="text-xs text-slate-500 mt-0.5">{confirmInstallApp.name} v{confirmInstallApp.latestVersion}</p>
              </div>
              <button onClick={() => setConfirmInstallApp(null)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="text-xs space-y-2 bg-slate-50 dark:bg-[#111317] p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <div><strong>License:</strong> {confirmInstallApp.license}</div>
              <div><strong>Install Target:</strong> Isolated directory inside D:\AI-Workstation-Hub\Applications</div>
              <div><strong>Dependencies:</strong> {confirmInstallApp.dependencies.length ? confirmInstallApp.dependencies.join(', ') : 'None'}</div>
              <div><strong>Download / Disk:</strong> {formatMb(confirmInstallApp.downloadSizeMb)} / {formatMb(confirmInstallApp.diskSizeMb)}</div>
            </div>
            {confirmInstallApp.compatibility === 'exceeds_4gb' || confirmInstallApp.compatibility === 'constrained_4gb' ? (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{confirmInstallApp.compatibilityNote}</span>
              </div>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmInstallApp(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                disabled={busyId === confirmInstallApp.id}
                onClick={handleConfirmInstall}
                className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
              >
                {busyId === confirmInstallApp.id ? 'Staging & Verifying...' : 'Approve & Install Isolated'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
