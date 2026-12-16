import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Clapperboard,
  Cpu,
  Download,
  FileJson,
  Film,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Subtitles,
  Wrench,
} from 'lucide-react';
import { apiRequest, formatMb } from '../lib/api';
import {
  AutonomousProductionRun,
  BrandWatermarkConfig,
  CameraShotKind,
  DEFAULT_BRAND_WATERMARK,
  HardwareTelemetry,
  PreflightReport,
  VIDEO_EXPORT_PRESETS,
  VideoExportPresetId,
  WorkstationSettings,
} from '../types/workstation';
import { WatermarkSettingsPanel } from './WatermarkSettingsPanel';

interface AutoBuilderViewProps {
  runs: AutonomousProductionRun[];
  telemetry: HardwareTelemetry;
  settings: WorkstationSettings;
  onRefresh: () => Promise<void>;
  onOpenProjectInStudio?: (projectId: string) => void;
}

const CAMERA_SHOT_OPTIONS: CameraShotKind[] = [
  'wide_establishing',
  'extreme_wide',
  'full_body',
  'medium',
  'medium_close_up',
  'close_up',
  'extreme_close_up',
  'over_shoulder',
  'two_shot',
  'reaction',
  'pov',
  'tracking',
  'pan',
  'tilt',
  'zoom',
  'dolly',
  'follow',
  'dynamic_action',
];

export const AutoBuilderView: React.FC<AutoBuilderViewProps> = ({
  runs,
  telemetry,
  settings,
  onRefresh,
  onOpenProjectInStudio,
}) => {
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [loadingPreflight, setLoadingPreflight] = useState(true);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [skillsPromptDismissed, setSkillsPromptDismissed] = useState(false);
  const [askInstallModalOpen, setAskInstallModalOpen] = useState(false);

  // Brief Form State
  const [title, setTitle] = useState('Muna, Raju, and Bhalu Dai Save the Mountain Nest');
  const [storyInput, setStoryInput] = useState(
    'In the sunny Himalayan Village Courtyard, Muna greets Raju warmly. On the Pine Forest Trail, Bhalu Dai slips playfully on a pinecone and makes everyone laugh! At the Mountain Stream Bridge, a baby bird trembles by the rushing water while Muna and Raju calmly help guide it home. In the Sunny Village Meadow, all three friends celebrate together because kindness and teamwork brighten every village.'
  );
  const [inputMode, setInputMode] = useState<AutonomousProductionRun['inputMode']>('complete_story');
  const [productionMode, setProductionMode] = useState<AutonomousProductionRun['productionMode']>('full_auto');
  const [preferredLanguage, setPreferredLanguage] = useState<AutonomousProductionRun['preferredLanguage']>('bilingual');
  const [aspectRatio, setAspectRatio] = useState<AutonomousProductionRun['aspectRatio']>('both');
  const [qualityPreset, setQualityPreset] = useState<AutonomousProductionRun['qualityPreset']>('1080p');
  const [exportFormatPreset, setExportFormatPreset] = useState<VideoExportPresetId>('dual_master');
  const [targetDurationSec, setTargetDurationSec] = useState(24);
  const [animationStyle, setAnimationStyle] = useState('2D Reusable Puppet Rig');
  const [watermarkConfig, setWatermarkConfig] = useState<BrandWatermarkConfig>(
    () => settings.watermark || DEFAULT_BRAND_WATERMARK
  );
  const [showWatermarkPanel, setShowWatermarkPanel] = useState(false);

  // Active Run & Sub-tabs
  const [activeRunId, setActiveRunId] = useState<string | null>(() => runs[0]?.id || null);
  const [liveRun, setLiveRun] = useState<AutonomousProductionRun | null>(() => runs[0] || null);
  const [subTab, setSubTab] = useState<'overview' | 'storyboard' | 'qc' | 'deliverables'>('overview');
  const [starting, setStarting] = useState(false);
  const [savingBlueprint, setSavingBlueprint] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const loadPreflight = useCallback(async () => {
    try {
      const report = await apiRequest<PreflightReport>('/api/autobuilder/preflight');
      setPreflight(report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Preflight check failed');
    } finally {
      setLoadingPreflight(false);
    }
  }, []);

  useEffect(() => {
    void loadPreflight();
  }, [loadPreflight]);

  useEffect(() => {
    if (!activeRunId && runs[0]) {
      setActiveRunId(runs[0].id);
      setLiveRun(runs[0]);
    } else if (activeRunId) {
      const matched = runs.find((r) => r.id === activeRunId);
      if (matched) setLiveRun(matched);
    }
  }, [runs, activeRunId]);

  // Poll live status while running
  useEffect(() => {
    if (!liveRun || liveRun.status !== 'running') return;
    const timer = setInterval(async () => {
      try {
        const res = await apiRequest<{ run: AutonomousProductionRun }>(`/api/autobuilder/runs/${liveRun.id}`);
        setLiveRun(res.run);
        if (res.run.status !== 'running') {
          await onRefresh();
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 900);
    return () => clearInterval(timer);
  }, [liveRun?.id, liveRun?.status, onRefresh]);

  const handleInstallTool = async (id: string) => {
    setInstallingId(id);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ preflight: PreflightReport; installed: { name: string } }>(
        '/api/autobuilder/install-tool',
        { method: 'POST', body: JSON.stringify({ id }) }
      );
      setPreflight(res.preflight);
      setNoticeMsg(`Installed tool: ${res.installed.name}`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tool install failed');
    } finally {
      setInstallingId(null);
    }
  };

  const handleInstallSkill = async (id: string) => {
    setInstallingId(id);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ preflight: PreflightReport; installed: { name: string } }>(
        '/api/autobuilder/install-skill',
        { method: 'POST', body: JSON.stringify({ id }) }
      );
      setPreflight(res.preflight);
      setNoticeMsg(`Installed & activated skill: ${res.installed.name}`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Skill install failed');
    } finally {
      setInstallingId(null);
    }
  };

  const handleInstallAllMissing = async () => {
    if (!preflight) return;
    setErrorMsg(null);
    for (const tool of preflight.missingTools) {
      await handleInstallTool(tool.id);
    }
    for (const skill of preflight.missingSkills) {
      await handleInstallSkill(skill.id);
    }
    setAskInstallModalOpen(false);
  };

  const startProductionRun = async (bypassSkillCheck = false) => {
    if (!bypassSkillCheck && preflight?.hasMissingSkills && !skillsPromptDismissed) {
      setAskInstallModalOpen(true);
      return;
    }

    setAskInstallModalOpen(false);
    setStarting(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiRequest<{ run: AutonomousProductionRun }>('/api/autobuilder/runs', {
        method: 'POST',
        body: JSON.stringify({
          title,
          inputMode,
          productionMode,
          userPrompt: storyInput || title,
          storyInput,
          preferredLanguage,
          aspectRatio,
          qualityPreset,
          exportFormatPreset,
          targetDurationSec,
          animationStyle,
          watermark: watermarkConfig,
          asyncExecution: true,
          stopAfterStoryboardForProControl: productionMode === 'pro_control',
        }),
      });
      setActiveRunId(res.run.id);
      setLiveRun(res.run);
      setSubTab('overview');
      setNoticeMsg('Autonomous 12-Agent Production started. Live stages & progress updating below.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start autonomous production');
    } finally {
      setStarting(false);
    }
  };

  const handleControl = async (action: 'pause' | 'resume' | 'cancel' | 'retry') => {
    if (!liveRun) return;
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ run: AutonomousProductionRun }>(
        `/api/autobuilder/runs/${liveRun.id}/control`,
        {
          method: 'POST',
          body: JSON.stringify({ action, asyncExecution: action === 'resume' || action === 'retry' }),
        }
      );
      setLiveRun(res.run);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Control "${action}" failed`);
    }
  };

  const handleSaveBlueprint = async () => {
    if (!liveRun) return;
    setSavingBlueprint(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ run: AutonomousProductionRun }>(
        `/api/autobuilder/runs/${liveRun.id}/blueprint`,
        {
          method: 'PUT',
          body: JSON.stringify({
            title: liveRun.title,
            moralLesson: liveRun.creativeStrategy.moralLesson,
            sceneDirectives: liveRun.sceneDirectives,
          }),
        }
      );
      setLiveRun(res.run);
      setNoticeMsg('Saved Mode B edits to Storyboard, Dialogue Turns, and Camera Shots.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save storyboard blueprint');
    } finally {
      setSavingBlueprint(false);
    }
  };

  const missingTools = preflight?.missingTools || [];
  const missingSkills = preflight?.missingSkills || [];

  return (
    <div className="space-y-5">
      {/* HEADER BAR */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg ws-accent-bg text-slate-950 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight">Auto Builder · Autonomous AI Video Production Director</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              12 specialized AI agents: creative direction, screenplay, Nepali/English dialogue, 18-shot cinematography, reusable 2D/IK rigs, lip-sync audio, SFX mixing, FFmpeg export, and QC repair.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => void loadPreflight()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-[#111317] whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingPreflight ? 'animate-spin' : ''}`} />
            Recheck Tools &amp; Skills
          </button>
          <div className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
            AI Brain: {preflight?.aiBrainStatus.activeProviderName || 'Probing...'}
          </div>
        </div>
      </div>

      {/* MISSING TOOL & SKILL PREFLIGHT INSPECTOR */}
      {(missingTools.length > 0 || missingSkills.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {missingTools.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-500">
                  <Wrench className="w-4 h-4 shrink-0" />
                  Missing Production Tool(s) Detected ({missingTools.length})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void (async () => {
                      for (const t of missingTools) await handleInstallTool(t.id);
                    })();
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-500 text-slate-950 whitespace-nowrap"
                >
                  Install All Missing Tools
                </button>
              </div>
              <div className="space-y-2">
                {missingTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold flex items-center gap-2">
                        <span>{tool.name}</span>
                        <span className="text-[10px] font-mono uppercase text-amber-500">
                          {tool.requirement}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{tool.reason}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">Fallback: {tool.fallbackNote}</div>
                    </div>
                    <button
                      type="button"
                      disabled={installingId === tool.id}
                      onClick={() => void handleInstallTool(tool.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold ws-accent-bg text-slate-950 whitespace-nowrap shrink-0"
                    >
                      {installingId === tool.id ? 'Installing...' : 'Install Tool'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {missingSkills.length > 0 && (
            <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/5 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-cyan-500">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  Missing Production Skill(s) — Install Skill Recommended ({missingSkills.length})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void (async () => {
                      for (const sk of missingSkills) await handleInstallSkill(sk.id);
                    })();
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
                >
                  Install All Skills
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                These declarative AI director skills are not installed yet. Would you like to install them now for full 18-shot cinematography and QC repair rules?
              </p>
              <div className="space-y-2">
                {missingSkills.map((skill) => (
                  <div
                    key={skill.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold">{skill.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{skill.reason}</div>
                    </div>
                    <button
                      type="button"
                      disabled={installingId === skill.id}
                      onClick={() => void handleInstallSkill(skill.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500 text-slate-950 whitespace-nowrap shrink-0"
                    >
                      {installingId === skill.id ? 'Installing...' : 'Install Skill'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* EXPLICIT INTERACTIVE SKILL INSTALL MODAL WHEN USER TRIGGERS BUILD WITH MISSING SKILLS */}
      {askInstallModalOpen && preflight && (
        <div className="rounded-xl border-2 border-cyan-500 bg-white dark:bg-[#181B22] p-5 space-y-3 shadow-lg">
          <div className="flex items-center gap-2 text-sm font-bold text-cyan-500">
            <AlertTriangle className="w-4 h-4" />
            Missing Skills Detected — Install Before Starting Autonomous Production?
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Auto Builder detected missing skill packs ({missingSkills.map((s) => s.name).join(', ')}){missingTools.length > 0 ? ` and ${missingTools.length} optional tool(s)` : ''}. Installing skills activates complete 12-Principles Animation &amp; QC validation.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleInstallAllMissing()}
              className="px-4 py-2 rounded-lg text-xs font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
            >
              Install Missing Skills &amp; Tools Now
            </button>
            <button
              type="button"
              onClick={() => {
                setSkillsPromptDismissed(true);
                void startProductionRun(true);
              }}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 whitespace-nowrap"
            >
              Continue with Built-in Fallback
            </button>
            <button
              type="button"
              onClick={() => setAskInstallModalOpen(false)}
              className="px-3 py-2 rounded-lg text-xs text-slate-500 hover:underline whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {noticeMsg && (
        <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-500 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-500 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STUDIO BRIEF & EXECUTION GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* LEFT COLUMN: SIMPLE SINGLE-INPUT PRODUCTION BRIEF */}
        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold">1. Single-Input Story Brief</h3>
            <div className="flex gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => setProductionMode('full_auto')}
                className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
                  productionMode === 'full_auto' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                }`}
              >
                Mode A: Full Auto
              </button>
              <button
                type="button"
                onClick={() => setProductionMode('pro_control')}
                className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
                  productionMode === 'pro_control' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                }`}
              >
                Mode B: Pro Control
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-[11px]">
            {(
              [
                { id: 'title', label: 'Story Title' },
                { id: 'idea', label: 'Short Idea' },
                { id: 'complete_story', label: 'Complete Story' },
                { id: 'prompt', label: 'AI Prompt' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setInputMode(m.id)}
                className={`py-1.5 px-2 rounded-lg border text-center whitespace-nowrap ${
                  inputMode === m.id
                    ? 'ws-accent-border ws-accent-soft font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Story Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Muna & The Brave River Lantern"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
              />
            </div>

            <div>
              <label className="block text-slate-500 mb-1">
                {inputMode === 'complete_story'
                  ? 'Complete Story / Script (Preserved by Story Writer)'
                  : 'Story Idea / Natural-Language Prompt'}
              </label>
              <textarea
                rows={4}
                value={storyInput}
                onChange={(e) => setStoryInput(e.target.value)}
                placeholder="Enter a short idea, natural-language prompt, or complete Nepali/English story..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Language</label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as typeof preferredLanguage)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="bilingual">Nepali + English (Bilingual)</option>
                  <option value="nepali">Nepali (नेपाली)</option>
                  <option value="english">English</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Format &amp; Aspect</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="both">Both 16:9 &amp; 9:16 MP4</option>
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Vertical Shorts</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Resolution Preset</label>
                <select
                  value={qualityPreset}
                  onChange={(e) => setQualityPreset(e.target.value as typeof qualityPreset)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  <option value="1080p">1080p Full HD (1920x1080 / 1080x1920)</option>
                  <option value="720p">720p Balanced</option>
                  <option value="preview_480p">480p Fast Preview</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Export Format Preset</label>
                <select
                  value={exportFormatPreset}
                  onChange={(e) => {
                    const nextId = e.target.value as VideoExportPresetId;
                    setExportFormatPreset(nextId);
                    const spec = VIDEO_EXPORT_PRESETS.find((p) => p.id === nextId);
                    if (spec) {
                      if (spec.id !== 'preview_fast') setAspectRatio(spec.aspectRatio);
                      setQualityPreset(
                        spec.id === 'social_reels_9x16'
                          ? '1080p'
                          : spec.id === 'preview_fast'
                            ? 'preview_480p'
                            : spec.id === 'standard_hd'
                              ? '720p'
                              : '1080p'
                      );
                    }
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                >
                  {VIDEO_EXPORT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Target Duration (sec)</label>
                <input
                  type="number"
                  min={12}
                  max={180}
                  value={targetDurationSec}
                  onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Animation Rig Style</label>
              <select
                value={animationStyle}
                onChange={(e) => setAnimationStyle(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
              >
                <option value="2D Reusable Puppet Rig">2D Layered Cartoon Puppet Rigs (Recommended)</option>
                <option value="Stickman Pro (2-Bone IK + Smears)">Stickman Pro (2-Bone IK + Squash/Stretch)</option>
              </select>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowWatermarkPanel((v) => !v)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] flex items-center justify-between gap-2 text-left hover:border-cyan-500/60"
              >
                <span className="font-medium">Export Brand Watermark &amp; Logo Badge</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {watermarkConfig.enabled
                    ? `${watermarkConfig.logoMode === 'custom_image' ? 'Custom Logo' : watermarkConfig.badgeText} · ${Math.round(watermarkConfig.opacity * 100)}%`
                    : 'Disabled · Configure'}
                </span>
              </button>
              {showWatermarkPanel && (
                <div className="mt-3">
                  <WatermarkSettingsPanel
                    value={watermarkConfig}
                    aspectRatio={aspectRatio}
                    onChange={setWatermarkConfig}
                    title="Auto Builder MP4 Watermark"
                    subtitle="Applied automatically to exported 16:9 and 9:16 deliverables."
                  />
                </div>
              )}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-mono tabular-nums text-slate-500">
              Guardrails: {telemetry.targetProfile.gpu} · Cap {formatMb(settings.gpuVramLimitMb)}
            </div>
            <button
              type="button"
              disabled={starting || liveRun?.status === 'running'}
              onClick={() => void startProductionRun(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
            >
              <Clapperboard className="w-4 h-4" />
              {starting
                ? 'Starting 12-Agent Studio...'
                : productionMode === 'full_auto'
                  ? 'Run Autonomous Production'
                  : 'Generate Blueprint & Pause for Review'}
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: LIVE PRODUCTION DASHBOARD */}
        <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold truncate">
                  {liveRun ? liveRun.title : '2. Autonomous Production Dashboard'}
                </h3>
                {liveRun && (
                  <span className="text-[11px] font-mono uppercase text-cyan-500 whitespace-nowrap">
                    [{liveRun.status}]
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                {liveRun ? liveRun.currentTask : 'Launch an autonomous run on the left or select a saved production below.'}
              </div>
            </div>

            {runs.length > 0 && (
              <select
                value={liveRun?.id || ''}
                onChange={(e) => {
                  const found = runs.find((r) => r.id === e.target.value) || null;
                  setActiveRunId(found?.id || null);
                  setLiveRun(found);
                }}
                aria-label="Select Saved Autonomous Run"
                className="max-w-[230px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs truncate"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.status} · {r.progressPct}%)
                  </option>
                ))}
              </select>
            )}
          </div>

          {liveRun ? (
            <>
              {/* PROGRESS, TELEMETRY & CONTROLS */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-mono tabular-nums">
                    Progress: <span className="font-bold">{liveRun.progressPct}%</span> · Active:{' '}
                    <span className="ws-accent-text">{liveRun.currentAgent}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-slate-500">
                    <Cpu className="w-3.5 h-3.5" />
                    RAM Free {formatMb(telemetry.ramAvailableMb)} · ETA {liveRun.etaSeconds}s
                  </div>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-[#111317] overflow-hidden border border-slate-200 dark:border-slate-800">
                  <div
                    className="h-full ws-accent-bg transition-all duration-300"
                    style={{ width: `${Math.max(3, liveRun.progressPct)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    {liveRun.status === 'running' && (
                      <button
                        type="button"
                        onClick={() => void handleControl('pause')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-500 text-xs font-medium whitespace-nowrap"
                      >
                        <Pause className="w-3.5 h-3.5" /> Pause Safely
                      </button>
                    )}
                    {(liveRun.status === 'paused' || liveRun.status === 'failed') && (
                      <button
                        type="button"
                        onClick={() => void handleControl('resume')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" /> Resume Production
                      </button>
                    )}
                    {(liveRun.status === 'failed' || liveRun.status === 'cancelled') && (
                      <button
                        type="button"
                        onClick={() => void handleControl('retry')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-500 text-xs font-medium whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Retry
                      </button>
                    )}
                    {(liveRun.status === 'running' || liveRun.status === 'paused') && (
                      <button
                        type="button"
                        onClick={() => void handleControl('cancel')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-500 text-xs font-medium whitespace-nowrap"
                      >
                        <Square className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                    {liveRun.projectId && onOpenProjectInStudio && (
                      <button
                        type="button"
                        onClick={() => onOpenProjectInStudio(liveRun.projectId!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
                      >
                        <Film className="w-3.5 h-3.5" /> Open in Video Studio
                      </button>
                    )}
                  </div>

                  {/* SUB-VIEW TABS */}
                  <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-[11px]">
                    {(
                      [
                        { id: 'overview', label: '14 Stages & Logs' },
                        { id: 'storyboard', label: 'Pro Control / Storyboard' },
                        { id: 'qc', label: 'Agent 12 QC' },
                        { id: 'deliverables', label: 'Videos & Exports' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSubTab(t.id)}
                        className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
                          subTab === t.id ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* SUB-TAB 1: 14 STAGES & AGENT LOGS */}
              {subTab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] p-3 max-h-72 overflow-y-auto space-y-1.5">
                    <div className="font-semibold text-[11px] text-slate-500 uppercase tracking-wide mb-1">
                      Production Pipeline Stages
                    </div>
                    {liveRun.stages.map((st, idx) => (
                      <div
                        key={st.id}
                        className="flex items-start justify-between gap-2 py-1 border-b border-slate-200/60 dark:border-slate-800/60 last:border-0"
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            <span className="font-mono text-slate-400 mr-1.5">{String(idx + 1).padStart(2, '0')}</span>
                            {st.label}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{st.agentName} · {st.summary}</div>
                        </div>
                        <span
                          className={`font-mono text-[10px] uppercase shrink-0 ${
                            st.status === 'completed'
                              ? 'text-emerald-500'
                              : st.status === 'running'
                                ? 'text-cyan-500'
                                : st.status === 'failed'
                                  ? 'text-rose-500'
                                  : 'text-slate-400'
                          }`}
                        >
                          {st.status}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] p-3 max-h-72 overflow-y-auto space-y-1.5">
                    <div className="font-semibold text-[11px] text-slate-500 uppercase tracking-wide mb-1">
                      Live Agent Director Decisions
                    </div>
                    {liveRun.agentLogs.slice().reverse().map((log, idx) => (
                      <div key={idx} className="text-[11px] pb-1.5 border-b border-slate-200/50 dark:border-slate-800/50 last:border-0">
                        <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                          <span className={log.level === 'repair' ? 'text-amber-500 font-semibold' : log.level === 'error' ? 'text-rose-500' : 'text-cyan-500'}>
                            {log.agent}
                          </span>
                          <span>{log.timestamp.slice(11, 19)}</span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 mt-0.5">{log.message}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SUB-TAB 2: MODE B PROFESSIONAL CONTROL STORYBOARD & DIALOGUE EDITOR */}
              {subTab === 'storyboard' && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-slate-500">
                      Edit camera shots, speaker-attributed dialogues, and scene titles, then click Save &amp; Resume/Render.
                    </div>
                    <button
                      type="button"
                      disabled={savingBlueprint}
                      onClick={() => void handleSaveBlueprint()}
                      className="px-3.5 py-1.5 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap"
                    >
                      {savingBlueprint ? 'Saving...' : 'Save Blueprint Edits'}
                    </button>
                  </div>

                  <div className="max-h-80 overflow-y-auto space-y-3 pr-1">
                    {liveRun.sceneDirectives.map((dir, sIdx) => (
                      <div
                        key={dir.sceneId}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input
                            value={dir.title}
                            onChange={(e) => {
                              const next = liveRun.sceneDirectives.map((d, idx) =>
                                idx === sIdx ? { ...d, title: e.target.value } : d
                              );
                              setLiveRun({ ...liveRun, sceneDirectives: next });
                            }}
                            className="font-semibold bg-transparent border-b border-slate-700 focus:outline-none flex-1 min-w-[180px]"
                          />
                          <div className="flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5 text-cyan-500" />
                            <select
                              value={dir.cinematography.shotType}
                              onChange={(e) => {
                                const next = liveRun.sceneDirectives.map((d, idx) =>
                                  idx === sIdx
                                    ? {
                                        ...d,
                                        cinematography: { ...d.cinematography, shotType: e.target.value as CameraShotKind },
                                      }
                                    : d
                                );
                                setLiveRun({ ...liveRun, sceneDirectives: next });
                              }}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#181B22] text-[11px]"
                            >
                              {CAMERA_SHOT_OPTIONS.map((shot) => (
                                <option key={shot} value={shot}>
                                  {shot}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="text-[11px] text-slate-500">
                          Principles: {dir.animationPrinciples.join(', ')} · Music: {dir.soundPlan.musicMood} · SFX: {dir.soundPlan.sfxCues.map((c) => c.label).join(', ') || 'Ambience'}
                        </div>

                        <div className="space-y-1.5">
                          {dir.dialogueTurns.map((turn, tIdx) => (
                            <div key={turn.id} className="grid grid-cols-12 gap-2 items-center">
                              <div className="col-span-4 text-[11px] font-medium truncate">
                                {turn.characterName} ({turn.emotionalTone})
                              </div>
                              <input
                                value={turn.text}
                                onChange={(e) => {
                                  const next = liveRun.sceneDirectives.map((d, idx) =>
                                    idx === sIdx
                                      ? {
                                          ...d,
                                          dialogueTurns: d.dialogueTurns.map((tr, j) =>
                                            j === tIdx ? { ...tr, text: e.target.value } : tr
                                          ),
                                        }
                                      : d
                                  );
                                  setLiveRun({ ...liveRun, sceneDirectives: next });
                                }}
                                className="col-span-8 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#181B22] text-[11px]"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SUB-TAB 3: AGENT 12 QUALITY CONTROL REPORT */}
              {subTab === 'qc' && (
                <div className="space-y-3 text-xs">
                  {liveRun.qcReport ? (
                    <>
                      <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-2 font-semibold">
                          <ShieldCheck className={`w-4 h-4 ${liveRun.qcReport.passed ? 'text-emerald-500' : 'text-amber-500'}`} />
                          <span>
                            Agent 12 Quality Inspection: {liveRun.qcReport.passed ? 'VERIFIED PASS' : 'WARNINGS DETECTED'} ({liveRun.qcReport.scorePct}%)
                          </span>
                        </div>
                        {liveRun.qcReport.audioStats && (
                          <span className="font-mono tabular-nums text-[11px] text-slate-500">
                            Peak {liveRun.qcReport.audioStats.peakLevel} · RMS {liveRun.qcReport.audioStats.rmsDb} dB
                          </span>
                        )}
                      </div>
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {liveRun.qcReport.checks.map((chk, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2"
                          >
                            <div>
                              <div className="font-medium">{chk.name}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">{chk.details}</div>
                            </div>
                            <span className={`font-mono text-[10px] uppercase shrink-0 ${chk.passed ? 'text-emerald-500' : 'text-rose-500'}`}>
                              {chk.passed ? 'PASS' : 'FAIL'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="p-6 text-center text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                      Agent 12 Quality Control inspection executes automatically after video assembly.
                    </div>
                  )}
                </div>
              )}

              {/* SUB-TAB 4: FINAL ANIMATED VIDEOS & PRODUCTION DELIVERABLES */}
              {subTab === 'deliverables' && (
                <div className="space-y-4 text-xs">
                  {(liveRun.deliverables.video16x9Url || liveRun.deliverables.video9x16Url) ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {liveRun.deliverables.video16x9Url && (
                        <div className="space-y-1.5">
                          <div className="font-medium text-slate-500">16:9 Landscape Animated MP4</div>
                          <video
                            key={liveRun.deliverables.video16x9Url}
                            src={liveRun.deliverables.video16x9Url}
                            controls
                            className="w-full max-h-52 rounded-lg bg-black border border-slate-800"
                          />
                        </div>
                      )}
                      {liveRun.deliverables.video9x16Url && (
                        <div className="space-y-1.5">
                          <div className="font-medium text-slate-500">9:16 Vertical Animated MP4</div>
                          <video
                            key={liveRun.deliverables.video9x16Url}
                            src={liveRun.deliverables.video9x16Url}
                            controls
                            className="w-full max-h-52 rounded-lg bg-black border border-slate-800"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-slate-500 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                      Exported MP4 previews appear here once Scene Rendering completes.
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {liveRun.deliverables.video16x9Url && (
                      <a href={liveRun.deliverables.video16x9Url} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold whitespace-nowrap">
                        <Download className="w-3.5 h-3.5" /> 16:9 MP4
                      </a>
                    )}
                    {liveRun.deliverables.video9x16Url && (
                      <a href={liveRun.deliverables.video9x16Url} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold whitespace-nowrap">
                        <Download className="w-3.5 h-3.5" /> 9:16 MP4
                      </a>
                    )}
                    {liveRun.deliverables.srtUrl && (
                      <a href={liveRun.deliverables.srtUrl} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap">
                        <Subtitles className="w-3.5 h-3.5" /> Subtitles (.srt)
                      </a>
                    )}
                    {liveRun.deliverables.scriptJsonUrl && (
                      <a href={liveRun.deliverables.scriptJsonUrl} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap">
                        <FileJson className="w-3.5 h-3.5" /> Story Script
                      </a>
                    )}
                    {liveRun.deliverables.dialogueSheetUrl && (
                      <a href={liveRun.deliverables.dialogueSheetUrl} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap">
                        <FileJson className="w-3.5 h-3.5" /> Dialogue Sheet
                      </a>
                    )}
                    {liveRun.deliverables.storyboardJsonUrl && (
                      <a href={liveRun.deliverables.storyboardJsonUrl} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap">
                        <FileJson className="w-3.5 h-3.5" /> Storyboard
                      </a>
                    )}
                    {liveRun.deliverables.productionReportUrl && (
                      <a href={liveRun.deliverables.productionReportUrl} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap">
                        <FileJson className="w-3.5 h-3.5" /> QC Report
                      </a>
                    )}
                    {liveRun.deliverables.assetManifestUrl && (
                      <a href={liveRun.deliverables.assetManifestUrl} download className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap">
                        <FileJson className="w-3.5 h-3.5" /> Asset Manifest
                      </a>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl space-y-2">
              <div className="font-semibold text-slate-400">Ready for Autonomous Video Production</div>
              <p>
                Enter any story title, idea, or complete story on the left, review missing tools/skills above, and launch the 12-agent pipeline.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
