import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Boxes,
  CheckCircle2,
  Download,
  FolderClock,
  Globe,
  HardDrive,
  History,
  Image as ImageIcon,
  Link2,
  Lock,
  PlugZap,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trees,
  Users,
} from 'lucide-react';
import {
  AIProvider,
  AssetRecord,
  AuditLogEntry,
  CharacterRig,
  EnvironmentPreset,
  IntegrationItem,
  NavSectionId,
  NotificationItem,
  OnlineBackgroundCandidate,
  OnlineCharacterCandidate,
  ProductionTemplate,
  ProjectRevision,
  RuntimeItem,
  StorageSummary,
  StudioProject,
  VersionHistoryEntry,
  VoiceProfile,
  WorkstationSettings,
} from '../types/workstation';
import { apiRequest, formatShortTime } from '../lib/api';
import { IntegrationManagerView, RuntimeManagerView } from './InfrastructureViews';

/* 1. RUNTIME AND ENGINE MANAGER */
export const RuntimeAndEngineView: React.FC<{
  runtimes: RuntimeItem[];
  integrations: IntegrationItem[];
  onVerifyRuntime: (id: string) => Promise<void>;
  onVerifyIntegration: (id: string) => Promise<void>;
}> = ({ runtimes, integrations, onVerifyRuntime, onVerifyIntegration }) => {
  const [tab, setTab] = useState<'runtimes' | 'integrations'>('runtimes');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4">
        <div>
          <h2 className="text-base font-semibold">Runtime &amp; Engine Manager</h2>
          <p className="text-xs text-slate-500">
            Manage isolated Python 3.11/3.12, FFmpeg, Node.js runtimes and verify live engine adapter links.
          </p>
        </div>
        <div className="flex gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#111317] text-xs">
          <button
            onClick={() => setTab('runtimes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              tab === 'runtimes' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" /> Isolated Runtimes ({runtimes.length})
          </button>
          <button
            onClick={() => setTab('integrations')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
              tab === 'integrations' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5" /> Engine Integrations ({integrations.length})
          </button>
        </div>
      </div>

      {tab === 'runtimes' ? (
        <RuntimeManagerView runtimes={runtimes} onVerifyRuntime={onVerifyRuntime} />
      ) : (
        <IntegrationManagerView integrations={integrations} onVerifyIntegration={onVerifyIntegration} />
      )}
    </div>
  );
};

/* 2. CHARACTER LIBRARY */
export const CharacterLibraryView: React.FC<{
  characters: CharacterRig[];
  assets: AssetRecord[];
  voices: VoiceProfile[];
  offlineMode: boolean;
  activeProject: StudioProject | null;
  onOpenFactory: (charId: string) => void;
  onAssignToProject: (charId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}> = ({
  characters,
  assets,
  voices,
  offlineMode,
  activeProject,
  onOpenFactory,
  onAssignToProject,
  onRefresh,
}) => {
  const [query, setQuery] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState<'all' | CharacterRig['species']>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showOnlinePanel, setShowOnlinePanel] = useState(false);
  const [onlineTab, setOnlineTab] = useState<'search' | 'url'>('search');
  const [onlineQuery, setOnlineQuery] = useState('nepali fox teacher girl');
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [liveSourceActive, setLiveSourceActive] = useState(false);
  const [onlineCandidates, setOnlineCandidates] = useState<OnlineCharacterCandidate[]>([]);
  const [storingId, setStoringId] = useState<string | null>(null);
  const [quarantineConfirmCandidate, setQuarantineConfirmCandidate] =
    useState<OnlineCharacterCandidate | null>(null);

  // Direct URL fetch form
  const [urlName, setUrlName] = useState('');
  const [urlImage, setUrlImage] = useState('');
  const [urlSpecies, setUrlSpecies] = useState<CharacterRig['species']>('human');
  const [urlAuthor, setUrlAuthor] = useState('');
  const [urlLicense, setUrlLicense] = useState('CC0 1.0 Public Domain');
  const [urlOutfit, setUrlOutfit] = useState('');
  const [urlVoiceId, setUrlVoiceId] = useState(voices[0]?.id || 'voice-ne-muna');
  const [urlQuarantineConfirm, setUrlQuarantineConfirm] = useState(false);

  const filtered = characters.filter((c) => {
    if (speciesFilter !== 'all' && c.species !== speciesFilter) return false;
    if (!query.trim()) return true;
    const hay = `${c.name} ${c.role} ${c.outfit} ${c.personality} ${c.id}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  const runOnlineSearch = async (searchText?: string) => {
    const q = (searchText ?? onlineQuery).trim();
    setSearchingOnline(true);
    setErrorMsg(null);
    setQuarantineConfirmCandidate(null);
    try {
      const res = await apiRequest<{
        liveSource: boolean;
        candidates: OnlineCharacterCandidate[];
      }>(`/api/characters/online-search?q=${encodeURIComponent(q)}`);
      setOnlineCandidates(res.candidates);
      setLiveSourceActive(res.liveSource);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Online character search failed.');
    } finally {
      setSearchingOnline(false);
    }
  };

  const storeCandidateInLibrary = async (
    cand: OnlineCharacterCandidate,
    confirmQuarantineReview = false
  ) => {
    setStoringId(cand.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        character: CharacterRig;
        alreadyExisted: boolean;
      }>('/api/characters/fetch-online', {
        method: 'POST',
        body: JSON.stringify({
          candidate: cand,
          confirmQuarantineReview,
        }),
      });
      await onRefresh();
      setQuarantineConfirmCandidate(null);
      setNotice(
        res.alreadyExisted
          ? `"${res.character.name}" is already stored in your Character Library.`
          : `Fetched "${res.character.name}" (${cand.licenseName}), sanitized SVG/image, and stored it in Character & Asset Libraries.`
      );
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 422) {
        setQuarantineConfirmCandidate(cand);
      }
      setErrorMsg(e.message);
    } finally {
      setStoringId(null);
    }
  };

  const storeDirectUrlCharacter = async (confirmQuarantineReview = false) => {
    setStoringId('direct-url');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        character: CharacterRig;
        alreadyExisted: boolean;
      }>('/api/characters/fetch-online', {
        method: 'POST',
        body: JSON.stringify({
          name: urlName,
          imageUrl: urlImage,
          species: urlSpecies,
          author: urlAuthor || 'Online Creator',
          licenseName: urlLicense,
          outfit: urlOutfit || `Fetched from ${urlImage}`,
          voiceId: urlVoiceId,
          confirmQuarantineReview,
        }),
      });
      await onRefresh();
      setUrlQuarantineConfirm(false);
      setUrlName('');
      setUrlImage('');
      setUrlOutfit('');
      setNotice(
        res.alreadyExisted
          ? `"${res.character.name}" matched an existing checksum and is ready in Character Library.`
          : `Safely downloaded "${res.character.name}", verified checksum & SVG rules, and stored in Character Library.`
      );
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 422) {
        setUrlQuarantineConfirm(true);
      }
      setErrorMsg(e.message);
    } finally {
      setStoringId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <Users className="w-4 h-4 ws-accent-text" /> Character Library
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Search reusable cartoon puppets, fetch new verified characters online, and assign rigs to{' '}
            {activeProject ? `"${activeProject.title}"` : 'your active project'}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, outfit, ID..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
          </div>
          <select
            value={speciesFilter}
            onChange={(e) => setSpeciesFilter(e.target.value as 'all' | CharacterRig['species'])}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
          >
            <option value="all">All Species</option>
            <option value="human">Human</option>
            <option value="animal">Animal</option>
            <option value="bird">Bird</option>
          </select>
          <button
            onClick={() => {
              const next = !showOnlinePanel;
              setShowOnlinePanel(next);
              if (next && onlineCandidates.length === 0) {
                void runOnlineSearch(onlineQuery);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            {showOnlinePanel ? 'Hide Online Fetch' : 'Fetch Online Character'}
          </button>
        </div>
      </div>

      {showOnlinePanel && (
        <div className="rounded-xl border border-cyan-500/35 bg-white dark:bg-[#181B22] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Globe className="w-4 h-4 ws-accent-text" /> Fetch Online Character &amp; Store in Library
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {offlineMode
                  ? 'Offline Mode is active: showing curated offline open-license packs. Disable Offline Mode in Settings for live web fetching.'
                  : 'All fetched SVGs and images are URL-checked, sanitized, hashed (SHA256), license-verified, and saved as reusable Character Rigs.'}
              </p>
            </div>
            <div className="flex gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#111317] text-xs">
              <button
                onClick={() => setOnlineTab('search')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium whitespace-nowrap ${
                  onlineTab === 'search' ? 'ws-accent-bg text-slate-950' : 'text-slate-500'
                }`}
              >
                <Search className="w-3.5 h-3.5" /> Online Repositories
              </button>
              <button
                onClick={() => setOnlineTab('url')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium whitespace-nowrap ${
                  onlineTab === 'url' ? 'ws-accent-bg text-slate-950' : 'text-slate-500'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" /> Direct Image / SVG URL
              </button>
            </div>
          </div>

          {onlineTab === 'search' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  value={onlineQuery}
                  onChange={(e) => setOnlineQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runOnlineSearch();
                  }}
                  placeholder="Describe character (e.g. village schoolgirl, clever red fox, teacher, robot)..."
                  className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
                <button
                  onClick={() => void runOnlineSearch()}
                  disabled={searchingOnline}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  {searchingOnline ? 'Searching...' : 'Search Characters Online'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span>Quick topics:</span>
                {['schoolgirl', 'fox', 'teacher', 'robot', 'eagle', 'grandma'].map((topic) => (
                  <button
                    key={topic}
                    onClick={() => {
                      setOnlineQuery(topic);
                      void runOnlineSearch(topic);
                    }}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500/50"
                  >
                    {topic}
                  </button>
                ))}
                {liveSourceActive && (
                  <span className="ml-auto text-emerald-500 font-medium">
                    Live Wikimedia Commons results included
                  </span>
                )}
              </div>

              {quarantineConfirmCandidate && (
                <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      "{quarantineConfirmCandidate.name}" carries an unclear license (
                      {quarantineConfirmCandidate.licenseName}). Confirm manual review to import anyway.
                    </span>
                  </div>
                  <button
                    onClick={() => void storeCandidateInLibrary(quarantineConfirmCandidate, true)}
                    className="px-3 py-1 rounded bg-amber-500 text-slate-950 font-semibold whitespace-nowrap"
                  >
                    Confirm &amp; Store Anyway
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {onlineCandidates.map((cand) => {
                  const alreadyInAssets = assets.some(
                    (a) => a.title.toLowerCase() === cand.name.toLowerCase() && a.status === 'downloaded'
                  );
                  const alreadyInChars = characters.some(
                    (c) => c.name.toLowerCase() === cand.name.toLowerCase()
                  );
                  return (
                    <div
                      key={cand.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] p-3 flex flex-col justify-between gap-3"
                    >
                      <div className="flex gap-3">
                        <div className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                          <img
                            src={cand.previewDataUrl}
                            alt={cand.name}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-xs font-semibold truncate">{cand.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {cand.sourceAdapter} · {cand.species} · {cand.format.toUpperCase()}
                          </div>
                          <div
                            className={`text-[11px] font-medium ${
                              cand.quarantined ? 'text-amber-400' : 'text-emerald-500'
                            }`}
                          >
                            {cand.licenseName}
                          </div>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{cand.description}</p>
                      <button
                        disabled={storingId === cand.id || (alreadyInAssets && alreadyInChars)}
                        onClick={() => void storeCandidateInLibrary(cand, false)}
                        className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold ${
                          alreadyInAssets && alreadyInChars
                            ? 'border border-emerald-500/40 text-emerald-500'
                            : 'ws-accent-bg text-slate-950'
                        } disabled:opacity-70`}
                      >
                        {alreadyInAssets && alreadyInChars ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Stored in Library
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />{' '}
                            {storingId === cand.id ? 'Fetching & Sanitizing...' : 'Fetch & Store in Library'}
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-500 font-medium">Character Name</span>
                  <input
                    value={urlName}
                    onChange={(e) => setUrlName(e.target.value)}
                    placeholder="e.g. Himalayan Ranger"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-slate-500 font-medium">Remote SVG / PNG / WEBP URL (https://...)</span>
                  <input
                    value={urlImage}
                    onChange={(e) => setUrlImage(e.target.value)}
                    placeholder="https://upload.wikimedia.org/.../character.svg"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 font-medium">Species</span>
                  <select
                    value={urlSpecies}
                    onChange={(e) => setUrlSpecies(e.target.value as CharacterRig['species'])}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  >
                    <option value="human">Human</option>
                    <option value="animal">Animal</option>
                    <option value="bird">Bird</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 font-medium">Author / Creator</span>
                  <input
                    value={urlAuthor}
                    onChange={(e) => setUrlAuthor(e.target.value)}
                    placeholder="Artist or repository name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 font-medium">License</span>
                  <select
                    value={urlLicense}
                    onChange={(e) => setUrlLicense(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  >
                    <option value="CC0 1.0 Public Domain">CC0 1.0 Public Domain</option>
                    <option value="CC-BY 4.0">CC-BY 4.0 (Attribution)</option>
                    <option value="CC-BY-NC 4.0">CC-BY-NC 4.0 (Non-Commercial)</option>
                    <option value="Unknown">Unknown / Unverified</option>
                  </select>
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-slate-500 font-medium">Outfit &amp; Visual Notes</span>
                  <input
                    value={urlOutfit}
                    onChange={(e) => setUrlOutfit(e.target.value)}
                    placeholder="e.g. Emerald jacket, boots, hiking backpack"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500 font-medium">Default Voice Profile</span>
                  <select
                    value={urlVoiceId}
                    onChange={(e) => setUrlVoiceId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  >
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.language})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {urlQuarantineConfirm && (
                <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-amber-300">
                    The license "{urlLicense}" requires explicit confirmation before adding to your library.
                  </span>
                  <button
                    onClick={() => void storeDirectUrlCharacter(true)}
                    className="px-3 py-1 rounded bg-amber-500 text-slate-950 font-semibold whitespace-nowrap"
                  >
                    Confirm License &amp; Fetch
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-500">
                  Private LAN/loopback URLs are blocked automatically; remote SVGs pass through strict sanitization.
                </span>
                <button
                  disabled={storingId === 'direct-url' || offlineMode}
                  onClick={() => void storeDirectUrlCharacter(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg ws-accent-bg text-slate-950 font-semibold disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {storingId === 'direct-url' ? 'Downloading & Storing...' : 'Fetch URL & Store in Library'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-400">
          {errorMsg}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-400">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((c) => {
          const assigned = activeProject?.characterIds.includes(c.id);
          const readyViewsCount = Object.values(c.views).filter(Boolean).length;
          const linkedAsset = assets.find((a) => c.assetIds.includes(a.id));
          return (
            <div
              key={c.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-start gap-3">
                  {linkedAsset?.previewDataUrl && (
                    <div className="w-14 h-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                      <img
                        src={linkedAsset.previewDataUrl}
                        alt={c.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold truncate">{c.name}</h3>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {c.id} · {c.species}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                        c.readiness.overallPct >= 75 ? 'text-emerald-500' : 'text-amber-400'
                      }`}
                    >
                      {c.readiness.overallPct}% ready
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 line-clamp-2">{c.outfit}</p>
                <div className="flex items-center gap-1.5">
                  {Object.values(c.palette).map((hex, i) => (
                    <span key={i} className="w-4 h-4 rounded border border-white/15" style={{ backgroundColor: hex }} title={hex} />
                  ))}
                  <span className="text-[11px] text-slate-500 ml-1">
                    {readyViewsCount}/6 views · {c.parts.length} parts · {c.language}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                <button
                  onClick={() => onOpenFactory(c.id)}
                  className="flex-1 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
                >
                  Open in Character Factory
                </button>
                {activeProject && (
                  <button
                    disabled={assigned}
                    onClick={async () => {
                      await onAssignToProject(c.id);
                      setNotice(`Assigned "${c.name}" to "${activeProject.title}".`);
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      assigned
                        ? 'border border-emerald-500/40 text-emerald-500'
                        : 'ws-accent-bg text-slate-950'
                    }`}
                  >
                    {assigned ? 'In Active Project' : 'Assign to Project'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* 3. BACKGROUND & PROP LIBRARY */
export const BackgroundPropLibraryView: React.FC<{
  environments: EnvironmentPreset[];
  assets: AssetRecord[];
  activeProject: StudioProject | null;
  offlineMode?: boolean;
  onApplyEnvironment: (env: EnvironmentPreset) => Promise<void>;
  onAttachAssetToProject: (asset: AssetRecord) => Promise<void>;
  onRefresh?: () => Promise<void>;
}> = ({
  environments,
  assets,
  activeProject,
  offlineMode = false,
  onApplyEnvironment,
  onAttachAssetToProject,
  onRefresh,
}) => {
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showBgFetch, setShowBgFetch] = useState(false);
  const [bgTab, setBgTab] = useState<'search' | 'url'>('search');
  const [bgQuery, setBgQuery] = useState('himalayan village forest river');
  const [searchingBg, setSearchingBg] = useState(false);
  const [bgCandidates, setBgCandidates] = useState<OnlineBackgroundCandidate[]>([]);
  const [storingBgId, setStoringBgId] = useState<string | null>(null);
  const [bgUrlName, setBgUrlName] = useState('');
  const [bgUrlInput, setBgUrlInput] = useState('');
  const [bgUrlLicense, setBgUrlLicense] = useState('CC0 1.0 Public Domain');

  const bgAndProps = assets.filter(
    (a) => !a.quarantined && (a.category === 'background' || a.category === 'prop' || a.category === 'effect')
  );

  const searchOnlineBgs = async (qOverride?: string) => {
    setSearchingBg(true);
    setErrorMsg(null);
    try {
      const q = (qOverride ?? bgQuery).trim();
      const res = await apiRequest<{ candidates: OnlineBackgroundCandidate[] }>(
        `/api/backgrounds/online-search?q=${encodeURIComponent(q)}`
      );
      setBgCandidates(res.candidates);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to search backgrounds');
    } finally {
      setSearchingBg(false);
    }
  };

  const storeOnlineBackground = async (cand: OnlineBackgroundCandidate) => {
    setStoringBgId(cand.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      await apiRequest('/api/backgrounds/fetch-online', {
        method: 'POST',
        body: JSON.stringify({ candidate: cand }),
      });
      await onRefresh?.();
      setNotice(`Fetched background "${cand.name}" (${cand.licenseName}) into Background & Asset Libraries.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to store background');
    } finally {
      setStoringBgId(null);
    }
  };

  const storeDirectBgUrl = async () => {
    setStoringBgId('direct-bg');
    setErrorMsg(null);
    setNotice(null);
    try {
      await apiRequest('/api/backgrounds/fetch-online', {
        method: 'POST',
        body: JSON.stringify({
          name: bgUrlName,
          imageUrl: bgUrlInput,
          licenseName: bgUrlLicense,
        }),
      });
      await onRefresh?.();
      setBgUrlName('');
      setBgUrlInput('');
      setNotice(`Fetched & verified remote background URL into Background Library.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch remote background URL');
    } finally {
      setStoringBgId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <Trees className="w-4 h-4 ws-accent-text" /> Background &amp; Prop Library
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Reusable Himalayan environments, classrooms, forests, and commercial-safe SVG props ready for {activeProject ? `"${activeProject.title}"` : 'your scenes'}.
          </p>
        </div>
        <button
          onClick={() => {
            const next = !showBgFetch;
            setShowBgFetch(next);
            if (next && bgCandidates.length === 0) void searchOnlineBgs();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold whitespace-nowrap"
        >
          <Globe className="w-3.5 h-3.5" />
          {showBgFetch ? 'Hide Online Backgrounds' : 'Fetch Online Background'}
        </button>
      </div>

      {showBgFetch && (
        <div className="rounded-xl border border-cyan-500/35 bg-white dark:bg-[#181B22] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-semibold">Fetch Online Scene Backgrounds</h3>
              <p className="text-slate-500 mt-0.5">
                {offlineMode
                  ? 'Offline Mode active: browsing curated open-license landscape packs.'
                  : 'Searches Wikimedia Commons & curated landscape packs with automatic SVG sanitization.'}
              </p>
            </div>
            <div className="flex gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#111317]">
              <button
                onClick={() => setBgTab('search')}
                className={`px-3 py-1 rounded-md font-medium whitespace-nowrap ${
                  bgTab === 'search' ? 'ws-accent-bg text-slate-950' : 'text-slate-500'
                }`}
              >
                Search Repositories
              </button>
              <button
                onClick={() => setBgTab('url')}
                className={`px-3 py-1 rounded-md font-medium whitespace-nowrap ${
                  bgTab === 'url' ? 'ws-accent-bg text-slate-950' : 'text-slate-500'
                }`}
              >
                Direct Image URL
              </button>
            </div>
          </div>

          {bgTab === 'search' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={bgQuery}
                  onChange={(e) => setBgQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void searchOnlineBgs();
                  }}
                  placeholder="Describe scene backdrop (e.g. village courtyard, pine forest, river bridge, starry hilltop)..."
                  className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
                <button
                  onClick={() => void searchOnlineBgs()}
                  disabled={searchingBg}
                  className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap"
                >
                  {searchingBg ? 'Searching...' : 'Search Backgrounds'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
                {['courtyard', 'forest', 'river', 'starry', 'meadow', 'classroom'].map((tag) => (
                  <button
                    key={tag}
                    onClick={() => {
                      setBgQuery(tag);
                      void searchOnlineBgs(tag);
                    }}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500/50"
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {bgCandidates.map((cand) => (
                  <div key={cand.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] p-3 space-y-2.5 flex flex-col justify-between">
                    <div className="h-24 rounded-lg border border-slate-800 bg-slate-900 overflow-hidden flex items-center justify-center">
                      <img src={cand.previewDataUrl} alt={cand.name} className="w-full h-full object-cover" />
                    </div>
                    <div>
                      <div className="font-semibold truncate">{cand.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {cand.sourceAdapter} · {cand.timeOfDay} · {cand.licenseName}
                      </div>
                    </div>
                    <button
                      disabled={storingBgId === cand.id}
                      onClick={() => void storeOnlineBackground(cand)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg ws-accent-bg text-slate-950 font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {storingBgId === cand.id ? 'Storing...' : 'Fetch & Store Background'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                value={bgUrlName}
                onChange={(e) => setBgUrlName(e.target.value)}
                placeholder="Background Title"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
              />
              <input
                value={bgUrlInput}
                onChange={(e) => setBgUrlInput(e.target.value)}
                placeholder="https://upload.wikimedia.org/.../backdrop.svg"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono"
              />
              <div className="flex gap-2">
                <select
                  value={bgUrlLicense}
                  onChange={(e) => setBgUrlLicense(e.target.value)}
                  className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="CC0 1.0 Public Domain">CC0 1.0</option>
                  <option value="CC-BY 4.0">CC-BY 4.0</option>
                  <option value="Unknown">Unknown</option>
                </select>
                <button
                  disabled={storingBgId === 'direct-bg' || offlineMode}
                  onClick={() => void storeDirectBgUrl()}
                  className="px-3 py-2 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  Fetch URL
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-400">
          {errorMsg}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-400">
          {notice}
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Layered Environment Presets</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {environments.map((env) => (
            <div key={env.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
              <div className="h-20 rounded-lg overflow-hidden border border-slate-800 flex flex-col">
                <div className="flex-1" style={{ backgroundColor: env.skyColor }} />
                <div className="h-7" style={{ backgroundColor: env.groundColor }} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{env.name}</div>
                  <div className="text-slate-500">{env.category} · {env.timeOfDay} · {env.weather} · {env.season}</div>
                </div>
                {activeProject && (
                  <button
                    onClick={async () => {
                      await onApplyEnvironment(env);
                      setNotice(`Applied "${env.name}" to Scene 1 of "${activeProject.title}".`);
                    }}
                    className="px-3 py-1.5 rounded-lg font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
                  >
                    Apply to Scene 1
                  </button>
                )}
              </div>
              <div className="text-slate-400">Layers: {env.layers.join(' · ')}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold flex items-center gap-1.5">
          <ImageIcon className="w-4 h-4 ws-accent-text" /> Verified Vector Backgrounds &amp; Props
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {bgAndProps.map((a) => {
            const attached = activeProject?.assetIds.includes(a.id);
            return (
              <div key={a.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2.5">
                <div className="h-28 rounded-lg bg-[#0D1016] border border-slate-800 flex items-center justify-center p-2">
                  <img src={a.previewDataUrl} alt={a.title} className="max-h-full max-w-full object-contain" />
                </div>
                <div className="font-semibold truncate">{a.title}</div>
                <div className="text-slate-500">{a.category} · {a.licenseName} · {a.sourceAdapter}</div>
                {activeProject && (
                  <button
                    disabled={attached}
                    onClick={async () => {
                      await onAttachAssetToProject(a);
                      setNotice(`Attached "${a.title}" to "${activeProject.title}" (tracked in Credits Report).`);
                    }}
                    className={`w-full py-1.5 rounded-lg font-semibold ${
                      attached ? 'border border-emerald-500/40 text-emerald-500' : 'ws-accent-bg text-slate-950'
                    }`}
                  >
                    {attached ? 'Attached to Project' : 'Attach to Active Project'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

/* 4. PRODUCTION TEMPLATES */
export const ProductionTemplatesView: React.FC<{
  templates: ProductionTemplate[];
  onUseTemplate: (tpl: ProductionTemplate) => Promise<void>;
}> = ({ templates, onUseTemplate }) => {
  const [creatingId, setCreatingId] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5">
        <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
          <Sparkles className="w-4 h-4 ws-accent-text" /> Cartoon &amp; Video Production Templates
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Launch a 25-stage story plan instantly using curated Nepali, bilingual, nature, and vertical 9:16 templates.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {templates.map((tpl) => (
          <div key={tpl.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-cyan-500">{tpl.category}</span>
                <span className="text-xs font-mono text-slate-500">
                  {tpl.language} · {tpl.aspectRatio} · {tpl.targetDurationSec}s
                </span>
              </div>
              <h3 className="text-base font-semibold">{tpl.name}</h3>
              <p className="text-xs text-slate-500">{tpl.description}</p>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                Moral: {tpl.moralLesson}
              </div>
            </div>

            <button
              disabled={creatingId === tpl.id}
              onClick={async () => {
                setCreatingId(tpl.id);
                try {
                  await onUseTemplate(tpl);
                } finally {
                  setCreatingId(null);
                }
              }}
              className="w-full py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
            >
              {creatingId === tpl.id ? 'Creating 25-Stage Project...' : 'Use Template -> Create Project'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* 5. PROJECT HISTORY AND VERSIONS */
export const ProjectHistoryVersionsView: React.FC<{
  revisions: ProjectRevision[];
  versionHistory: VersionHistoryEntry[];
  activeProjectId: string | null;
  onRestoreRevision: (projectId: string, revisionId: string) => Promise<void>;
}> = ({ revisions, versionHistory, activeProjectId, onRestoreRevision }) => {
  const [filterActiveOnly, setFilterActiveOnly] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visibleRevs = filterActiveOnly && activeProjectId
    ? revisions.filter((r) => r.projectId === activeProjectId)
    : revisions;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <FolderClock className="w-4 h-4 ws-accent-text" /> Project History &amp; Revision Snapshots
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatic immutable snapshots saved on every plan creation and script/timeline edit.
          </p>
        </div>
        {activeProjectId && (
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={filterActiveOnly}
              onChange={(e) => setFilterActiveOnly(e.target.checked)}
              className="accent-cyan-500"
            />
            <span>Active project only</span>
          </label>
        )}
      </div>

      {notice && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-400">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
            Project Revisions ({visibleRevs.length})
          </div>
          {visibleRevs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Create or edit a project in Video Production Studio to generate revision snapshots.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {visibleRevs.map((rev) => (
                <div key={rev.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold truncate">
                      {rev.projectTitle} <span className="font-mono text-cyan-500">Rev #{rev.revisionNumber}</span>
                    </div>
                    <div className="text-slate-500">{rev.summary}</div>
                    <div className="text-[11px] font-mono text-slate-500">{formatShortTime(rev.createdAt)}</div>
                  </div>
                  <button
                    disabled={restoringId === rev.id}
                    onClick={async () => {
                      setRestoringId(rev.id);
                      try {
                        await onRestoreRevision(rev.projectId, rev.id);
                        setNotice(`Restored "${rev.projectTitle}" to Revision #${rev.revisionNumber}.`);
                      } finally {
                        setRestoringId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] overflow-hidden h-fit">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold flex items-center gap-1.5">
            <History className="w-4 h-4 ws-accent-text" /> Component Version Ledger
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs max-h-96 overflow-y-auto">
            {versionHistory.map((v) => (
              <div key={v.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium truncate">{v.componentName} ({v.version})</div>
                  <div className="text-[11px] text-slate-500 truncate">{v.notes}</div>
                </div>
                <span className="text-[11px] font-mono text-emerald-500 shrink-0">{v.action}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* 6. STORAGE MANAGER */
export const StorageManagerView: React.FC<{
  storageSummary: StorageSummary;
  onCleanCache: () => Promise<{ removedFiles: number; reclaimedBytes: number }>;
}> = ({ storageSummary, onCleanCache }) => {
  const [cleaning, setCleaning] = useState(false);
  const [cleanMsg, setCleanMsg] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <HardDrive className="w-4 h-4 ws-accent-text" /> Storage Manager
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized, deduplicated storage hierarchy rooted at <code className="font-mono">{storageSummary.isolatedRoot}</code>. Protected paths ({storageSummary.protectedPaths.join(', ')}) are never modified.
          </p>
        </div>
        <button
          disabled={cleaning}
          onClick={async () => {
            setCleaning(true);
            try {
              const res = await onCleanCache();
              setCleanMsg(`Cleaned ${res.removedFiles} temporary/unreferenced cache file(s) (${res.reclaimedBytes} bytes reclaimed).`);
            } finally {
              setCleaning(false);
            }
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
        >
          <Trash2 className="w-3.5 h-3.5" /> {cleaning ? 'Cleaning Cache...' : 'Clean Safe Cache'}
        </button>
      </div>

      {cleanMsg && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-400">
          {cleanMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4">
          <div className="text-slate-500">Total Workstation Footprint</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{storageSummary.totalEstimatedMb} MB</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4">
          <div className="text-slate-500">Safe Reclaimable Output Cache</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-cyan-500">{storageSummary.cacheReclaimableMb} MB</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4">
          <div className="text-slate-500">Duplicate SHA256 Assets Blocked</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-500">{storageSummary.duplicateAssetsDetected}</div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Isolated Folder Allocation
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {storageSummary.folders.map((f) => (
            <div key={f.folder} className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5 min-w-0">
                <div className="font-semibold">{f.folder}</div>
                <div className="font-mono text-[11px] text-slate-500">{f.isolatedPath}</div>
                <div className="text-slate-500">{f.description}</div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="font-semibold">{f.estimatedMb} MB</div>
                <div className="text-slate-500">{f.itemCount} item(s)</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 7. SECURITY AND PERMISSIONS */
export const SecurityPermissionsView: React.FC<{
  settings: WorkstationSettings;
  providers: AIProvider[];
  auditLogs: AuditLogEntry[];
}> = ({ settings, providers, auditLogs }) => {
  const secLogs = auditLogs.filter((l) => l.level === 'SECURITY' || l.level === 'WARN');
  const configuredKeys = providers.filter((p) => p.hasApiKey).length;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5">
        <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500" /> Security &amp; Permissions Center
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Enforces existing-project write blocks, AES-256-GCM server-side secret isolation, SVG sanitization, and license quarantine.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {[
          {
            title: 'Protected System & Project Guard',
            detail: `Write-blocked paths: ${settings.protectedPaths.join(', ')} and OS system directories.`,
            status: 'Active',
          },
          {
            title: 'AES-256-GCM Server Secret Vault',
            detail: `${configuredKeys} provider key(s) encrypted on backend; masked in UI and excluded from exports/backups.`,
            status: 'Isolated',
          },
          {
            title: 'SVG & Asset Safety Sanitizer',
            detail: 'Rejects <script>, on* event attributes, <foreignObject>, and javascript: URIs prior to storage.',
            status: 'Enforced',
          },
          {
            title: 'SHA256 & Quarantine Policy',
            detail: `Checksums required: ${settings.verifyChecksums ? 'Enabled' : 'Optional'}. Unclear licenses quarantined automatically.`,
            status: 'Active',
          },
        ].map((card) => (
          <div key={card.title} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5"><Lock className="w-3.5 h-3.5 ws-accent-text" /> {card.title}</span>
              <span className="text-emerald-500 font-medium inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {card.status}
              </span>
            </div>
            <p className="text-slate-500">{card.detail}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Security &amp; Warning Audit Trail
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs max-h-80 overflow-y-auto">
          {(secLogs.length > 0 ? secLogs : auditLogs.slice(0, 12)).map((log) => (
            <div key={log.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="font-mono text-amber-400 mr-2">[{log.level}]</span>
                <span className="font-medium mr-2">{log.category}</span>
                <span className="text-slate-400">{log.message}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 shrink-0">{formatShortTime(log.timestamp)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* 8. NOTIFICATIONS CENTRE */
export const NotificationsCentreView: React.FC<{
  notifications: NotificationItem[];
  onMarkAllRead: () => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
}> = ({ notifications, onMarkAllRead, onNavigate }) => {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const visible = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <Bell className="w-4 h-4 ws-accent-text" /> Notifications
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Download verification, render completion, security checks, and workstation health alerts.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => setFilter(filter === 'all' ? 'unread' : 'all')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
          >
            {filter === 'all' ? 'Show Unread Only' : 'Show All'}
          </button>
          <button
            onClick={onMarkAllRead}
            className="px-3.5 py-1.5 font-semibold rounded-lg ws-accent-bg text-slate-950"
          >
            Mark All Read
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] divide-y divide-slate-200 dark:divide-slate-800 text-xs">
        {visible.length === 0 ? (
          <div className="p-10 text-center text-slate-500">No notifications in this view.</div>
        ) : (
          visible.map((n) => (
            <div key={n.id} className="p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="font-semibold flex items-center gap-2">
                  <span>{n.title}</span>
                  {!n.read && <span className="text-[10px] font-mono text-cyan-500">UNREAD</span>}
                </div>
                <div className="text-slate-500">{n.message}</div>
                <div className="text-[11px] font-mono text-slate-500">{formatShortTime(n.createdAt)}</div>
              </div>
              <button
                onClick={() => onNavigate(n.targetSection)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 whitespace-nowrap"
              >
                Open Module
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
