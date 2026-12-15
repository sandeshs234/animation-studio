import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  CheckSquare,
  Clapperboard,
  Film,
  GitCompare,
  Link2,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  OriginalAdaptationBrief,
  ReferenceComparisonResult,
  VideoReferenceRecord,
} from '../types/workstation';

interface ReferenceStudioViewProps {
  mode: 'youtube' | 'tiktok' | 'library';
  onProjectCreated: (projectId: string, openAutobuilder?: boolean) => Promise<void>;
}

export const VideoReferenceViews: React.FC<ReferenceStudioViewProps> = ({
  mode,
  onProjectCreated,
}) => {
  const [references, setReferences] = useState<VideoReferenceRecord[]>([]);
  const [selectedRef, setSelectedRef] = useState<VideoReferenceRecord | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [captionsInput, setCaptionsInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [ytSuggestions, setYtSuggestions] = useState<
    Array<{ title: string; creator: string; url: string; durationHint: string; focus: string }>
  >([]);
  const [ytNotice, setYtNotice] = useState<string>('');
  const [platformFilter, setPlatformFilter] = useState<'all' | 'youtube' | 'tiktok' | 'local_upload'>('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparison, setComparison] = useState<ReferenceComparisonResult | null>(null);
  const [adaptPrompt, setAdaptPrompt] = useState('Create a new cartoon video using this reference as inspiration.');
  const [adaptLang, setAdaptLang] = useState<'nepali' | 'english' | 'bilingual'>('bilingual');
  const [adaptAspect, setAdaptAspect] = useState<'9:16' | '16:9' | 'both'>(mode === 'tiktok' ? '9:16' : '16:9');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setAdaptAspect(mode === 'tiktok' ? '9:16' : '16:9');
  }, [mode]);

  const loadReferences = useCallback(async () => {
    try {
      const qs =
        mode === 'library'
          ? `?platform=${platformFilter}&q=${encodeURIComponent(searchQuery)}`
          : `?platform=${mode}`;
      const res = await apiRequest<{ references: VideoReferenceRecord[] }>(`/api/references${qs}`);
      setReferences(res.references);
      if (res.references.length > 0 && !selectedRef) {
        setSelectedRef(res.references[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load video references.');
    }
  }, [mode, platformFilter, searchQuery, selectedRef]);

  useEffect(() => {
    void loadReferences();
  }, [loadReferences]);

  const handleAnalyzeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || (mode !== 'youtube' && mode !== 'tiktok')) return;
    setBusy('analyze');
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ reference: VideoReferenceRecord; references: VideoReferenceRecord[] }>(
        '/api/references/analyze-url',
        {
          method: 'POST',
          body: JSON.stringify({
            platform: mode,
            url: urlInput.trim(),
            captionsOrTranscript: captionsInput,
            userNotes: notesInput,
          }),
        }
      );
      setReferences(res.references);
      setSelectedRef(res.reference);
      setUrlInput('');
      setCaptionsInput('');
      setNotesInput('');
      setStatusMsg(`Saved ${mode.toUpperCase()} reference "${res.reference.title}" (${res.reference.accessMode}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect URL.');
    } finally {
      setBusy(null);
    }
  };

  const handleYouTubeSearch = async () => {
    setBusy('yt-search');
    setError(null);
    try {
      const res = await apiRequest<{
        notice: string;
        results: Array<{ title: string; creator: string; url: string; durationHint: string; focus: string }>;
      }>(`/api/references/youtube/search?q=${encodeURIComponent(searchQuery || '2d cartoon animation')}`);
      setYtSuggestions(res.results);
      setYtNotice(res.notice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleAuthorizedFileUpload = async (file: File | null) => {
    if (!file) return;
    if (file.size > 24 * 1024 * 1024) {
      setError('Reference upload must be <= 24 MB.');
      return;
    }
    setBusy('upload');
    setError(null);
    try {
      const reader = new FileReader();
      const base64Data = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read local file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ reference: VideoReferenceRecord; references: VideoReferenceRecord[] }>(
        '/api/references/upload',
        {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            base64Data,
            title: file.name.replace(/\.[^.]+$/, ''),
            userNotes: notesInput,
            captionsOrTranscript: captionsInput,
          }),
        }
      );
      setReferences(res.references);
      setSelectedRef(res.reference);
      setStatusMsg(`Analyzed authorized file "${res.reference.title}" (${res.reference.frameSamplesCount} frame sample markers).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload analysis failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateBrief = async (ref: VideoReferenceRecord) => {
    setBusy('brief');
    setError(null);
    try {
      const res = await apiRequest<{ reference: VideoReferenceRecord; brief: OriginalAdaptationBrief; brainProvider: string }>(
        `/api/references/${ref.id}/adaptation-brief`,
        {
          method: 'POST',
          body: JSON.stringify({ prompt: adaptPrompt, language: adaptLang, aspectRatio: adaptAspect }),
        }
      );
      setSelectedRef(res.reference);
      setReferences((prev) => prev.map((r) => (r.id === res.reference.id ? res.reference : r)));
      setStatusMsg(`Generated original adaptation brief via ${res.brainProvider}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate adaptation brief.');
    } finally {
      setBusy(null);
    }
  };

  const handleCreateProduction = async (ref: VideoReferenceRecord, launchAutobuilder: boolean) => {
    setBusy(launchAutobuilder ? 'autobuilder' : 'project');
    setError(null);
    try {
      const res = await apiRequest<{ project?: { id: string } | null; run?: { id: string } }>(
        `/api/references/${ref.id}/create-project`,
        {
          method: 'POST',
          body: JSON.stringify({
            prompt: adaptPrompt,
            language: adaptLang,
            aspectRatio: adaptAspect,
            launchAutobuilder,
          }),
        }
      );
      if (res.project?.id) {
        await onProjectCreated(res.project.id, launchAutobuilder);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to launch original cartoon production.');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleFavorite = async (ref: VideoReferenceRecord) => {
    const res = await apiRequest<{ reference: VideoReferenceRecord; references: VideoReferenceRecord[] }>(
      `/api/references/${ref.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ favorite: !ref.favorite }),
      }
    );
    setSelectedRef(res.reference);
    setReferences(res.references);
  };

  const handleDelete = async (id: string) => {
    const res = await apiRequest<{ references: VideoReferenceRecord[] }>(`/api/references/${id}`, {
      method: 'DELETE',
    });
    setReferences(res.references);
    if (selectedRef?.id === id) setSelectedRef(res.references[0] || null);
  };

  const handleCompare = async () => {
    if (compareIds.length < 2) return;
    const res = await apiRequest<{ comparison: ReferenceComparisonResult }>('/api/references/compare', {
      method: 'POST',
      body: JSON.stringify({ referenceIds: compareIds }),
    });
    setComparison(res.comparison);
  };

  return (
    <div className="space-y-5">
      {/* Studio Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wide text-slate-500">
            {mode === 'youtube' ? (
              <Video className="w-4 h-4 text-rose-500" />
            ) : mode === 'tiktok' ? (
              <Film className="w-4 h-4 text-cyan-500" />
            ) : (
              <Bookmark className="w-4 h-4 ws-accent-text" />
            )}
            <span>
              {mode === 'youtube'
                ? 'YouTube Reference Studio'
                : mode === 'tiktok'
                  ? 'TikTok Reference Studio'
                  : 'Unified Video Reference Library'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Retrieves permitted oEmbed metadata, captions, or authorized local uploads—never bypasses DRM or copies third-party characters/audio. AI Brain turns creative techniques into original cartoons.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D] cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          <span>{busy === 'upload' ? 'Analyzing Upload...' : 'Upload Authorized Clip / Frame'}</span>
          <input
            type="file"
            accept=".mp4,.mov,.webm,.mkv,.png,.jpg,.jpeg"
            className="hidden"
            onChange={(e) => void handleAuthorizedFileUpload(e.target.files?.[0] || null)}
          />
        </label>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-500">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* YouTube / TikTok URL Analyzer */}
      {(mode === 'youtube' || mode === 'tiktok') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={(e) => void handleAnalyzeUrl(e)}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Link2 className="w-4 h-4 ws-accent-text" />
              Analyze {mode === 'youtube' ? 'YouTube Video / Shorts / Playlist URL' : 'TikTok Video URL'}
            </h3>
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={
                mode === 'youtube'
                  ? 'https://www.youtube.com/watch?v=... or https://youtu.be/...'
                  : 'https://www.tiktok.com/@creator/video/...'
              }
              className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <textarea
              rows={2}
              value={captionsInput}
              onChange={(e) => setCaptionsInput(e.target.value)}
              placeholder="Optional captions, transcript excerpt, or hashtags (#animation #storytelling)..."
              className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <input
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Creative notes (camera angles, lighting, sound rhythm to study)..."
              className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <button
              type="submit"
              disabled={busy === 'analyze' || !urlInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold ws-accent-bg text-slate-950 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              {busy === 'analyze' ? 'Extracting Metadata & Structure...' : 'Analyze & Save to Library'}
            </button>
          </form>

          {mode === 'youtube' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Search className="w-4 h-4 ws-accent-text" /> Reference Study Search
              </h3>
              <div className="flex gap-2">
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search visual pacing, 2d animation timing, camera framing..."
                  className="flex-1 px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
                <button
                  onClick={() => void handleYouTubeSearch()}
                  disabled={busy === 'yt-search'}
                  className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                >
                  Search
                </button>
              </div>
              {ytNotice && <p className="text-[11px] text-slate-500">{ytNotice}</p>}
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {ytSuggestions.map((s, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="font-medium">{s.title}</div>
                    <div className="text-[11px] text-slate-500">{s.focus}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-2 text-xs">
              <h3 className="text-sm font-semibold">TikTok Short-Form Creative Breakdown Focus</h3>
              <ul className="space-y-1.5 text-slate-600 dark:text-slate-400 list-disc pl-4">
                <li><strong>0–3s Visual Hook:</strong> Bold foreground subject + instant motion contrast.</li>
                <li><strong>9:16 Safe Zones:</strong> Top 15% clear for hooks, bottom 20% clear for bilingual captions.</li>
                <li><strong>Caption &amp; Hashtag Parsing:</strong> Identifies retention triggers without scraping protected streams.</li>
                <li><strong>Original Conversion:</strong> Generates fresh 9:16 Nepali/English cartoon storyboards.</li>
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Library Filter & Comparison Bar */}
      {mode === 'library' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter references by title, creator, tag..."
              className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as typeof platformFilter)}
              className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            >
              <option value="all">All Sources</option>
              <option value="youtube">YouTube</option>
              <option value="tiktok">TikTok</option>
              <option value="local_upload">Authorized Uploads</option>
            </select>
          </div>
          <button
            onClick={() => void handleCompare()}
            disabled={compareIds.length < 2}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-cyan-500/40 text-cyan-500 disabled:opacity-40"
          >
            <GitCompare className="w-3.5 h-3.5" /> Compare Selected ({compareIds.length})
          </button>
        </div>
      )}

      {comparison && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Side-by-Side Reference Comparison ({comparison.references.length})</span>
            <button onClick={() => setComparison(null)} className="text-slate-500 hover:text-slate-300">Close</button>
          </div>
          <p className="text-slate-600 dark:text-slate-300">{comparison.recommendedSynthesis}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {comparison.pacingComparison.map((p) => (
              <div key={p.id} className="p-2.5 rounded-lg bg-white dark:bg-[#181B22] border border-slate-200 dark:border-slate-800">
                <div className="font-medium">{p.title} ({p.platform})</div>
                <div className="text-slate-500 mt-1">Pacing: {p.pacing}</div>
                <div className="text-slate-500">Camera: {p.camera}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Split View: Saved References List + Detailed Analysis & Original Adaptation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2 max-h-[620px] overflow-y-auto">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide pb-1">
            Saved References ({references.length})
          </div>
          {references.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No saved references yet. Add a YouTube/TikTok URL or upload an authorized reference clip.
            </div>
          ) : (
            references.map((r) => {
              const isSelected = selectedRef?.id === r.id;
              const isChecked = compareIds.includes(r.id);
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedRef(r)}
                  className={`p-3 rounded-lg border cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'border-cyan-500 bg-cyan-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#1F242D]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold line-clamp-1">{r.title}</div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompareIds((prev) =>
                            prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id].slice(-3)
                          );
                        }}
                        title="Select for side-by-side comparison"
                        className={`p-1 rounded ${isChecked ? 'text-cyan-500' : 'text-slate-400'}`}
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleFavorite(r);
                        }}
                        className={`p-1 rounded ${r.favorite ? 'text-amber-500' : 'text-slate-400'}`}
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(r.id);
                        }}
                        className="p-1 rounded text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {r.platform} · {r.creator} · {r.accessMode}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
          {selectedRef ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">{selectedRef.title}</h3>
                  <div className="text-xs text-slate-500 font-mono">
                    {selectedRef.platform.toUpperCase()} · {selectedRef.creator} · Scenes: {selectedRef.analysis.sceneChangesDetected}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-500">
                  <ShieldCheck className="w-3.5 h-3.5" /> {selectedRef.accessMode}
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                {selectedRef.accessNotice}
              </div>

              {/* Creative Analysis Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-cyan-500">Visual Style &amp; Lighting</div>
                  <div className="mt-1 text-slate-600 dark:text-slate-300">{selectedRef.analysis.visualStyle}</div>
                  <div className="mt-1 text-[11px] text-slate-500">{selectedRef.analysis.lighting}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-cyan-500">Camera Angles &amp; Transitions</div>
                  <div className="mt-1 text-slate-600 dark:text-slate-300">{selectedRef.analysis.cameraAngles}</div>
                  <div className="mt-1 text-[11px] text-slate-500">{selectedRef.analysis.cameraTransitions}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-cyan-500">Character Movement &amp; Expressions</div>
                  <div className="mt-1 text-slate-600 dark:text-slate-300">{selectedRef.analysis.characterMovement}</div>
                  <div className="mt-1 text-[11px] text-slate-500">{selectedRef.analysis.facialExpressionNotes}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-cyan-500">Dialogue Pacing &amp; Sound Design</div>
                  <div className="mt-1 text-slate-600 dark:text-slate-300">{selectedRef.analysis.dialoguePacing}</div>
                  <div className="mt-1 text-[11px] text-slate-500">{selectedRef.analysis.soundDesign}</div>
                </div>
              </div>

              {/* Reference-to-Generation Workflow */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 ws-accent-text" /> Reference-to-Original Cartoon Production
                </div>
                <input
                  value={adaptPrompt}
                  onChange={(e) => setAdaptPrompt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={adaptLang}
                    onChange={(e) => setAdaptLang(e.target.value as typeof adaptLang)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  >
                    <option value="bilingual">Bilingual (Nepali + English)</option>
                    <option value="nepali">Nepali Only</option>
                    <option value="english">English Only</option>
                  </select>
                  <select
                    value={adaptAspect}
                    onChange={(e) => setAdaptAspect(e.target.value as typeof adaptAspect)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                  >
                    <option value="16:9">16:9 YouTube Widescreen</option>
                    <option value="9:16">9:16 TikTok / Shorts Vertical</option>
                    <option value="both">Dual 16:9 + 9:16</option>
                  </select>

                  <button
                    onClick={() => void handleGenerateBrief(selectedRef)}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {busy === 'brief' ? 'Synthesizing Brief...' : 'Generate Original Brief'}
                  </button>

                  <button
                    onClick={() => void handleCreateProduction(selectedRef, false)}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold ws-accent-bg text-slate-950"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    {busy === 'project' ? 'Creating Project...' : 'Open in Video Studio'}
                  </button>

                  <button
                    onClick={() => void handleCreateProduction(selectedRef, true)}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-emerald-500 text-slate-950"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busy === 'autobuilder' ? 'Rendering MP4...' : 'Full Auto MP4 Production'}
                  </button>
                </div>

                {selectedRef.adaptationBrief && (
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-emerald-500/30 space-y-2 text-xs">
                    <div className="font-semibold text-emerald-500">
                      Original Brief Ready: {selectedRef.adaptationBrief.projectTitle}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{selectedRef.adaptationBrief.storyPremise}</p>
                    <div className="text-[11px] text-slate-500">
                      {selectedRef.adaptationBrief.copyrightSafetyNote}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              Select a saved reference on the left or analyze a new YouTube/TikTok URL to inspect creative structure.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
