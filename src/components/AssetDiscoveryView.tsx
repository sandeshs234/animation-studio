import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FolderHeart,
  Heart,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { apiRequest, formatBytes } from '../lib/api';
import { AssetCategory, AssetRecord } from '../types/workstation';

interface AssetDiscoveryViewProps {
  assets: AssetRecord[];
  offlineMode: boolean;
  onRefresh: () => Promise<void>;
  onPromoteToCharacter?: (assetId: string) => Promise<void>;
}

const SAMPLE_NL_QUERIES = [
  'funny village doctor wearing glasses and white coat',
  'cute talking brown dog',
  'traditional nepali village house',
  'green forest with river and mountains',
  'school classroom with blackboard',
  'cartoon bird with expressive eyes',
];

export const AssetDiscoveryView: React.FC<AssetDiscoveryViewProps> = ({
  assets,
  offlineMode,
  onRefresh,
  onPromoteToCharacter,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | AssetCategory>('all');
  const [format, setFormat] = useState<'all' | 'svg' | 'png'>('all');
  const [commercialOnly, setCommercialOnly] = useState(false);
  const [viewFilter, setViewFilter] = useState<'all' | 'downloaded' | 'favorites' | 'quarantined'>('all');

  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<AssetRecord[] | null>(null);
  const [expandedTerms, setExpandedTerms] = useState<string[]>([]);
  const [detectedStyle, setDetectedStyle] = useState<string | null>(null);
  const [liveSource, setLiveSource] = useState<string>('local_catalog');
  const [selected, setSelected] = useState<AssetRecord | null>(assets[0] || null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Safe SVG Import State
  const [showImport, setShowImport] = useState(false);
  const [impTitle, setImpTitle] = useState('');
  const [impAuthor, setImpAuthor] = useState('Studio Artist');
  const [impLicense, setImpLicense] = useState('CC0 1.0 Public Domain');
  const [impCategory, setImpCategory] = useState<AssetCategory>('prop');
  const [impSvg, setImpSvg] = useState(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="42" fill="#06B6D4"/><circle cx="60" cy="60" r="18" fill="#FDE047"/></svg>`
  );

  const runSearch = async (overrideQ?: string) => {
    const q = overrideQ !== undefined ? overrideQ : query;
    setQuery(q);
    setSearching(true);
    setActionErr(null);
    setActionMsg(null);
    try {
      const params = new URLSearchParams({
        q,
        category,
        format,
        commercialOnly: String(commercialOnly),
      });
      const res = await apiRequest<{
        expandedTerms: string[];
        detectedStyle: string;
        liveSource: string;
        assets: AssetRecord[];
      }>(`/api/assets/search?${params.toString()}`);
      setSearchResults(res.assets);
      setExpandedTerms(res.expandedTerms);
      setDetectedStyle(res.detectedStyle);
      setLiveSource(res.liveSource);
      if (res.assets.length > 0) setSelected(res.assets[0]);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Asset search failed');
    } finally {
      setSearching(false);
    }
  };

  const displayedAssets = useMemo(() => {
    const base = searchResults ?? assets;
    return base.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (format !== 'all' && a.format !== format) return false;
      if (commercialOnly && (a.commercialUse !== 'allowed' || a.quarantined)) return false;
      if (viewFilter === 'downloaded') return a.status === 'downloaded';
      if (viewFilter === 'favorites') return a.favorite;
      if (viewFilter === 'quarantined') return a.quarantined || a.status === 'quarantined';
      return true;
    });
  }, [searchResults, assets, category, format, commercialOnly, viewFilter]);

  const handleDownloadAsset = async (asset: AssetRecord, confirmQuarantineReview = false) => {
    setActionErr(null);
    setActionMsg(null);
    try {
      const res = await apiRequest<{ asset: AssetRecord }>('/api/assets/download', {
        method: 'POST',
        body: JSON.stringify({
          id: asset.id,
          asset,
          confirmQuarantineReview,
        }),
      });
      setSelected(res.asset);
      setActionMsg(`Saved "${res.asset.title}" cleanly to D:\\AI-Workstation-Hub\\Workspaces\\Assets.`);
      await onRefresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Asset download failed');
    }
  };

  const handleImportSvg = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    setActionMsg(null);
    try {
      const res = await apiRequest<{ asset: AssetRecord }>('/api/assets/import', {
        method: 'POST',
        body: JSON.stringify({
          title: impTitle,
          author: impAuthor,
          licenseName: impLicense,
          category: impCategory,
          svgContent: impSvg,
        }),
      });
      setSelected(res.asset);
      setShowImport(false);
      setImpTitle('');
      setActionMsg(`Sanitized and imported "${res.asset.title}" (${res.asset.licenseName}).`);
      await onRefresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'SVG import rejected');
    }
  };

  const handleToggleFavorite = async (asset: AssetRecord) => {
    await apiRequest(`/api/assets/${asset.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ favorite: !asset.favorite }),
    });
    await onRefresh();
  };

  const handleMarkSafeLicense = async (asset: AssetRecord, licenseName: string) => {
    const res = await apiRequest<{ asset: AssetRecord }>(`/api/assets/${asset.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ licenseName }),
    });
    setSelected(res.asset);
    setActionMsg(`Updated license for "${res.asset.title}" to ${licenseName}.`);
    await onRefresh();
  };

  const handleDeleteAsset = async (asset: AssetRecord) => {
    await apiRequest(`/api/assets/${asset.id}`, { method: 'DELETE' });
    setSearchResults((prev) => (prev ? prev.filter((x) => x.id !== asset.id) : null));
    if (selected?.id === asset.id) setSelected(null);
    await onRefresh();
  };

  const downloadedCount = assets.filter((a) => a.status === 'downloaded').length;
  const quarantinedCount = assets.filter((a) => a.quarantined).length;

  return (
    <div className="space-y-5">
      {/* Header & Search Controls */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Intelligent Free Vector &amp; Asset Discovery</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Natural-language search across Openclipart, SVG Repo, Kenney, Studio Vector Pack{offlineMode ? ' (Offline mode: local cache only)' : ', and live Wikimedia Commons API'}.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono tabular-nums text-slate-500">
              {downloadedCount} local · {quarantinedCount} quarantined
            </span>
            <button
              onClick={() => setShowImport((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg ws-accent-bg text-slate-950"
            >
              <Upload className="w-3.5 h-3.5" /> Safe SVG Import
            </button>
          </div>
        </div>

        {/* Natural-Language Search Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="flex flex-wrap gap-2"
        >
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Describe character, animal, background, or prop in plain English..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] focus:outline-none focus:border-cyan-500"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
          >
            <Sparkles className="w-3.5 h-3.5" /> {searching ? 'Expanding & Searching...' : 'Discover Assets'}
          </button>
          {searchResults !== null && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSearchResults(null);
                setExpandedTerms([]);
                setDetectedStyle(null);
              }}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Clear Search
            </button>
          )}
        </form>

        {/* Natural-language suggestion presets */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-slate-500">Try queries:</span>
          {SAMPLE_NL_QUERIES.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => runSearch(q)}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-800 hover:border-cyan-500/60 text-slate-600 dark:text-slate-300 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Query Expansion Diagnostics */}
        {expandedTerms.length > 0 && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-slate-500">Expanded keywords: </span>
              <span className="font-mono text-cyan-500">{expandedTerms.join(', ')}</span>
            </div>
            <div className="text-slate-500">
              Style: <span className="text-slate-200">{detectedStyle}</span> · Source: <span className="font-mono">{liveSource}</span>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'downloaded', 'favorites', 'quarantined'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setViewFilter(tab)}
                className={`px-3 py-1.5 rounded-lg capitalize font-medium ${
                  viewFilter === tab
                    ? 'ws-accent-bg text-slate-950 font-semibold'
                    : 'border border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                {tab === 'all' ? 'All Assets' : tab === 'downloaded' ? 'Offline Library' : tab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as 'all' | AssetCategory)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="all">All Categories</option>
              <option value="character">Characters</option>
              <option value="animal">Animals</option>
              <option value="background">Backgrounds</option>
              <option value="prop">Props</option>
              <option value="sprite">Sprites</option>
            </select>

            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as 'all' | 'svg' | 'png')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="all">All Formats</option>
              <option value="svg">SVG Vector</option>
              <option value="png">PNG Image</option>
            </select>

            <label className="inline-flex items-center gap-1.5 cursor-pointer px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <input
                type="checkbox"
                checked={commercialOnly}
                onChange={(e) => setCommercialOnly(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>Commercial-safe only</span>
            </label>
          </div>
        </div>
      </section>

      {actionErr && (
        <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-400 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{actionErr}</span>
        </div>
      )}
      {actionMsg && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-400 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionMsg}</span>
        </div>
      )}

      {/* Safe SVG Sanitizer Import Drawer */}
      {showImport && (
        <form
          onSubmit={handleImportSvg}
          className="rounded-xl border border-cyan-500/40 bg-white dark:bg-[#181B22] p-5 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <FileCode2 className="w-4 h-4 ws-accent-text" /> Import &amp; Sanitize Local SVG
            </h3>
            <span className="text-slate-500">Blocks &lt;script&gt;, on* handlers, &lt;foreignObject&gt;, and javascript: URIs</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              required
              value={impTitle}
              onChange={(e) => setImpTitle(e.target.value)}
              placeholder="Asset title (e.g. Sunburst Lantern)"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <input
              value={impAuthor}
              onChange={(e) => setImpAuthor(e.target.value)}
              placeholder="Creator / Author"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <input
              value={impLicense}
              onChange={(e) => setImpLicense(e.target.value)}
              placeholder="License (CC0 1.0, CC-BY 4.0, MIT...)"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <select
              value={impCategory}
              onChange={(e) => setImpCategory(e.target.value as AssetCategory)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="character">Character</option>
              <option value="animal">Animal</option>
              <option value="background">Background</option>
              <option value="prop">Prop</option>
            </select>
          </div>
          <textarea
            rows={4}
            value={impSvg}
            onChange={(e) => setImpSvg(e.target.value)}
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono text-[11px]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 font-semibold rounded-lg ws-accent-bg text-slate-950"
            >
              Sanitize, Deduplicate &amp; Store
            </button>
          </div>
        </form>
      )}

      {/* Results Grid + Provenance Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 content-start">
          {displayedAssets.map((a) => {
            const active = selected?.id === a.id;
            return (
              <div
                key={a.id}
                onClick={() => setSelected(a)}
                className={`rounded-xl border bg-white dark:bg-[#181B22] p-3.5 space-y-2.5 cursor-pointer transition-colors ${
                  active
                    ? 'ws-accent-border ring-1 ring-cyan-500/40'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                <div className="h-32 rounded-lg bg-[#0D1016] border border-slate-800 flex items-center justify-center overflow-hidden p-2">
                  <img src={a.previewDataUrl} alt={a.title} className="max-h-full max-w-full object-contain" />
                </div>

                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-semibold leading-snug line-clamp-2">{a.title}</h3>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFavorite(a);
                      }}
                      title="Toggle favorite"
                      className={a.favorite ? 'text-rose-400' : 'text-slate-500 hover:text-slate-300'}
                    >
                      <Heart className="w-3.5 h-3.5" fill={a.favorite ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {a.category} · {a.format.toUpperCase()} · {a.sourceAdapter}
                  </div>
                  <div className="mt-1 text-[11px] flex items-center gap-1">
                    {a.quarantined ? (
                      <span className="text-amber-400 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Quarantined License
                      </span>
                    ) : a.status === 'downloaded' ? (
                      <span className="text-emerald-500 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Offline Ready
                      </span>
                    ) : (
                      <span className="text-slate-400">{a.licenseName}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {displayedAssets.length === 0 && (
            <div className="col-span-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-8 text-center text-xs text-slate-500">
              No assets matched the current filters. Try clearing filters or running a broader query.
            </div>
          )}
        </div>

        {/* Right Provenance & Safety Details */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-4 h-fit text-xs">
          {selected ? (
            <>
              <div className="h-40 rounded-lg bg-[#0D1016] border border-slate-800 flex items-center justify-center p-3">
                <img src={selected.previewDataUrl} alt={selected.title} className="max-h-full max-w-full object-contain" />
              </div>

              <div>
                <h3 className="text-sm font-semibold">{selected.title}</h3>
                <p className="text-slate-500 mt-1">{selected.description}</p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5">
                  {selected.quarantined ? (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-amber-400">Quarantined: Unclear License</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="text-emerald-500">Commercial &amp; Safety Verified</span>
                    </>
                  )}
                </div>
                <div><span className="text-slate-500">License:</span> {selected.licenseName}</div>
                <div><span className="text-slate-500">Author:</span> {selected.author}</div>
                <div><span className="text-slate-500">Commercial Use:</span> {selected.commercialUse}</div>
                <div><span className="text-slate-500">Collection:</span> {selected.collection}</div>
                <div className="font-mono text-[11px] text-slate-500 break-all">
                  SHA256: {selected.sha256.slice(0, 20)}... · {formatBytes(selected.fileSizeBytes)}
                </div>
                {selected.localPath && (
                  <div className="font-mono text-[11px] text-cyan-500 break-all">{selected.localPath}</div>
                )}
              </div>

              <div className="space-y-1">
                <div className="text-slate-500 font-medium">Required Project Attribution</div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-[11px]">
                  {selected.attributionText}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                {selected.status !== 'downloaded' && !selected.quarantined && (
                  <button
                    onClick={() => handleDownloadAsset(selected, false)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold rounded-lg ws-accent-bg text-slate-950"
                  >
                    <Download className="w-3.5 h-3.5" /> Save to Offline Library
                  </button>
                )}
                {selected.quarantined && (
                  <div className="w-full space-y-2">
                    <div className="text-[11px] text-amber-400">
                      Cannot use in commercial renders while license is unclear. Verify license below:
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleMarkSafeLicense(selected, 'CC-BY 4.0')}
                        className="flex-1 py-1.5 rounded-lg border border-emerald-500/50 text-emerald-400 font-medium"
                      >
                        Approve as CC-BY 4.0
                      </button>
                      <button
                        onClick={() => handleDownloadAsset(selected, false)}
                        className="py-1.5 px-2.5 rounded-lg border border-slate-700 text-slate-400"
                        title="Demonstrates safety quarantine enforcement"
                      >
                        Test Block
                      </button>
                    </div>
                  </div>
                )}
                {onPromoteToCharacter &&
                  !selected.quarantined &&
                  (selected.category === 'character' || selected.category === 'animal' || selected.category === 'sprite') && (
                    <button
                      onClick={async () => {
                        setActionErr(null);
                        try {
                          await onPromoteToCharacter(selected.id);
                          setActionMsg(`Sent "${selected.title}" to Character Factory.`);
                        } catch (err) {
                          setActionErr(err instanceof Error ? err.message : 'Character promotion failed');
                        }
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 font-semibold rounded-lg border border-cyan-500/50 bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Send to Character Factory
                    </button>
                  )}
                <button
                  onClick={() => handleDeleteAsset(selected)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-slate-500 space-y-2">
              <FolderHeart className="w-6 h-6 mx-auto opacity-50" />
              <div>Select an asset card to inspect provenance, license rules, and SHA256 safety status.</div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
