import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Film,
  Globe,
  LayoutGrid,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Subtitles,
  Trash2,
  Trees,
  Video,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  AssetRecord,
  BrandWatermarkConfig,
  CharacterRig,
  DEFAULT_BRAND_WATERMARK,
  EnvironmentPreset,
  ProjectCreditEntry,
  ProjectPublishPack,
  ResearchDossier,
  RhubarbMouthCue,
  SoundEffectItem,
  StoryAssetPackResult,
  StudioProject,
  StudioScene,
  VIDEO_EXPORT_PRESETS,
  VideoExportPresetId,
  VoiceProfile,
} from '../types/workstation';
import { PuppetPreview } from './PuppetPreview';
import { AnimatorStageCanvas } from './AnimatorStageCanvas';
import { WatermarkSettingsPanel } from './WatermarkSettingsPanel';
import { LiveTranslationPanel } from './LiveTranslationPanel';

export type StudioTabId =
  | 'stage'
  | 'story'
  | 'storyboard'
  | 'environments'
  | 'research'
  | 'editor'
  | 'post'
  | 'qc';

interface VideoStudioViewProps {
  characters: CharacterRig[];
  voices: VoiceProfile[];
  projects: StudioProject[];
  assets?: AssetRecord[];
  environments?: EnvironmentPreset[];
  soundLibrary?: SoundEffectItem[];
  activeProjectId?: string | null;
  defaultWatermark?: BrandWatermarkConfig;
  onSelectProject?: (id: string) => void;
  forcedTab?: StudioTabId;
  onCreatePlan: (payload: {
    title: string;
    creationMode: 'title' | 'character' | 'story';
    genre?: string;
    moralLesson?: string;
    targetAudience?: string;
    seriesName?: string;
    episodeNumber?: number;
    language: 'nepali' | 'english' | 'bilingual';
    aspectRatio: '9:16' | '16:9' | 'both';
    exportFormatPreset?: VideoExportPresetId;
    targetDurationSec: number;
    animationStyle: string;
    storyInput: string;
    characterPrompt: string;
    characterIds: string[];
    assetIds?: string[];
  }) => Promise<StudioProject>;
  onRenderMp4: (
    projectId: string,
    watermark?: BrandWatermarkConfig,
    exportFormatPreset?: VideoExportPresetId
  ) => Promise<StudioProject>;
  onRefresh?: () => Promise<void>;
}

const SHOT_TYPES: StudioScene['shotType'][] = [
  'establishing',
  'wide',
  'medium',
  'close_up',
  'extreme_close_up',
  'two_shot',
  'over_shoulder',
  'reaction',
];

export const VideoStudioView: React.FC<VideoStudioViewProps> = ({
  characters,
  voices,
  projects,
  assets = [],
  environments = [],
  soundLibrary = [],
  activeProjectId = null,
  defaultWatermark,
  onSelectProject,
  forcedTab,
  onCreatePlan,
  onRenderMp4,
  onRefresh,
}) => {
  const [activeProject, setActiveProject] = useState<StudioProject | null>(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null
  );
  const [viewMode, setViewMode] = useState<'create' | 'workspace'>(projects.length > 0 ? 'workspace' : 'create');
  const [studioTab, setStudioTab] = useState<StudioTabId>(forcedTab || 'stage');

  // Creation form state
  const [creationMode, setCreationMode] = useState<'title' | 'character' | 'story'>('title');
  const [title, setTitle] = useState('Muna and the Singing Mountain Stream');
  const [genre, setGenre] = useState('Children Moral Adventure');
  const [moralLesson, setMoralLesson] = useState('Kindness, curiosity, and teamwork brighten every village.');
  const [seriesName, setSeriesName] = useState('Himalayan Village Tales');
  const [episodeNumber, setEpisodeNumber] = useState(1);
  const [characterPrompt, setCharacterPrompt] = useState('Muna in a crimson kurta and Bhalu Dai the gentle bear');
  const [storyInput, setStoryInput] = useState('');
  const [language, setLanguage] = useState<'nepali' | 'english' | 'bilingual'>('bilingual');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | 'both'>('16:9');
  const [createExportPreset, setCreateExportPreset] = useState<VideoExportPresetId>('standard_hd');
  const [exportFormatPreset, setExportFormatPreset] = useState<VideoExportPresetId>(() => {
    const initial = projects.find((p) => p.id === activeProjectId) || projects[0];
    if (initial?.exportFormatPreset) return initial.exportFormatPreset;
    if (initial?.aspectRatio === '9:16') return 'social_reels_9x16';
    if (initial?.aspectRatio === 'both') return 'dual_master';
    return 'standard_hd';
  });
  const [targetDurationSec, setTargetDurationSec] = useState(20);
  const [animationStyle, setAnimationStyle] = useState('2D Reusable Puppet Rig');
  const [stageMode, setStageMode] = useState<'preview' | 'keyframe_editor'>('preview');
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>(() => characters.slice(0, 2).map((c) => c.id));
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>(() =>
    assets.filter((a) => a.status === 'downloaded' && !a.quarantined).slice(0, 3).map((a) => a.id)
  );
  const [planning, setPlanning] = useState(false);

  // Production Workspace state
  const [leftTab, setLeftTab] = useState<'scenes' | 'characters' | 'stages'>('scenes');
  const [selectedSceneIdx, setSelectedSceneIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visemeIdx, setVisemeIdx] = useState(0);
  const [rendering, setRendering] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [checkingContinuity, setCheckingContinuity] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [creditsReport, setCreditsReport] = useState<ProjectCreditEntry[]>([]);
  const [creditsText, setCreditsText] = useState('');
  const [swapFromId, setSwapFromId] = useState('');
  const [swapToId, setSwapToId] = useState('');
  const [fetchingPack, setFetchingPack] = useState(false);
  const [autoCasting, setAutoCasting] = useState(false);
  const [researchQuery, setResearchQuery] = useState('');
  const [researching, setResearching] = useState(false);
  const [researchDossier, setResearchDossier] = useState<ResearchDossier | null>(null);
  const [syncingLipsync, setSyncingLipsync] = useState(false);
  const [mouthCuesCount, setMouthCuesCount] = useState<number | null>(null);
  const [lipsyncEngine, setLipsyncEngine] = useState<string | null>(null);
  const [publishPack, setPublishPack] = useState<ProjectPublishPack | null>(null);
  const [loadingPack, setLoadingPack] = useState(false);
  const [copiedPack, setCopiedPack] = useState(false);
  const [polishingKey, setPolishingKey] = useState<string | null>(null);

  useEffect(() => {
    if (forcedTab) {
      setStudioTab(forcedTab);
      if (projects.length > 0) setViewMode('workspace');
    }
  }, [forcedTab, projects.length]);

  useEffect(() => {
    if (!activeProject) return;
    if (studioTab === 'post') {
      void handleLoadCredits();
      void handleLoadPublishPack();
    } else if (studioTab === 'qc') {
      void handleLoadCredits();
    }
  }, [studioTab, activeProject?.id]);

  useEffect(() => {
    if (activeProjectId) {
      const target = projects.find((p) => p.id === activeProjectId);
      if (target) {
        setActiveProject(target);
        setExportFormatPreset(
          target.exportFormatPreset ||
            (target.aspectRatio === '9:16'
              ? 'social_reels_9x16'
              : target.aspectRatio === 'both'
                ? 'dual_master'
                : 'standard_hd')
        );
        return;
      }
    }
    if (activeProject) {
      const latest = projects.find((p) => p.id === activeProject.id);
      if (latest) {
        setActiveProject(latest);
        setExportFormatPreset(
          latest.exportFormatPreset ||
            (latest.aspectRatio === '9:16'
              ? 'social_reels_9x16'
              : latest.aspectRatio === 'both'
                ? 'dual_master'
                : 'standard_hd')
        );
      }
    } else if (projects[0]) {
      setActiveProject(projects[0]);
      setExportFormatPreset(
        projects[0].exportFormatPreset ||
          (projects[0].aspectRatio === '9:16'
            ? 'social_reels_9x16'
            : projects[0].aspectRatio === 'both'
              ? 'dual_master'
              : 'standard_hd')
      );
    }
  }, [projects, activeProject, activeProjectId]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setVisemeIdx((v) => v + 1);
    }, 220);
    return () => clearInterval(timer);
  }, [playing]);

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanning(true);
    setRenderError(null);
    try {
      const proj = await onCreatePlan({
        title,
        creationMode,
        genre,
        moralLesson,
        seriesName,
        episodeNumber,
        language,
        aspectRatio,
        exportFormatPreset: createExportPreset,
        targetDurationSec,
        animationStyle,
        storyInput,
        characterPrompt,
        characterIds: selectedCharIds,
        assetIds: selectedAssetIds,
      });
      setActiveProject(proj);
      onSelectProject?.(proj.id);
      setSelectedSceneIdx(0);
      setViewMode('workspace');
      setStudioTab(forcedTab || 'stage');
    } finally {
      setPlanning(false);
    }
  };

  const saveProjectPatch = async (patch: Partial<StudioProject>, notice?: string) => {
    if (!activeProject) return;
    setSavingProject(true);
    setRenderError(null);
    try {
      const res = await apiRequest<{ project: StudioProject }>(`/api/studio/projects/${activeProject.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setActiveProject(res.project);
      if (notice) setStatusNotice(notice);
      await onRefresh?.();
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Failed to save project');
    } finally {
      setSavingProject(false);
    }
  };

  const updateCurrentScene = (patch: Partial<StudioScene>) => {
    if (!activeProject) return;
    const nextScenes = activeProject.scenes.map((s, idx) =>
      idx === selectedSceneIdx ? { ...s, ...patch } : s
    );
    setActiveProject({ ...activeProject, scenes: nextScenes });
  };

  const handleAddScene = () => {
    if (!activeProject) return;
    const idx = activeProject.scenes.length;
    const prev = activeProject.scenes[idx - 1];
    const newScene: StudioScene = {
      id: `scene-${Date.now()}-${idx + 1}`,
      index: idx + 1,
      title: `Scene ${idx + 1}: New Story Beat`,
      durationSec: 6,
      background: prev?.background || environments[0]?.name || 'Himalayan Village Courtyard',
      location: prev?.location || 'Village Courtyard',
      timeOfDay: prev?.timeOfDay || 'morning',
      lighting: prev?.lighting || 'Warm morning daylight',
      props: prev?.props || ['Prayer flags', 'Wooden bench'],
      shotType: 'medium',
      transition: 'crossfade',
      camera: 'medium',
      characterIds: prev?.characterIds?.length ? [...prev.characterIds] : activeProject.characterIds.slice(0, 2),
      action: 'talk',
      expression: 'happy',
      dialogue:
        activeProject.language === 'english'
          ? 'Look friends, every small act of kindness builds our village!'
          : 'हेर साथीहरू, सानो सहयोगले नै हाम्रो गाउँ सुन्दर बन्छ!',
      narration: activeProject.moralLesson,
      language: activeProject.language === 'english' ? 'english' : 'nepali',
      sfx: soundLibrary[0]?.name || 'Gentle breeze',
      ambience: 'Himalayan valley birdsong',
      phonemes: [
        { timeSec: 0, viseme: 'M' },
        { timeSec: 1.5, viseme: 'A' },
        { timeSec: 3.0, viseme: 'O' },
        { timeSec: 4.5, viseme: 'E' },
        { timeSec: 5.5, viseme: 'REST' },
      ],
    };
    const nextScenes = [...activeProject.scenes, newScene];
    setActiveProject({ ...activeProject, scenes: nextScenes });
    setSelectedSceneIdx(nextScenes.length - 1);
    setStatusNotice(`Added Scene ${newScene.index}. Click Save Edits to persist.`);
  };

  const handleDuplicateScene = (idx: number) => {
    if (!activeProject) return;
    const target = activeProject.scenes[idx];
    if (!target) return;
    const clone: StudioScene = {
      ...target,
      id: `scene-${Date.now()}-copy`,
      title: `${target.title} (Copy)`,
      characterIds: [...target.characterIds],
      props: [...target.props],
      phonemes: target.phonemes.map((p) => ({ ...p })),
    };
    const copy = [...activeProject.scenes];
    copy.splice(idx + 1, 0, clone);
    const reindexed = copy.map((s, i) => ({ ...s, index: i + 1 }));
    setActiveProject({ ...activeProject, scenes: reindexed });
    setSelectedSceneIdx(idx + 1);
    setStatusNotice(`Duplicated Scene ${target.index}. Click Save Edits to persist.`);
  };

  const handleDeleteScene = (idx: number) => {
    if (!activeProject || activeProject.scenes.length <= 1) return;
    const filtered = activeProject.scenes
      .filter((_, i) => i !== idx)
      .map((s, i) => ({ ...s, index: i + 1 }));
    setActiveProject({ ...activeProject, scenes: filtered });
    setSelectedSceneIdx(Math.max(0, Math.min(selectedSceneIdx, filtered.length - 1)));
    setStatusNotice('Removed scene. Click Save Edits to persist.');
  };

  const handlePolishScene = async (
    sceneId: string,
    mode: 'nepali' | 'english' | 'bilingual' | 'kid_friendly'
  ) => {
    if (!activeProject) return;
    const key = `${sceneId}:${mode}`;
    setPolishingKey(key);
    setRenderError(null);
    try {
      const res = await apiRequest<{ project: StudioProject; providerName: string; liveLlmUsed: boolean }>(
        `/api/studio/projects/${activeProject.id}/scenes/${sceneId}/polish`,
        {
          method: 'POST',
          body: JSON.stringify({ mode }),
        }
      );
      setActiveProject(res.project);
      setStatusNotice(
        `AI Polished scene (${mode}) via ${res.providerName}${res.liveLlmUsed ? ' [Live LLM]' : ' [Offline Brain]'}.`
      );
      await onRefresh?.();
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Scene polish failed');
    } finally {
      setPolishingKey(null);
    }
  };

  const handleRunContinuity = async () => {
    if (!activeProject) return;
    setCheckingContinuity(true);
    try {
      const res = await apiRequest<{ project: StudioProject; continuity: { verified: boolean; issues: string[] } }>(
        `/api/studio/projects/${activeProject.id}/continuity`,
        { method: 'POST' }
      );
      setActiveProject(res.project);
      setStatusNotice(
        res.continuity.verified
          ? 'Continuity verification passed with zero issues.'
          : `Found ${res.continuity.issues.length} continuity item(s) to review.`
      );
      await onRefresh?.();
    } finally {
      setCheckingContinuity(false);
    }
  };

  const handleLoadCredits = async () => {
    if (!activeProject) return;
    const res = await apiRequest<{ credits: ProjectCreditEntry[]; textReport: string }>(
      `/api/studio/projects/${activeProject.id}/credits`
    );
    setCreditsReport(res.credits);
    setCreditsText(res.textReport);
  };

  const handleLoadPublishPack = async () => {
    if (!activeProject) return;
    setLoadingPack(true);
    try {
      const res = await apiRequest<{ pack: ProjectPublishPack }>(
        `/api/studio/projects/${activeProject.id}/publish-pack`
      );
      setPublishPack(res.pack);
    } finally {
      setLoadingPack(false);
    }
  };

  const handleTranscribeSync = async () => {
    if (!activeProject) return;
    setSyncingLipsync(true);
    setRenderError(null);
    try {
      const res = await apiRequest<{
        project: StudioProject;
        mouthCues: RhubarbMouthCue[];
        engineUsed: string;
      }>(`/api/studio/projects/${activeProject.id}/transcribe-sync`, { method: 'POST' });
      setActiveProject(res.project);
      setMouthCuesCount(res.mouthCues.length);
      setLipsyncEngine(res.engineUsed);
      setStatusNotice(
        `Auto-aligned ${res.project.subtitles.length} bilingual subtitle cue(s) and ${res.mouthCues.length} Rhubarb lip-sync shape(s).`
      );
      await onRefresh?.();
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Subtitle auto-alignment failed');
    } finally {
      setSyncingLipsync(false);
    }
  };

  const handleFetchStoryPack = async (scope: 'characters' | 'backgrounds' | 'all') => {
    if (!activeProject) return;
    setFetchingPack(true);
    setRenderError(null);
    try {
      const res = await apiRequest<StoryAssetPackResult>(
        `/api/studio/projects/${activeProject.id}/fetch-story-pack`,
        {
          method: 'POST',
          body: JSON.stringify({ scope, includeVoiceover: scope === 'all' }),
        }
      );
      setActiveProject(res.project);
      setStatusNotice(
        `Story Auto-Fetch (${scope}): added ${res.addedCharacters.length} new char(s) & ${res.addedBackgroundAssets.length} new background(s), linked ${res.reusedCharactersCount + res.addedCharacters.length} cast & ${res.reusedBackgroundsCount + res.addedBackgroundAssets.length} backdrops.`
      );
      await onRefresh?.();
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Failed to fetch story cast/backgrounds');
    } finally {
      setFetchingPack(false);
    }
  };

  const handleAutoCastVoices = async () => {
    if (!activeProject) return;
    setAutoCasting(true);
    setRenderError(null);
    try {
      const res = await apiRequest<{ updatedCharacters: CharacterRig[]; durationSec: number }>(
        `/api/studio/projects/${activeProject.id}/auto-cast`,
        { method: 'POST' }
      );
      setStatusNotice(
        `Auto-Cast assigned natural ${activeProject.language} voices to ${res.updatedCharacters.length} character(s) & built ${res.durationSec}s narration WAV.`
      );
      await onRefresh?.();
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Auto-cast failed');
    } finally {
      setAutoCasting(false);
    }
  };

  const handleRunStoryResearch = async (overrideQuery?: string) => {
    setResearching(true);
    setRenderError(null);
    try {
      const res = await apiRequest<ResearchDossier>('/api/research/query', {
        method: 'POST',
        body: JSON.stringify({
          query: overrideQuery ?? researchQuery,
          projectId: activeProject?.id,
        }),
      });
      setResearchDossier(res);
      if (!researchQuery) setResearchQuery(res.query);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Story research failed');
    } finally {
      setResearching(false);
    }
  };

  const handleSwapCharacter = async () => {
    if (!activeProject || !swapFromId || !swapToId || swapFromId === swapToId) return;
    const nextCharIds = Array.from(
      new Set(activeProject.characterIds.map((id) => (id === swapFromId ? swapToId : id)))
    );
    const nextScenes = activeProject.scenes.map((s) => ({
      ...s,
      characterIds: Array.from(new Set(s.characterIds.map((id) => (id === swapFromId ? swapToId : id)))),
    }));
    await saveProjectPatch(
      { characterIds: nextCharIds, scenes: nextScenes },
      'Swapped character across all scenes cleanly without rebuilding.'
    );
  };

  const handleRender = async (
    overrideWatermark?: BrandWatermarkConfig,
    overridePreset?: VideoExportPresetId
  ) => {
    if (!activeProject) return;
    setRendering(true);
    setRenderError(null);
    try {
      const wm = overrideWatermark ?? activeProject.watermark ?? defaultWatermark;
      const chosenPreset = overridePreset ?? exportFormatPreset;
      const presetSpec = VIDEO_EXPORT_PRESETS.find((p) => p.id === chosenPreset);
      const updated = await onRenderMp4(activeProject.id, wm, chosenPreset);
      setActiveProject(updated);
      setStatusNotice(
        wm?.enabled
          ? `Rendered ${presetSpec?.label || 'MP4'} via FFmpeg with brand watermark (${Math.round((wm.opacity ?? 0.72) * 100)}% opacity).`
          : `Rendered ${presetSpec?.label || 'real MP4'} via FFmpeg.`
      );
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'FFmpeg render failed');
    } finally {
      setRendering(false);
    }
  };

  if (viewMode === 'create' || !activeProject) {
    const safeAssets = assets.filter((a) => !a.quarantined && a.status === 'downloaded');
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-xl font-bold tracking-tight">Create a Cartoon Story</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Automated 25-stage Nepali &amp; English children&apos;s cartoon pipeline powered by reusable 2D puppet rigs.
              </p>
            </div>
            {projects.length > 0 && (
              <button
                onClick={() => { setActiveProject(projects[0]); setViewMode('workspace'); }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Open Recent Project ({projects[0].title})
              </button>
            )}
          </div>

          <form onSubmit={handlePlanSubmit} className="mt-5 space-y-5">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-2">Creation Mode</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'title', label: 'A. Story Title' },
                    { id: 'character', label: 'B. Character Prompt' },
                    { id: 'story', label: 'C. Complete Story' },
                  ] as const
                ).map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => setCreationMode(m.id)}
                    className={`px-3 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors ${
                      creationMode === m.id
                        ? 'ws-accent-border ws-accent-soft font-semibold'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#111317]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block mb-1 text-slate-500">Story Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
              </div>

              <div>
                <label className="block mb-1 text-slate-500">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as typeof language)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="nepali">Nepali (नेपाली)</option>
                  <option value="english">English</option>
                  <option value="bilingual">Bilingual (Nepali + English)</option>
                </select>
              </div>

              <div>
                <label className="block mb-1 text-slate-500">Series &amp; Genre</label>
                <div className="grid grid-cols-3 gap-2">
                  <input value={seriesName} onChange={(e) => setSeriesName(e.target.value)} placeholder="Series" className="col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]" />
                  <input type="number" min={1} value={episodeNumber} onChange={(e) => setEpisodeNumber(Number(e.target.value))} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono" />
                </div>
              </div>

              <div>
                <label className="block mb-1 text-slate-500">Moral Lesson &amp; Genre</label>
                <input value={moralLesson} onChange={(e) => setMoralLesson(e.target.value)} placeholder="Moral takeaway..." className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]" />
              </div>

              <div>
                <label className="block mb-1 text-slate-500">Export Format Preset</label>
                <select
                  value={createExportPreset}
                  onChange={(e) => {
                    const nextId = e.target.value as VideoExportPresetId;
                    setCreateExportPreset(nextId);
                    const spec = VIDEO_EXPORT_PRESETS.find((p) => p.id === nextId);
                    if (spec && spec.id !== 'preview_fast') {
                      setAspectRatio(spec.aspectRatio);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  {VIDEO_EXPORT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  {VIDEO_EXPORT_PRESETS.find((p) => p.id === createExportPreset)?.description}
                </p>
              </div>

              <div>
                <label className="block mb-1 text-slate-500">Target Duration (seconds)</label>
                <input
                  type="number"
                  min={8}
                  max={180}
                  value={targetDurationSec}
                  onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums"
                />
              </div>
            </div>

            {creationMode !== 'title' && (
              <div className="text-xs">
                <label className="block mb-1 text-slate-500">Character Description &amp; Identity Notes</label>
                <input
                  value={characterPrompt}
                  onChange={(e) => setCharacterPrompt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
              </div>
            )}

            {creationMode === 'story' && (
              <div className="text-xs">
                <label className="block mb-1 text-slate-500">Complete Story &amp; Dialogue Lines</label>
                <textarea
                  rows={4}
                  value={storyInput}
                  onChange={(e) => setStoryInput(e.target.value)}
                  placeholder="Enter scene lines or dialogue in Nepali and/or English..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
              </div>
            )}

            <div className="text-xs">
              <label className="block mb-2 text-slate-500">Reuse Validated Character Rigs (Identity Preserved)</label>
              <div className="flex flex-wrap gap-2">
                {characters.map((c) => {
                  const active = selectedCharIds.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() =>
                        setSelectedCharIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs ${
                        active
                          ? 'ws-accent-bg text-slate-950 font-semibold border-transparent'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {c.name} ({c.readiness.overallPct}% ready)
                    </button>
                  );
                })}
              </div>
            </div>

            {safeAssets.length > 0 && (
              <div className="text-xs">
                <label className="block mb-2 text-slate-500">Attach Verified Offline Assets (for Credits Report)</label>
                <div className="flex flex-wrap gap-2">
                  {safeAssets.map((a) => {
                    const active = selectedAssetIds.includes(a.id);
                    return (
                      <button
                        type="button"
                        key={a.id}
                        onClick={() =>
                          setSelectedAssetIds((prev) =>
                            prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded border text-[11px] ${
                          active ? 'border-cyan-500 bg-cyan-500/10 text-cyan-400' : 'border-slate-700 text-slate-400'
                        }`}
                      >
                        {a.title} ({a.licenseName})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Rig Engine:</span>
                <select
                  value={animationStyle}
                  onChange={(e) => setAnimationStyle(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="2D Reusable Puppet Rig">2D Layered Cartoon Rig</option>
                  <option value="Stickman Pro (2-Bone IK + Smears)">Stickman Pro (2-Bone IK + Smears)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={planning}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold ws-accent-bg text-slate-950"
              >
                <Sparkles className="w-4 h-4" />
                {planning ? 'Generating 25-Stage Plan...' : 'Create Production Plan'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const currentScene = activeProject.scenes[selectedSceneIdx] || activeProject.scenes[0];
  const sceneChar =
    characters.find((c) => currentScene?.characterIds.includes(c.id)) || characters[0];
  const currentViseme =
    playing && currentScene?.phonemes.length
      ? currentScene.phonemes[visemeIdx % currentScene.phonemes.length].viseme
      : 'REST';

  return (
    <div className="space-y-4">
      {/* Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <Film className="w-4 h-4 ws-accent-text shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold truncate">
              {activeProject.title} <span className="text-xs font-normal text-slate-500">· Ep {activeProject.episodeNumber}</span>
            </h2>
            <div className="text-[11px] text-slate-500">
              {activeProject.language} · {activeProject.aspectRatio} · {activeProject.storyboardApproved ? 'Storyboard Approved' : 'Storyboard Draft'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setViewMode('create')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <Plus className="w-3.5 h-3.5" /> New Story
          </button>
          <button
            onClick={() => saveProjectPatch({ scenes: activeProject.scenes, moralLesson: activeProject.moralLesson }, 'Saved project edits to SQLite.')}
            disabled={savingProject}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <Save className="w-3.5 h-3.5" /> {savingProject ? 'Saving...' : 'Save Edits'}
          </button>
          <button
            onClick={() => void handleFetchStoryPack('all')}
            disabled={fetchingPack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-cyan-500/40 text-cyan-400"
          >
            <Globe className="w-3.5 h-3.5" /> {fetchingPack ? 'Fetching Story Pack...' : 'Fetch All Story Cast & BGs'}
          </button>
          <button
            onClick={() => void handleAutoCastVoices()}
            disabled={autoCasting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <Mic className="w-3.5 h-3.5" /> {autoCasting ? 'Casting...' : 'Auto-Cast Nepali Voices'}
          </button>
          <select
            aria-label="Export format preset"
            value={exportFormatPreset}
            onChange={(e) => {
              const nextPreset = e.target.value as VideoExportPresetId;
              setExportFormatPreset(nextPreset);
              if (activeProject) {
                const spec = VIDEO_EXPORT_PRESETS.find((p) => p.id === nextPreset);
                setActiveProject({
                  ...activeProject,
                  exportFormatPreset: nextPreset,
                  aspectRatio:
                    spec && spec.id !== 'preview_fast' ? spec.aspectRatio : activeProject.aspectRatio,
                });
              }
            }}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
          >
            {VIDEO_EXPORT_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => void handleRender()}
            disabled={rendering}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
          >
            <Video className="w-3.5 h-3.5" />
            {rendering ? 'Rendering via FFmpeg...' : 'Render & Export MP4'}
          </button>
          {activeProject.outputVideoUrl && (
            <a
              href={activeProject.outputVideoUrl}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white"
            >
              <Download className="w-3.5 h-3.5" /> Download MP4
            </a>
          )}
          {activeProject.outputVideoVerticalUrl && (
            <a
              href={activeProject.outputVideoVerticalUrl}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-700 text-white"
            >
              <Download className="w-3.5 h-3.5" /> 9:16 MP4
            </a>
          )}
          <a
            href={`/api/studio/projects/${activeProject.id}/bundle.json`}
            download={`${activeProject.id}-bundle.json`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Bundle (.json)
          </a>
        </div>
      </div>

      {/* Studio Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] text-xs">
        {(
          [
            { id: 'stage', label: 'Puppet Stage & Timeline', icon: Film },
            { id: 'story', label: 'Story & Script Editor', icon: BookOpen },
            { id: 'storyboard', label: 'Storyboard & Director', icon: LayoutGrid },
            { id: 'environments', label: 'Environments & Props', icon: Trees },
            { id: 'research', label: 'Story Research', icon: Search },
            { id: 'editor', label: 'Video Editor & Export', icon: Scissors },
            { id: 'post', label: 'Subtitles & Credits', icon: Subtitles },
            { id: 'qc', label: 'Quality Control', icon: ShieldCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setStudioTab(tab.id);
                if (tab.id === 'post' || tab.id === 'qc') {
                  void handleLoadCredits();
                  if (tab.id === 'post') void handleLoadPublishPack();
                }
                if (tab.id === 'research' && !researchDossier) void handleRunStoryResearch('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg font-medium transition-colors whitespace-nowrap ${
                studioTab === tab.id
                  ? 'ws-accent-bg text-slate-950 font-semibold'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {tab.label}
            </button>
          );
        })}
      </div>

      {statusNotice && (
        <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400">
          {statusNotice}
        </div>
      )}
      {renderError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">
          {renderError}
        </div>
      )}

      {/* TAB 1: PUPPET STAGE & TIMELINE */}
      {studioTab === 'stage' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-3 flex flex-col">
              <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111317] mb-3">
                {(['scenes', 'characters', 'stages'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setLeftTab(t)}
                    className={`flex-1 py-1 text-[11px] font-medium rounded capitalize ${
                      leftTab === t ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    {t === 'stages' ? '25 Stages' : t}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 max-h-[380px] overflow-y-auto text-xs">
                {leftTab === 'scenes' &&
                  activeProject.scenes.map((s, idx) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedSceneIdx(idx)}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                        idx === selectedSceneIdx
                          ? 'ws-accent-border ws-accent-soft'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#111317]'
                      }`}
                    >
                      <div className="font-medium truncate">{s.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {s.durationSec}s · {s.shotType} · {s.action}
                      </div>
                    </button>
                  ))}

                {leftTab === 'characters' && (
                  <div className="space-y-3">
                    {characters
                      .filter((c) => activeProject.characterIds.includes(c.id))
                      .map((c) => (
                        <div key={c.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                          <div className="font-medium">{c.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{c.outfit}</div>
                          <div className="text-[11px] text-emerald-500 mt-1">
                            Readiness {c.readiness.overallPct}% · Identity Locked
                          </div>
                        </div>
                      ))}

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-800 space-y-2">
                      <div className="font-semibold text-[11px]">Swap Character Without Rebuilding</div>
                      <select value={swapFromId} onChange={(e) => setSwapFromId(e.target.value)} className="w-full px-2 py-1 rounded border border-slate-700 bg-transparent text-[11px]">
                        <option value="">Select character to replace...</option>
                        {characters.filter((c) => activeProject.characterIds.includes(c.id)).map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <select value={swapToId} onChange={(e) => setSwapToId(e.target.value)} className="w-full px-2 py-1 rounded border border-slate-700 bg-transparent text-[11px]">
                        <option value="">Replacement character...</option>
                        {characters.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <button type="button" onClick={handleSwapCharacter} className="w-full py-1 rounded ws-accent-bg text-slate-950 font-semibold text-[11px]">
                        Swap Across Scenes
                      </button>
                    </div>
                  </div>
                )}

                {leftTab === 'stages' &&
                  activeProject.stages.map((st) => (
                    <div key={st.step} className="flex items-center justify-between py-1.5 px-2 border-b border-slate-200/50 dark:border-slate-800/50">
                      <span className="truncate">
                        <span className="font-mono text-slate-500 mr-1.5">{String(st.step).padStart(2, '0')}</span>
                        {st.name}
                      </span>
                      <span className={`text-[10px] font-mono ${st.status === 'completed' ? 'text-emerald-500' : 'text-slate-500'}`}>
                        {st.status}
                      </span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setStageMode('preview')}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                      stageMode === 'preview' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    Lip-Sync &amp; Stage Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageMode('keyframe_editor')}
                    className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                      stageMode === 'keyframe_editor' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    IK Keyframe &amp; Stickman Dope Sheet
                  </button>
                </div>
                {currentScene?.keyframes?.length ? (
                  <span className="font-mono text-[11px] text-cyan-400">
                    {currentScene.keyframes.length} keys · {currentScene.fps || 12}fps
                  </span>
                ) : null}
              </div>

              {stageMode === 'keyframe_editor' && sceneChar && currentScene ? (
                <AnimatorStageCanvas
                  character={sceneChar}
                  activeProject={activeProject}
                  activeScene={currentScene}
                  onSaveCharacter={async (charPatch) => {
                    await apiRequest('/api/characters', {
                      method: 'POST',
                      body: JSON.stringify(charPatch),
                    });
                    await onRefresh?.();
                  }}
                  onSaveSceneAnimation={async (projectId, sceneId, payload) => {
                    const res = await apiRequest<{ project: StudioProject }>(
                      `/api/studio/projects/${projectId}/scenes/${sceneId}/animation`,
                      {
                        method: 'PUT',
                        body: JSON.stringify(payload),
                      }
                    );
                    setActiveProject(res.project);
                    setStatusNotice(`Saved ${payload.keyframes.length} keyframes to Scene ${currentScene.index}.`);
                    await onRefresh?.();
                  }}
                />
              ) : (
                <>
                  {sceneChar && currentScene && (
                    <PuppetPreview
                      character={sceneChar}
                      action={currentScene.action}
                      expression={currentScene.expression}
                      viseme={currentViseme}
                      camera={currentScene.camera}
                      backgroundName={currentScene.background}
                      dialogue={currentScene.dialogue}
                      playing={playing}
                      aspectRatio={activeProject.aspectRatio}
                      keyframes={currentScene.keyframes}
                      fps={currentScene.fps}
                      exposureHold={currentScene.exposureHold}
                      propAttachment={currentScene.propAttachment}
                    />
                  )}

                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => setPlaying((p) => !p)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {playing ? 'Pause Puppet Preview' : 'Play Lip-Sync Preview'}
                    </button>
                    <div className="text-xs font-mono tabular-nums text-slate-500">
                      Progress: {activeProject.progress}% · Continuity {activeProject.continuityVerified ? 'Verified' : `${activeProject.continuityIssues.length} issues`}
                    </div>
                  </div>
                </>
              )}

              {activeProject.outputVideoUrl && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-500">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Real FFmpeg MP4 Export Ready</span>
                  </div>
                  <div className={`grid gap-2 ${activeProject.outputVideoVerticalUrl ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                    <div>
                      {activeProject.outputVideoVerticalUrl ? (
                        <div className="text-[11px] text-slate-500 mb-1">16:9 Landscape Master</div>
                      ) : activeProject.exportFormatPreset === 'social_reels_9x16' ||
                        activeProject.aspectRatio === '9:16' ? (
                        <div className="text-[11px] text-slate-500 mb-1">
                          {activeProject.exportFormatPreset === 'social_reels_9x16'
                            ? 'Social Media Vertical 9:16 Reels (1080×1920 · +faststart)'
                            : '9:16 Vertical Portrait'}
                        </div>
                      ) : null}
                      <video
                        key={activeProject.outputVideoUrl}
                        src={activeProject.outputVideoUrl}
                        controls
                        className="w-full max-h-48 rounded-lg bg-black border border-slate-800"
                      />
                    </div>
                    {activeProject.outputVideoVerticalUrl && (
                      <div>
                        <div className="text-[11px] text-slate-500 mb-1">9:16 Vertical Shorts</div>
                        <video
                          key={activeProject.outputVideoVerticalUrl}
                          src={activeProject.outputVideoVerticalUrl}
                          controls
                          className="w-full max-h-48 rounded-lg bg-black border border-slate-800"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3 text-xs">
              <h3 className="text-sm font-semibold">Scene Controls</h3>
              {currentScene && (
                <>
                  <div>
                    <label className="block mb-1 text-slate-500">Body Action</label>
                    <select
                      value={currentScene.action}
                      onChange={(e) => updateCurrentScene({ action: e.target.value as StudioScene['action'] })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                    >
                      {(['talk', 'walk', 'run', 'jump', 'wave', 'sit', 'dance', 'turn'] as const).map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 text-slate-500">Facial Expression</label>
                    <select
                      value={currentScene.expression}
                      onChange={(e) => updateCurrentScene({ expression: e.target.value as StudioScene['expression'] })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                    >
                      {(['happy', 'curious', 'surprised', 'calm', 'excited'] as const).map((ex) => (
                        <option key={ex} value={ex}>{ex}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1 text-slate-500">Camera &amp; Transition</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={currentScene.camera}
                        onChange={(e) => updateCurrentScene({ camera: e.target.value as StudioScene['camera'] })}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                      >
                        {(['wide', 'medium', 'close_up', 'pan_left', 'zoom_in'] as const).map((cm) => (
                          <option key={cm} value={cm}>{cm}</option>
                        ))}
                      </select>
                      <select
                        value={currentScene.transition}
                        onChange={(e) => updateCurrentScene({ transition: e.target.value as StudioScene['transition'] })}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                      >
                        {(['cut', 'crossfade', 'wipe'] as const).map((tr) => (
                          <option key={tr} value={tr}>{tr}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block mb-1 text-slate-500">Scene Cast</label>
                    <div className="flex flex-wrap gap-1">
                      {characters.map((ch) => {
                        const inScene = currentScene.characterIds.includes(ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              const nextIds = inScene
                                ? currentScene.characterIds.filter((x) => x !== ch.id)
                                : [...currentScene.characterIds, ch.id];
                              updateCurrentScene({ characterIds: nextIds });
                            }}
                            className={`px-2 py-0.5 rounded border text-[11px] ${
                              inScene
                                ? 'ws-accent-bg text-slate-950 font-semibold border-transparent'
                                : 'border-slate-300 dark:border-slate-700 text-slate-400'
                            }`}
                          >
                            {ch.name.split(' ')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block mb-1 text-slate-500">SFX Track</label>
                    <select
                      value={currentScene.sfx}
                      onChange={(e) => updateCurrentScene({ sfx: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                    >
                      {!soundLibrary.some((s) => s.name === currentScene.sfx) && (
                        <option value={currentScene.sfx}>{currentScene.sfx}</option>
                      )}
                      {soundLibrary.map((sfx) => (
                        <option key={sfx.id} value={sfx.name}>{sfx.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-slate-500">
                    <div><strong>Location:</strong> {currentScene.location} ({currentScene.timeOfDay})</div>
                    <div><strong>Voice:</strong> {voices[0]?.name}</div>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-2">
            <div className="text-xs font-semibold">Multi-Track Production Timeline</div>
            {[
              { label: 'Video & BG', color: 'bg-cyan-500/25 border-cyan-500/40' },
              { label: 'Character Rig', color: 'bg-emerald-500/25 border-emerald-500/40' },
              { label: 'Dialogue & Viseme', color: 'bg-amber-500/25 border-amber-500/40' },
              { label: 'SFX & Ambience', color: 'bg-indigo-500/25 border-indigo-500/40' },
              { label: 'Camera Keyframes', color: 'bg-slate-500/25 border-slate-500/40' },
            ].map((track) => (
              <div key={track.label} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                <div className="col-span-3 sm:col-span-2 text-slate-500 truncate">{track.label}</div>
                <div className="col-span-9 sm:col-span-10 flex gap-1.5">
                  {activeProject.scenes.map((s, idx) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedSceneIdx(idx)}
                      style={{ flex: s.durationSec }}
                      className={`h-6 rounded border px-2 text-left truncate transition-opacity ${track.color} ${
                        idx === selectedSceneIdx ? 'ring-1 ring-cyan-400' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      S{s.index} ({s.durationSec}s)
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* TAB 2: STORY WRITING ROOM & CONTINUITY CHECKER */}
      {studioTab === 'story' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">Story &amp; Dialogue Writing Room</h3>
                <p className="text-slate-500">Edit moral theme, add/duplicate scenes, use AI Brain polish/translation, and save before storyboard approval.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddScene}
                  className="inline-flex items-center gap-1 px-3 py-1.5 font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Scene
                </button>
                <button
                  onClick={() => saveProjectPatch({ moralLesson: activeProject.moralLesson, scenes: activeProject.scenes }, 'Updated script and rebuilt subtitle timeline.')}
                  className="px-3.5 py-1.5 font-semibold rounded-lg ws-accent-bg text-slate-950"
                >
                  Save Script &amp; Re-check
                </button>
              </div>
            </div>

            <div>
              <label className="block mb-1 text-slate-500">Moral Lesson / Story Theme</label>
              <input
                value={activeProject.moralLesson}
                onChange={(e) => setActiveProject({ ...activeProject, moralLesson: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
              />
            </div>

            <div className="space-y-3">
              {activeProject.scenes.map((s, idx) => (
                <div key={s.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{s.title}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-mono">{s.durationSec}s · {s.language}</span>
                      <button
                        type="button"
                        onClick={() => handleDuplicateScene(idx)}
                        className="p-1 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500"
                        title="Duplicate scene"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={activeProject.scenes.length <= 1}
                        onClick={() => handleDeleteScene(idx)}
                        className="p-1 rounded border border-slate-300 dark:border-slate-700 hover:text-rose-400 disabled:opacity-40"
                        title="Delete scene"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={s.dialogue}
                    onChange={(e) => {
                      const next = activeProject.scenes.map((sc, i) => (i === idx ? { ...sc, dialogue: e.target.value } : sc));
                      setActiveProject({ ...activeProject, scenes: next });
                    }}
                    className="w-full p-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#181B22]"
                    style={{ fontFamily: "'Noto Sans Devanagari', 'Inter', sans-serif" }}
                  />
                  <input
                    value={s.narration}
                    onChange={(e) => {
                      const next = activeProject.scenes.map((sc, i) => (i === idx ? { ...sc, narration: e.target.value } : sc));
                      setActiveProject({ ...activeProject, scenes: next });
                    }}
                    placeholder="Optional narrator line..."
                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#181B22]"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                    <span className="text-slate-500">AI Polish / Translate:</span>
                    {(
                      [
                        { id: 'kid_friendly', label: 'Kid-Friendly' },
                        { id: 'nepali', label: 'Nepali' },
                        { id: 'english', label: 'English' },
                        { id: 'bilingual', label: 'Bilingual' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        disabled={polishingKey === `${s.id}:${m.id}`}
                        onClick={() => void handlePolishScene(s.id, m.id)}
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500"
                      >
                        {polishingKey === `${s.id}:${m.id}` ? 'Polishing...' : m.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4 ws-accent-text" /> Continuity &amp; Logic Check
              </h3>
              <button
                onClick={handleRunContinuity}
                disabled={checkingContinuity}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
              >
                <RefreshCw className={`w-3 h-3 ${checkingContinuity ? 'animate-spin' : ''}`} /> Run Check
              </button>
            </div>

            {activeProject.continuityVerified ? (
              <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <div>All scene locations, lighting shifts, rig views, dialogue, and linked asset licenses passed continuity validation.</div>
              </div>
            ) : (
              <div className="space-y-2">
                {activeProject.continuityIssues.map((issue, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{issue}</span>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* TAB 3: STORYBOARD & DIRECTOR */}
      {studioTab === 'storyboard' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">Storyboard &amp; Shot Director</h3>
              <p className="text-slate-500">Review framing, lighting, transitions, and approve storyboard before final 1080p render.</p>
            </div>
            <button
              onClick={() => saveProjectPatch({ storyboardApproved: !activeProject.storyboardApproved }, activeProject.storyboardApproved ? 'Storyboard marked as draft.' : 'Storyboard approved for production!')}
              className={`px-4 py-2 font-semibold rounded-lg ${
                activeProject.storyboardApproved ? 'bg-emerald-600 text-white' : 'ws-accent-bg text-slate-950'
              }`}
            >
              {activeProject.storyboardApproved ? 'Storyboard Approved' : 'Approve Storyboard'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeProject.scenes.map((s, idx) => (
              <div key={s.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Panel {s.index}: {s.location}</span>
                  <span className="font-mono text-slate-500">{s.durationSec}s</span>
                </div>
                <div className="h-24 rounded-lg bg-[#0D1016] border border-slate-800 p-2.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] text-cyan-400">
                    <span>{s.shotType}</span>
                    <span>{s.timeOfDay}</span>
                  </div>
                  <div className="text-slate-300 line-clamp-2" style={{ fontFamily: "'Noto Sans Devanagari', 'Inter', sans-serif" }}>
                    {s.dialogue}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={s.shotType}
                    onChange={(e) => {
                      const next = activeProject.scenes.map((sc, i) =>
                        i === idx ? { ...sc, shotType: e.target.value as StudioScene['shotType'] } : sc
                      );
                      setActiveProject({ ...activeProject, scenes: next });
                    }}
                    className="px-2 py-1 rounded border border-slate-700 bg-transparent"
                  >
                    {SHOT_TYPES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <select
                    value={s.transition}
                    onChange={(e) => {
                      const next = activeProject.scenes.map((sc, i) =>
                        i === idx ? { ...sc, transition: e.target.value as StudioScene['transition'] } : sc
                      );
                      setActiveProject({ ...activeProject, scenes: next });
                    }}
                    className="px-2 py-1 rounded border border-slate-700 bg-transparent"
                  >
                    <option value="crossfade">crossfade</option>
                    <option value="cut">cut</option>
                    <option value="wipe">wipe</option>
                  </select>
                </div>
                <div className="text-[11px] text-slate-500">Lighting: {s.lighting}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: ENVIRONMENTS & PROPS */}
      {studioTab === 'environments' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Reusable Environment &amp; Prop Presets</h3>
              <p className="text-slate-500">Apply consistent day/night/weather scenes directly to active Scene {currentScene?.index}, or auto-fetch missing story backgrounds.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void handleFetchStoryPack('characters')}
                disabled={fetchingPack}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
              >
                Fetch Story Characters
              </button>
              <button
                onClick={() => void handleFetchStoryPack('backgrounds')}
                disabled={fetchingPack}
                className="px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 font-semibold"
              >
                {fetchingPack ? 'Fetching...' : 'Fetch Story Backgrounds'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {environments.map((env) => (
              <div key={env.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-3">
                <div className="h-20 rounded-lg overflow-hidden border border-slate-800 flex flex-col">
                  <div className="flex-1" style={{ backgroundColor: env.skyColor }} />
                  <div className="h-7" style={{ backgroundColor: env.groundColor }} />
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">{env.name}</div>
                    <div className="text-slate-500">{env.category} · {env.timeOfDay} · {env.weather} · {env.season}</div>
                  </div>
                  <button
                    onClick={() => {
                      const nextScenes = activeProject.scenes.map((sc, i) =>
                        i === selectedSceneIdx
                          ? {
                              ...sc,
                              background: env.name,
                              location: env.name,
                              timeOfDay: env.timeOfDay,
                              props: env.props,
                              lighting: `${env.timeOfDay} ${env.weather} (${env.season})`,
                            }
                          : sc
                      );
                      saveProjectPatch({ scenes: nextScenes }, `Applied "${env.name}" environment preset to Scene ${currentScene.index}.`);
                    }}
                    className="px-3 py-1.5 font-semibold rounded-lg ws-accent-bg text-slate-950"
                  >
                    Apply to Scene {currentScene?.index}
                  </button>
                </div>
                <div className="text-slate-400">Layers: {env.layers.join(' · ')}</div>
                <div className="text-slate-500">Props: {env.props.join(', ')}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4B: LIVE STORY & CULTURAL RESEARCH */}
      {studioTab === 'research' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <Search className="w-4 h-4 ws-accent-text" /> Story Research &amp; Cultural Fact Checker
              </h3>
              <p className="text-slate-500 mt-0.5">
                Research Nepali settings, wildlife, clothing, and dialogue authenticity for "{activeProject.title}", or export your full Production Bible.
              </p>
            </div>
            <a
              href={`/api/studio/projects/${activeProject.id}/production-brief`}
              download={`${activeProject.id}-production-brief.md`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-400 font-medium"
            >
              <Download className="w-3.5 h-3.5" /> Export Production Bible (.md)
            </a>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              value={researchQuery}
              onChange={(e) => setResearchQuery(e.target.value)}
              placeholder="Enter research topic (e.g. Himalayan monal, Nepali courtyard, red fox folklore)..."
              className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
            <button
              onClick={() => void handleRunStoryResearch()}
              disabled={researching}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap"
            >
              {researching ? 'Researching...' : 'Research Topic'}
            </button>
            <button
              onClick={() => void handleRunStoryResearch('')}
              disabled={researching}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap"
            >
              Auto-Research Active Story
            </button>
          </div>

          {researchDossier && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {researchDossier.findings.map((f) => (
                <div key={f.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">{f.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {f.sourceName} · {f.liveVerified ? 'Live Wikipedia' : 'Offline Cultural Pack'}
                      </div>
                    </div>
                    <a href={f.sourceUrl} target="_blank" rel="noreferrer" className="text-cyan-400 inline-flex items-center gap-1 shrink-0">
                      Ref <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="text-slate-300 leading-relaxed">{f.summary}</p>
                  <div className="text-[11px] text-slate-400">Visual Cues: {f.visualCues.join(' · ')}</div>
                  {f.dialogueSuggestions[0] && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentScene) return;
                        updateCurrentScene({ narration: f.dialogueSuggestions[0] });
                        setStatusNotice(`Added research dialogue note to Scene ${currentScene.index}. Save Edits to persist.`);
                      }}
                      className="px-3 py-1 rounded border border-cyan-500/40 text-cyan-400 font-medium"
                    >
                      Use Suggestion in Scene {currentScene?.index}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SUBTITLES (.SRT), LIVE TRANSLATION, RHUBARB LIP-SYNC, CREDITS & EPISODE PUBLISH PACK */}
      {studioTab === 'post' && (
        <div className="space-y-4 text-xs">
          <LiveTranslationPanel />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">Nepali &amp; English Subtitles (.SRT) &amp; Lip-Sync</h3>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleTranscribeSync()}
                    disabled={syncingLipsync}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingLipsync ? 'animate-spin' : ''}`} />
                    {syncingLipsync ? 'Aligning...' : 'Auto-Align Subtitles'}
                  </button>
                  <a
                    href={`/api/studio/projects/${activeProject.id}/lipsync.json`}
                    download={`${activeProject.id}-lipsync.json`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-400 hover:bg-cyan-500/10 whitespace-nowrap"
                  >
                    <Download className="w-3 h-3" /> Rhubarb Lip-Sync (.json)
                  </a>
                  {(['bilingual', 'nepali', 'english'] as const).map((mode) => (
                    <a
                      key={mode}
                      href={`/api/studio/projects/${activeProject.id}/subtitles.srt?mode=${mode}`}
                      download={`${activeProject.id}-${mode}.srt`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 capitalize whitespace-nowrap"
                    >
                      {mode}.srt
                    </a>
                  ))}
                </div>
              </div>

              {mouthCuesCount !== null && (
                <div className="p-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-400 font-mono tabular-nums">
                  {lipsyncEngine} · {mouthCuesCount} Rhubarb mouth shapes mapped
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 mb-1">Nepali Devanagari Font Check (Noto Sans Devanagari)</div>
                <div className="text-sm text-cyan-400" style={{ fontFamily: "'Noto Sans Devanagari', sans-serif" }}>
                  नमस्ते साथीहरू! पहाडको सानो लालटिन चम्किरहेको छ। (Font rendering active)
                </div>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {activeProject.subtitles.map((cue) => (
                  <div key={cue.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317]">
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">{cue.startSec}s → {cue.endSec}s</div>
                    <div className="mt-1" style={{ fontFamily: "'Noto Sans Devanagari', 'Inter', sans-serif" }}>{cue.nepaliText}</div>
                    {cue.englishText !== cue.nepaliText && <div className="text-slate-400 mt-0.5">{cue.englishText}</div>}
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">Project Asset Credits &amp; License Report</h3>
                <button onClick={handleLoadCredits} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 whitespace-nowrap">
                  Refresh Report
                </button>
              </div>

              <div className="space-y-2">
                {creditsReport.map((c) => (
                  <div key={c.assetId} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-1">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{c.title}</span>
                      <span className="text-emerald-500">{c.licenseName}</span>
                    </div>
                    <div className="text-slate-500">Author: {c.author} · Commercial use: {c.commercialUse}</div>
                    <div className="text-slate-400">{c.attributionText}</div>
                  </div>
                ))}
                {creditsReport.length === 0 && (
                  <div className="text-slate-500">No external assets attached to this project yet.</div>
                )}
              </div>

              {creditsText && (
                <textarea
                  readOnly
                  rows={4}
                  value={creditsText}
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] font-mono text-[11px]"
                />
              )}
            </div>
          </div>

          {/* Episode Publish Packager & Custom 16:9 Cover Thumbnail */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">Episode Publish Packager &amp; 16:9 Cover Thumbnail</h3>
                <p className="text-slate-500">
                  Ready-to-upload YouTube / Shorts metadata, timed scene chapters, license attributions, and scalable 1280×720 SVG cover art.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleLoadPublishPack()}
                  disabled={loadingPack}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap"
                >
                  {loadingPack ? 'Generating...' : 'Refresh Publish Pack'}
                </button>
                <a
                  href={`/api/studio/projects/${activeProject.id}/thumbnail.svg`}
                  download={`${activeProject.id}-cover-1280x720.svg`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" /> Download Thumbnail (.svg)
                </a>
              </div>
            </div>

            {publishPack && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-5 space-y-2">
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-video">
                    <img
                      src={`${publishPack.thumbnailSvgUrl}?t=${encodeURIComponent(activeProject.updatedAt)}`}
                      alt={`${activeProject.title} Cover Thumbnail`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    1280×720 SVG Poster · {publishPack.hashtags.join(' ')}
                  </div>
                </div>
                <div className="lg:col-span-7 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">16:9 YouTube Episode Title</div>
                      <div className="font-semibold mt-0.5">{publishPack.youtubeTitle}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">9:16 Shorts / Reels Title</div>
                      <div className="font-semibold mt-0.5">{publishPack.shortsTitle}</div>
                    </div>
                  </div>
                  <textarea
                    readOnly
                    rows={6}
                    value={publishPack.description}
                    className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] font-mono text-[11px]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(publishPack.description);
                        setCopiedPack(true);
                        setTimeout(() => setCopiedPack(false), 1800);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 whitespace-nowrap"
                    >
                      {copiedPack ? 'Copied Description & Chapters' : 'Copy Description & Chapters'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: INTEGRATED VIDEO EDITOR */}
      {studioTab === 'editor' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">Integrated Non-Destructive Video Editor</h3>
              <p className="text-slate-500">
                Reorder scenes, trim clip durations, adjust transitions, and export final 1080p/9:16 MP4 via FFmpeg.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums text-slate-500">
                Total Runtime: {activeProject.scenes.reduce((s, sc) => s + sc.durationSec, 0)}s
              </span>
              <button
                type="button"
                onClick={handleAddScene}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                <Plus className="w-3.5 h-3.5" /> Add Scene
              </button>
              <button
                onClick={() => saveProjectPatch({ scenes: activeProject.scenes }, 'Saved timeline trim & reorder changes.')}
                className="px-3.5 py-1.5 font-semibold rounded-lg ws-accent-bg text-slate-950"
              >
                Save Timeline Snapshot
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {activeProject.scenes.map((sc, idx) => (
              <div
                key={sc.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-4 space-y-0.5">
                  <div className="font-semibold">
                    Track {idx + 1}: {sc.title}
                  </div>
                  <div className="text-slate-500 truncate">
                    {sc.location} · {sc.action} · SFX: {sc.sfx}
                  </div>
                </div>
                <div className="md:col-span-3 flex items-center gap-2">
                  <span className="text-slate-500">Duration (s):</span>
                  <input
                    type="number"
                    min={2}
                    max={45}
                    value={sc.durationSec}
                    onChange={(e) => {
                      const val = Math.max(2, Math.min(45, Number(e.target.value) || 4));
                      const next = activeProject.scenes.map((item, i) =>
                        i === idx ? { ...item, durationSec: val } : item
                      );
                      setActiveProject({ ...activeProject, scenes: next });
                    }}
                    className="w-16 px-2 py-1 rounded border border-slate-700 bg-transparent font-mono tabular-nums"
                  />
                </div>
                <div className="md:col-span-3">
                  <select
                    value={sc.transition}
                    onChange={(e) => {
                      const next = activeProject.scenes.map((item, i) =>
                        i === idx ? { ...item, transition: e.target.value as StudioScene['transition'] } : item
                      );
                      setActiveProject({ ...activeProject, scenes: next });
                    }}
                    className="w-full px-2.5 py-1 rounded border border-slate-700 bg-transparent"
                  >
                    <option value="crossfade">Transition: Crossfade</option>
                    <option value="cut">Transition: Hard Cut</option>
                    <option value="wipe">Transition: Directional Wipe</option>
                  </select>
                </div>
                <div className="md:col-span-2 flex justify-end gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => {
                      if (idx === 0) return;
                      const copy = [...activeProject.scenes];
                      [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                      const reindexed = copy.map((item, i) => ({ ...item, index: i + 1 }));
                      setActiveProject({ ...activeProject, scenes: reindexed });
                    }}
                    className="p-1.5 rounded border border-slate-700 disabled:opacity-40"
                    title="Move scene earlier"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === activeProject.scenes.length - 1}
                    onClick={() => {
                      if (idx === activeProject.scenes.length - 1) return;
                      const copy = [...activeProject.scenes];
                      [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                      const reindexed = copy.map((item, i) => ({ ...item, index: i + 1 }));
                      setActiveProject({ ...activeProject, scenes: reindexed });
                    }}
                    className="p-1.5 rounded border border-slate-700 disabled:opacity-40"
                    title="Move scene later"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateScene(idx)}
                    className="p-1.5 rounded border border-slate-700"
                    title="Duplicate scene"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeProject.scenes.length <= 1}
                    onClick={() => handleDeleteScene(idx)}
                    className="p-1.5 rounded border border-slate-700 hover:text-rose-400 disabled:opacity-40"
                    title="Delete scene"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold">Video Renderer Export Format Preset</h4>
                <p className="text-[11px] text-slate-500">
                  Choose resolution, aspect framing, subtitle safe-zone clearance, AAC audio bitrate, and +faststart MP4 streaming flags.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRender(undefined, exportFormatPreset)}
                disabled={rendering}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
              >
                <Video className="w-3.5 h-3.5" />
                {rendering ? 'Rendering Preset...' : 'Render Selected Preset'}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {VIDEO_EXPORT_PRESETS.map((preset) => {
                const selected = exportFormatPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setExportFormatPreset(preset.id);
                      if (activeProject) {
                        setActiveProject({
                          ...activeProject,
                          exportFormatPreset: preset.id,
                          aspectRatio:
                            preset.id !== 'preview_fast' ? preset.aspectRatio : activeProject.aspectRatio,
                        });
                      }
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      selected
                        ? 'ws-accent-border ws-accent-soft'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] hover:border-slate-400 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-xs">{preset.label}</div>
                    <div className="mt-1 font-mono tabular-nums text-[11px] text-slate-500">
                      {preset.aspectRatio} · {preset.width}×{preset.height} · {preset.audioBitrate} AAC
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 leading-snug">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <WatermarkSettingsPanel
            value={activeProject.watermark || defaultWatermark || DEFAULT_BRAND_WATERMARK}
            aspectRatio={activeProject.aspectRatio}
            saving={savingProject}
            rendering={rendering}
            saveLabel="Save to Project Export"
            onChange={(nextWm) => setActiveProject({ ...activeProject, watermark: nextWm })}
            onSave={(nextWm) => saveProjectPatch({ watermark: nextWm }, 'Saved brand watermark settings to project.')}
            onRenderWithWatermark={(nextWm) => handleRender(nextWm)}
          />
        </div>
      )}

      {/* TAB 7: PRODUCTION QUALITY CONTROL */}
      {studioTab === 'qc' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">Production Quality Control Gate</h3>
                <p className="text-slate-500">
                  Verifies continuity, character rig readiness, storyboard approval, and asset commercial licenses before distribution.
                </p>
              </div>
              <button
                onClick={handleRunContinuity}
                disabled={checkingContinuity}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 font-semibold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingContinuity ? 'animate-spin' : ''}`} /> Re-Run QC Audit
              </button>
            </div>

            <div className="space-y-2">
              {[
                {
                  label: 'Storyboard Director Approval',
                  ok: activeProject.storyboardApproved,
                  note: activeProject.storyboardApproved ? 'Approved' : 'Pending approval in Storyboard & Director',
                },
                {
                  label: 'Story & Scene Continuity Validation',
                  ok: activeProject.continuityVerified,
                  note: activeProject.continuityVerified
                    ? 'Zero continuity issues'
                    : `${activeProject.continuityIssues.length} continuity note(s) detected`,
                },
                {
                  label: 'Assigned Character Rigs Readiness (>=70%)',
                  ok: activeProject.characterIds.every((cid) => {
                    const rig = characters.find((c) => c.id === cid);
                    return rig && rig.readiness.overallPct >= 70;
                  }),
                  note: `${activeProject.characterIds.length} character rig(s) linked`,
                },
                {
                  label: 'Commercial Asset Licenses & Quarantine Check',
                  ok: !activeProject.assetIds.some((aid) => assets.find((a) => a.id === aid)?.quarantined),
                  note: `${activeProject.assetIds.length} verified asset(s) attached`,
                },
                {
                  label: 'Final MP4 Export Artifact',
                  ok: Boolean(activeProject.outputVideoUrl),
                  note: activeProject.outputVideoUrl ? 'MP4 rendered and ready' : 'Not yet exported',
                },
              ].map((gate) => (
                <div
                  key={gate.label}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold">{gate.label}</div>
                    <div className="text-slate-500 mt-0.5">{gate.note}</div>
                  </div>
                  <span className={`font-medium ${gate.ok ? 'text-emerald-500' : 'text-amber-400'}`}>
                    {gate.ok ? 'Passed' : 'Action Needed'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-3 h-fit">
            <h4 className="text-sm font-semibold">Continuity &amp; Licensing Findings</h4>
            {activeProject.continuityIssues.length === 0 ? (
              <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                All automated QC checks passed cleanly.
              </div>
            ) : (
              <div className="space-y-2">
                {activeProject.continuityIssues.map((issue, i) => (
                  <div key={i} className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300">
                    {issue}
                  </div>
                ))}
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-500">
              Attached asset credits tracked: <span className="font-mono">{creditsReport.length || activeProject.assetCredits.length}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
