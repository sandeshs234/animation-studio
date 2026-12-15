import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Globe,
  Layers,
  Mic,
  Music,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  AssetRecord,
  CharacterRig,
  OnlineAudioCandidate,
  SoundEffectItem,
  StudioProject,
  StudioScene,
  TtsSynthesisResult,
  VoiceProfile,
} from '../types/workstation';
import { PuppetPreview } from './PuppetPreview';
import { AnimatorStageCanvas } from './AnimatorStageCanvas';
import { LiveTranslationPanel } from './LiveTranslationPanel';

interface AnimationWorkspaceProps {
  characters: CharacterRig[];
  voices: VoiceProfile[];
  assets?: AssetRecord[];
  activeProject?: StudioProject | null;
  mode?: 'factory' | 'workspace';
  focusCharacterId?: string | null;
  onSaveCharacter: (c: Partial<CharacterRig>) => Promise<void>;
  onRefresh?: () => Promise<void>;
}

const VIEW_LABELS: Array<{ key: keyof CharacterRig['views']; label: string }> = [
  { key: 'front', label: 'Front View' },
  { key: 'threeQuarter', label: '3/4 View' },
  { key: 'side', label: 'Side View (Walk/Run)' },
  { key: 'back', label: 'Back View' },
  { key: 'closeUp', label: 'Close-Up Portrait' },
  { key: 'expressionSheet', label: 'Expression Sheet' },
];

export const AnimationWorkspaceView: React.FC<AnimationWorkspaceProps> = ({
  characters,
  voices,
  assets = [],
  activeProject = null,
  mode = 'workspace',
  focusCharacterId = null,
  onSaveCharacter,
  onRefresh,
}) => {
  const [selected, setSelected] = useState<CharacterRig>(
    () => characters.find((c) => c.id === focusCharacterId) || characters[0]
  );
  const [workbenchTab, setWorkbenchTab] = useState<'ik_stage' | 'puppet_test'>(() =>
    mode === 'workspace' || (characters.find((c) => c.id === focusCharacterId) || characters[0])?.species === 'stickman'
      ? 'ik_stage'
      : 'puppet_test'
  );
  const [action, setAction] = useState<StudioScene['action']>('wave');
  const [expression, setExpression] = useState<StudioScene['expression']>('happy');
  const [viseme, setViseme] = useState<'REST' | 'A' | 'E' | 'I' | 'O' | 'U' | 'M'>('A');
  const [showNew, setShowNew] = useState(false);
  const [savingReadiness, setSavingReadiness] = useState(false);

  const [newName, setNewName] = useState('');
  const [newSpecies, setNewSpecies] = useState<CharacterRig['species']>('human');
  const [newOutfit, setNewOutfit] = useState('Bright blue Nepali dhaka vest');
  const [newPersonality, setNewPersonality] = useState('Curious, cheerful, polite');
  const [newAge, setNewAge] = useState('8 years old');
  const [newPrimary, setNewPrimary] = useState('#06B6D4');
  const [newVoice, setNewVoice] = useState(voices[0]?.id || 'voice-ne-muna');

  useEffect(() => {
    if (focusCharacterId) {
      const focused = characters.find((c) => c.id === focusCharacterId);
      if (focused) {
        setSelected(focused);
        return;
      }
    }
    if (selected) {
      const updated = characters.find((c) => c.id === selected.id);
      if (updated) setSelected(updated);
    } else if (characters[0]) {
      setSelected(characters[0]);
    }
  }, [characters, selected, focusCharacterId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const isStickman = newSpecies === 'stickman';
    await onSaveCharacter({
      name: newName,
      species: newSpecies,
      rigStyle: isStickman ? 'stickman_pro' : 'puppet_2d',
      ageAppearance: newAge,
      personality: newPersonality,
      outfit: isStickman ? 'Articulated Stickman Pro vector skeleton' : newOutfit,
      voiceId: newVoice,
      palette: {
        primary: newPrimary,
        secondary: isStickman ? '#F43F5E' : '#F59E0B',
        skinOrFur: isStickman ? newPrimary : newSpecies === 'animal' ? '#92400E' : '#E8B89A',
        accent: '#06B6D4',
      },
    });
    setShowNew(false);
    setNewName('');
  };

  const handleRecalculate = async (patch: Partial<CharacterRig>) => {
    if (!selected) return;
    setSavingReadiness(true);
    try {
      const res = await apiRequest<{ character: CharacterRig }>(
        `/api/characters/${selected.id}/recalculate`,
        {
          method: 'POST',
          body: JSON.stringify(patch),
        }
      );
      setSelected(res.character);
      await onSaveCharacter(res.character);
    } finally {
      setSavingReadiness(false);
    }
  };

  const toggleView = async (key: keyof CharacterRig['views']) => {
    if (!selected) return;
    const nextViews = { ...selected.views, [key]: !selected.views[key] };
    await handleRecalculate({ views: nextViews });
  };

  const toggleAssetLink = async (assetId: string) => {
    if (!selected) return;
    const exists = selected.assetIds.includes(assetId);
    const nextIds = exists
      ? selected.assetIds.filter((id) => id !== assetId)
      : [...selected.assetIds, assetId];
    await handleRecalculate({ assetIds: nextIds });
  };

  const safeAssets = assets.filter((a) => !a.quarantined && (a.category === 'character' || a.category === 'animal' || a.category === 'prop'));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Character Factory List */}
      <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">
              {mode === 'factory' ? 'Character Factory & Preparation' : 'Animation Workspace & Puppet Rigs'}
            </h2>
            <div className="text-[11px] text-slate-500">
              {mode === 'factory'
                ? 'Prepare body layers, views, expressions, and readiness checks'
                : 'Test actions, visemes, and reusable 2D puppet rigs'}
            </div>
          </div>
          <button
            onClick={() => setShowNew((s) => !s)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> New Character
          </button>
        </div>

        {showNew && (
          <form onSubmit={handleCreate} className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Character Name" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
            <div className="grid grid-cols-2 gap-2">
              <select value={newSpecies} onChange={(e) => setNewSpecies(e.target.value as CharacterRig['species'])} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent">
                <option value="stickman">Stickman Pro (2-Bone IK)</option>
                <option value="human">Human Puppet 2D</option>
                <option value="animal">Animal</option>
                <option value="bird">Bird</option>
              </select>
              <input value={newAge} onChange={(e) => setNewAge(e.target.value)} placeholder="Age look" className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
            </div>
            <input value={newPersonality} onChange={(e) => setNewPersonality(e.target.value)} placeholder="Personality traits" className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
            <div className="flex items-center gap-2">
              <input value={newOutfit} onChange={(e) => setNewOutfit(e.target.value)} placeholder="Outfit description" className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent" />
              <input type="color" value={newPrimary} onChange={(e) => setNewPrimary(e.target.value)} className="w-10 h-8 rounded cursor-pointer" />
            </div>
            <select value={newVoice} onChange={(e) => setNewVoice(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent">
              {voices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <button type="submit" className="w-full py-1.5 rounded font-semibold ws-accent-bg text-slate-950">Create Character Rig</button>
          </form>
        )}

        <div className="space-y-2">
          {characters.map((c) => (
            <button
              key={c.id}
              onClick={() => setSelected(c)}
              className={`w-full text-left p-3 rounded-lg border transition-colors ${
                selected?.id === c.id
                  ? 'ws-accent-border ws-accent-soft'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#111317]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{c.name}</span>
                <span className={`text-[11px] font-mono tabular-nums inline-flex items-center gap-1 ${c.readiness.overallPct >= 75 ? 'text-emerald-500' : 'text-amber-400'}`}>
                  {c.readiness.overallPct}% ready
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{c.species} · {c.ageAppearance} · Scale {c.heightScale}x</div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">{c.outfit}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Character Profile, Readiness Checklist & Puppet Testbench */}
      <div className="lg:col-span-8 space-y-5">
        {selected && (
          <>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold">{selected.name}</h3>
                    <span className="text-[11px] font-mono text-slate-500">ID: {selected.id}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{selected.identityNotes}</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    {Object.values(selected.palette).map((hex, i) => (
                      <span key={i} title={hex} className="w-5 h-5 rounded border border-white/20" style={{ backgroundColor: hex }} />
                    ))}
                  </div>
                  <button
                    disabled={savingReadiness}
                    onClick={() => handleRecalculate({})}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${savingReadiness ? 'animate-spin' : ''}`} />
                    Check Readiness
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs w-fit">
                <button
                  type="button"
                  onClick={() => setWorkbenchTab('ik_stage')}
                  className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                    workbenchTab === 'ik_stage' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                  }`}
                >
                  2D &amp; Stickman Keyframe Stage (IK + Onion Skin)
                </button>
                <button
                  type="button"
                  onClick={() => setWorkbenchTab('puppet_test')}
                  className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap ${
                    workbenchTab === 'puppet_test' ? 'ws-accent-bg text-slate-950 font-semibold' : 'text-slate-500'
                  }`}
                >
                  Puppet Action &amp; Mouth Viseme Tester
                </button>
              </div>

              {workbenchTab === 'ik_stage' ? (
                <AnimatorStageCanvas
                  character={selected}
                  activeProject={activeProject}
                  activeScene={activeProject?.scenes[0] || null}
                  onSaveCharacter={onSaveCharacter}
                  onSaveSceneAnimation={async (projectId, sceneId, payload) => {
                    await apiRequest(`/api/studio/projects/${projectId}/scenes/${sceneId}/animation`, {
                      method: 'PUT',
                      body: JSON.stringify(payload),
                    });
                    await onRefresh?.();
                  }}
                />
              ) : (
                <PuppetPreview
                  character={selected}
                  action={action}
                  expression={expression}
                  viseme={viseme}
                  playing={true}
                />
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block mb-1 text-slate-500">Test Body Action</label>
                  <div className="flex flex-wrap gap-1">
                    {(['talk', 'walk', 'run', 'jump', 'wave', 'sit', 'dance', 'turn'] as const).map((a) => (
                      <button
                        key={a}
                        onClick={() => setAction(a)}
                        className={`px-2 py-1 rounded border capitalize ${
                          action === a ? 'ws-accent-bg text-slate-950 font-semibold border-transparent' : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block mb-1 text-slate-500">Test Mouth Viseme</label>
                  <div className="flex flex-wrap gap-1">
                    {(['REST', 'A', 'E', 'I', 'O', 'U', 'M'] as const).map((v) => (
                      <button
                        key={v}
                        onClick={() => setViseme(v)}
                        className={`px-2 py-1 rounded border font-mono ${
                          viseme === v ? 'ws-accent-bg text-slate-950 font-semibold border-transparent' : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block mb-1 text-slate-500">Test Expression</label>
                  <div className="flex flex-wrap gap-1">
                    {(['happy', 'curious', 'surprised', 'calm', 'excited'] as const).map((ex) => (
                      <button
                        key={ex}
                        onClick={() => setExpression(ex)}
                        className={`px-2 py-1 rounded border capitalize ${
                          expression === ex ? 'ws-accent-bg text-slate-950 font-semibold border-transparent' : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Structured Character Sheet & Animation Readiness Diagnostics */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <Layers className="w-4 h-4 ws-accent-text" /> Character Sheet &amp; Views
                </h4>
                <div className="grid grid-cols-2 gap-2 text-slate-400">
                  <div><span className="text-slate-500">Age:</span> {selected.ageAppearance}</div>
                  <div><span className="text-slate-500">Scale:</span> <span className="font-mono">{selected.heightScale}x</span></div>
                  <div className="col-span-2"><span className="text-slate-500">Personality:</span> {selected.personality}</div>
                  <div className="col-span-2"><span className="text-slate-500">Proportions:</span> {selected.proportions}</div>
                  <div className="col-span-2"><span className="text-slate-500">Hair/Accessories:</span> {selected.hairStyle} · {selected.accessories.join(', ') || 'None'}</div>
                  <div className="col-span-2"><span className="text-slate-500">Speaking style:</span> {selected.speakingStyle}</div>
                </div>

                <div>
                  <div className="font-medium mb-1.5 text-slate-400">Prepared Angle Views (click to verify/toggle)</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {VIEW_LABELS.map((v) => {
                      const ok = selected.views[v.key];
                      return (
                        <button
                          key={v.key}
                          type="button"
                          onClick={() => toggleView(v.key)}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-left ${
                            ok
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                              : 'border-slate-700 text-slate-500'
                          }`}
                        >
                          <span>{v.label}</span>
                          <span>{ok ? 'Ready' : 'Missing'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Animation Readiness Check</h4>
                  <span className="font-mono text-sm font-bold ws-accent-text tabular-nums">
                    {selected.readiness.overallPct}% ({selected.readiness.assetQuality})
                  </span>
                </div>

                <div className="space-y-1.5">
                  {[
                    { label: `Body Layer Separation (${selected.parts.length} parts)`, ok: selected.readiness.layerSeparation },
                    { label: 'Joint Pivot & Rigging Ready', ok: selected.readiness.riggingReady },
                    { label: 'Facial Expressions Sheet Ready', ok: selected.readiness.expressionsReady },
                    { label: 'Mouth Viseme Set (A/E/I/O/U/M)', ok: selected.readiness.mouthVisemesReady },
                    { label: 'Linked Asset License Verified', ok: selected.readiness.licenseVerified },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between py-1 border-b border-slate-200/40 dark:border-slate-800/60">
                      <span>{row.label}</span>
                      {row.ok ? (
                        <span className="text-emerald-500 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Ready</span>
                      ) : (
                        <span className="text-amber-400 inline-flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" /> Needs review</span>
                      )}
                    </div>
                  ))}
                </div>

                {selected.readiness.missingItems.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
                    Missing: {selected.readiness.missingItems.join(', ')}
                  </div>
                )}

                {safeAssets.length > 0 && (
                  <div>
                    <div className="text-slate-500 mb-1">Link Verified Library Vector Assets</div>
                    <div className="flex flex-wrap gap-1.5">
                      {safeAssets.map((a) => {
                        const linked = selected.assetIds.includes(a.id);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => toggleAssetLink(a.id)}
                            className={`px-2 py-1 rounded border text-[11px] ${
                              linked ? 'ws-accent-bg text-slate-950 font-semibold border-transparent' : 'border-slate-700 text-slate-400'
                            }`}
                          >
                            {a.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface VoiceAudioStudioProps {
  voices: VoiceProfile[];
  soundLibrary?: SoundEffectItem[];
  activeProject?: StudioProject | null;
  offlineMode?: boolean;
  onRefresh?: () => Promise<void>;
}

export const VoiceAudioStudioView: React.FC<VoiceAudioStudioProps> = ({
  voices,
  soundLibrary = [],
  activeProject = null,
  offlineMode = false,
  onRefresh,
}) => {
  const [selectedVoice, setSelectedVoice] = useState<VoiceProfile>(voices[0]);
  const [text, setText] = useState(voices[0]?.sampleText || 'नमस्ते साथीहरू! आज हामी हिमालको सुन्दर कथा सुन्नेछौं।');
  const [emotion, setEmotion] = useState<TtsSynthesisResult['emotion']>('storyteller');
  const [speed, setSpeed] = useState(1.0);
  const [pitchScale, setPitchScale] = useState(1.0);
  const [dialogueVol, setDialogueVol] = useState(85);
  const [ambienceVol, setAmbienceVol] = useState(35);
  const [musicVol, setMusicVol] = useState(25);
  const [speaking, setSpeaking] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [synthResult, setSynthResult] = useState<TtsSynthesisResult | null>(null);
  const [projectTrackUrl, setProjectTrackUrl] = useState<string | null>(null);
  const [projectTrackInfo, setProjectTrackInfo] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [sfxCategory, setSfxCategory] = useState<string>('all');
  const [playingSfxId, setPlayingSfxId] = useState<string | null>(null);

  const [audioSearchQuery, setAudioSearchQuery] = useState('');
  const [audioCandidates, setAudioCandidates] = useState<OnlineAudioCandidate[]>([]);
  const [audioSearching, setAudioSearching] = useState(false);
  const [audioLiveSource, setAudioLiveSource] = useState(false);
  const [fetchingAudioId, setFetchingAudioId] = useState<string | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [savingMix, setSavingMix] = useState(false);

  useEffect(() => {
    if (activeProject?.audioMix) {
      setDialogueVol(activeProject.audioMix.dialoguePct);
      setAmbienceVol(activeProject.audioMix.ambiencePct);
      setMusicVol(activeProject.audioMix.musicPct);
    }
  }, [activeProject?.id, activeProject?.audioMix?.dialoguePct, activeProject?.audioMix?.ambiencePct, activeProject?.audioMix?.musicPct]);

  const handleSaveAudioMix = async () => {
    if (!activeProject) return;
    setSavingMix(true);
    setTtsError(null);
    setAudioNotice(null);
    try {
      await apiRequest(`/api/studio/projects/${activeProject.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          audioMix: {
            dialoguePct: dialogueVol,
            ambiencePct: ambienceVol,
            musicPct: musicVol,
          },
          revisionSummary: `Updated audio mix (${dialogueVol}% dialogue / ${ambienceVol}% ambience / ${musicVol}% music)`,
        }),
      });
      setAudioNotice(`Saved audio mix levels to "${activeProject.title}" for FFmpeg rendering.`);
      await onRefresh?.();
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Failed to save audio mix');
    } finally {
      setSavingMix(false);
    }
  };

  const previewBrowserVoice = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const availableVoices = window.speechSynthesis.getVoices();
    const preferred =
      selectedVoice.language === 'nepali'
        ? availableVoices.find((v) => v.lang.toLowerCase().startsWith('ne')) ||
          availableVoices.find((v) => v.lang.toLowerCase().startsWith('hi'))
        : availableVoices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (preferred) utter.voice = preferred;
    utter.pitch = selectedVoice.pitch * pitchScale;
    utter.rate = selectedVoice.rate * speed;
    utter.lang = selectedVoice.language === 'nepali' ? 'ne-NP' : 'en-US';
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const synthesizeStudioAudio = async () => {
    setSynthesizing(true);
    setTtsError(null);
    try {
      const res = await apiRequest<TtsSynthesisResult>('/api/voice/synthesize', {
        method: 'POST',
        body: JSON.stringify({
          text,
          voiceId: selectedVoice.id,
          emotion,
          speed,
          pitchScale,
        }),
      });
      setSynthResult(res);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Nepali TTS synthesis failed');
    } finally {
      setSynthesizing(false);
    }
  };

  const renderProjectVoiceTrack = async () => {
    if (!activeProject) return;
    setSynthesizing(true);
    setTtsError(null);
    try {
      const res = await apiRequest<{ audioUrl: string; durationSec: number; sceneCount: number }>(
        '/api/voice/project-track',
        {
          method: 'POST',
          body: JSON.stringify({ projectId: activeProject.id }),
        }
      );
      setProjectTrackUrl(`${res.audioUrl}?t=${Date.now()}`);
      setProjectTrackInfo(`Synthesized full narration WAV for "${activeProject.title}" (${res.sceneCount} scenes · ${res.durationSec}s).`);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Failed to build project narration track');
    } finally {
      setSynthesizing(false);
    }
  };

  const previewSfx = (sfx: SoundEffectItem) => {
    setPlayingSfxId(sfx.id);
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = sfx.category === 'birds' || sfx.category === 'school' ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(sfx.frequencyHz, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.45);
      }
    } catch {
      // Ignore audio context restriction in headless browser
    }
    setTimeout(() => setPlayingSfxId(null), 500);
  };

  const filteredSfx = soundLibrary.filter((s) => sfxCategory === 'all' || s.category === sfxCategory);

  const handleOnlineAudioSearch = async (overrideQ?: string) => {
    setAudioSearching(true);
    setTtsError(null);
    setAudioNotice(null);
    const q = (overrideQ ?? audioSearchQuery).trim();
    if (overrideQ !== undefined) setAudioSearchQuery(overrideQ);
    try {
      const res = await apiRequest<{ liveSource: boolean; candidates: OnlineAudioCandidate[] }>(
        `/api/audio/online-search?q=${encodeURIComponent(q)}`
      );
      setAudioLiveSource(res.liveSource);
      setAudioCandidates(res.candidates);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Online audio search failed');
    } finally {
      setAudioSearching(false);
    }
  };

  const handleFetchOnlineAudio = async (cand: OnlineAudioCandidate) => {
    setFetchingAudioId(cand.id);
    setTtsError(null);
    setAudioNotice(null);
    try {
      const res = await apiRequest<{ sound: SoundEffectItem }>('/api/audio/fetch-online', {
        method: 'POST',
        body: JSON.stringify({ candidate: cand }),
      });
      setAudioNotice(`Saved playable track "${res.sound.name}" to your Local Sound Library.`);
      await onRefresh?.();
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Failed to store audio track');
    } finally {
      setFetchingAudioId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Nepali &amp; English Voice Library ({voices.length})</h2>
            <span className="text-[11px] font-mono text-cyan-500">Devanagari + EN</span>
          </div>
          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {voices.map((v) => (
              <button
                key={v.id}
                onClick={() => { setSelectedVoice(v); setText(v.sampleText); }}
                className={`w-full text-left p-3 rounded-lg border transition-colors ${
                  selectedVoice.id === v.id
                    ? 'ws-accent-border ws-accent-soft'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#111317]'
                }`}
              >
                <div className="flex items-center justify-between text-sm font-medium">
                  <span>{v.name}</span>
                  <span className="text-xs text-emerald-500">{v.language}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{v.engine} · Pitch {v.pitch} · Rate {v.rate}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Natural Nepali &amp; Bilingual Voiceover TTS Studio</h3>
              <p className="text-xs text-slate-500">Devanagari prosody synthesis, emotion contours, Rhubarb viseme timing, and WAV/MP3 export.</p>
            </div>
            <span className="text-xs text-slate-500 font-mono">{selectedVoice.language === 'nepali' ? 'ne-NP Devanagari' : 'en-US'}</span>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {[
                { label: 'Nepali Opening', val: 'नमस्ते साथीहरू! आज गाउँको पहाडी बाटोमा एउटा अनौठो कथा सुरु हुँदैछ।' },
                { label: 'Moral Wisdom', val: 'सधैं सत्य बोलौं र सानो ठूलो सबैको सहयोग गरौं।' },
                { label: 'Question Reaction', val: 'आहा! त्यहाँ चम्किलो लालटिन कसले राखेको होला?' },
                { label: 'Bilingual Recap', val: 'Kindness and teamwork make our Himalayan village brighter every day!' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setText(preset.val)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500/60"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              style={{ fontFamily: "'Noto Sans Devanagari', 'Inter', sans-serif" }}
              className="w-full p-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500">Expressive Emotion Tone</span>
              <select
                value={emotion}
                onChange={(e) => setEmotion(e.target.value as TtsSynthesisResult['emotion'])}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
              >
                <option value="storyteller">Storyteller (Balanced)</option>
                <option value="warm">Warm &amp; Caring</option>
                <option value="cheerful">Cheerful / Kids</option>
                <option value="calm">Calm &amp; Wise</option>
                <option value="excited">Excited / Surprise</option>
              </select>
            </label>
            <div>
              <div className="flex justify-between mb-1 text-slate-500"><span>Speaking Speed</span><span className="font-mono">{speed.toFixed(2)}x</span></div>
              <input type="range" min={0.75} max={1.35} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="w-full accent-cyan-500" />
            </div>
            <div>
              <div className="flex justify-between mb-1 text-slate-500"><span>Pitch Contour</span><span className="font-mono">{pitchScale.toFixed(2)}x</span></div>
              <input type="range" min={0.8} max={1.25} step={0.05} value={pitchScale} onChange={(e) => setPitchScale(Number(e.target.value))} className="w-full accent-cyan-500" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={synthesizeStudioAudio}
              disabled={synthesizing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {synthesizing ? 'Synthesizing Nepali Speech...' : 'Synthesize Natural Voiceover Audio'}
            </button>
            <button
              onClick={previewBrowserVoice}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
            >
              <Volume2 className="w-3.5 h-3.5" />
              {speaking ? 'Speaking...' : 'Browser Quick Audition'}
            </button>
            {activeProject && (
              <button
                onClick={renderProjectVoiceTrack}
                disabled={synthesizing}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-cyan-500/40 text-cyan-400"
              >
                <Mic className="w-3.5 h-3.5" />
                Render Full Story Audio ({activeProject.scenes.length} Scenes)
              </button>
            )}
          </div>

          {ttsError && (
            <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-400">
              {ttsError}
            </div>
          )}

          {synthResult && (
            <div className="p-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-emerald-400">
                  {synthResult.engineUsed} · {synthResult.durationSec}s ({synthResult.syllableCount} syllables · Scene fit ~{synthResult.recommendedSceneSec}s)
                </span>
                <a
                  href={synthResult.audioUrl}
                  download={synthResult.filename}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/40 text-emerald-300"
                >
                  <Download className="w-3 h-3" /> Download Audio
                </a>
              </div>
              <audio key={synthResult.audioUrl} controls src={synthResult.audioUrl} className="w-full h-9" />
              <div className="text-[11px] text-slate-400">
                <span className="text-slate-500">Devanagari Phonetic Guide:</span>{' '}
                <span className="font-mono text-slate-300">{synthResult.phoneticText}</span>
              </div>
              {synthResult.paceWarning && (
                <div className="text-[11px] text-amber-300">{synthResult.paceWarning}</div>
              )}
            </div>
          )}

          {projectTrackUrl && (
            <div className="p-3.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 space-y-2 text-xs">
              <div className="font-semibold text-cyan-400">{projectTrackInfo}</div>
              <audio key={projectTrackUrl} controls src={projectTrackUrl} className="w-full h-9" />
            </div>
          )}

          {/* Deterministic Waveform Bar Preview */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
              <span>Phoneme Amplitude &amp; Lip-Sync Envelope</span>
              <span className="font-mono">{synthResult ? `${synthResult.visemes.length} viseme cues` : 'Ready'}</span>
            </div>
            <div className="flex items-end gap-1 h-12">
              {Array.from({ length: 36 }).map((_, i) => {
                const code = text.charCodeAt(i % Math.max(1, text.length)) || 50;
                const h = 20 + ((code * (i + 3)) % 78);
                return (
                  <div
                    key={i}
                    className="flex-1 rounded-sm bg-cyan-500/70"
                    style={{ height: `${h}%` }}
                  />
                );
              })}
            </div>
          </div>

          {/* Audio Mix Levels */}
          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="grid grid-cols-3 gap-4">
              <div>
                <div className="flex justify-between mb-1"><span>Dialogue</span><span className="font-mono">{dialogueVol}%</span></div>
                <input type="range" min={0} max={100} value={dialogueVol} onChange={(e) => setDialogueVol(Number(e.target.value))} className="w-full accent-cyan-500" />
              </div>
              <div>
                <div className="flex justify-between mb-1"><span>Ambience</span><span className="font-mono">{ambienceVol}%</span></div>
                <input type="range" min={0} max={100} value={ambienceVol} onChange={(e) => setAmbienceVol(Number(e.target.value))} className="w-full accent-cyan-500" />
              </div>
              <div>
                <div className="flex justify-between mb-1"><span>Music Bed</span><span className="font-mono">{musicVol}%</span></div>
                <input type="range" min={0} max={100} value={musicVol} onChange={(e) => setMusicVol(Number(e.target.value))} className="w-full accent-cyan-500" />
              </div>
            </div>
            {activeProject && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">
                  FFmpeg mix applies these exact dB gain ratios during final MP4 export for &quot;{activeProject.title}&quot;.
                </span>
                <button
                  type="button"
                  disabled={savingMix}
                  onClick={() => void handleSaveAudioMix()}
                  className="px-3 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-400 font-medium whitespace-nowrap"
                >
                  {savingMix ? 'Saving Mix...' : 'Save Audio Mix to Project'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Real-Time Live Speech-to-Speech Translation */}
      <LiveTranslationPanel
        onSendTranslatedText={(translatedText, langCode) => {
          setText(translatedText);
          if (langCode === 'ne') {
            const neVoice = voices.find((v) => v.language === 'nepali');
            if (neVoice) setSelectedVoice(neVoice);
          } else if (langCode === 'en') {
            const enVoice = voices.find((v) => v.language === 'english');
            if (enVoice) setSelectedVoice(enVoice);
          }
          setAudioNotice(`Loaded translated ${langCode.toUpperCase()} speech into Voiceover TTS Studio.`);
        }}
      />

      {/* Organized Local Sound Effects & Ambience Library + Online Audio Discovery */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Music className="w-4 h-4 ws-accent-text" /> Local Sound Effects &amp; Cartoon Music Library
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Categorized cartoon SFX, Himalayan BGM loops, and playable WAV tracks with explicit licensing.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'footsteps', 'birds', 'water', 'wind', 'school', 'laughter', 'ambience'].map((cat) => (
              <button
                key={cat}
                onClick={() => setSfxCategory(cat)}
                className={`px-2.5 py-1 rounded-lg capitalize whitespace-nowrap ${
                  sfxCategory === cat ? 'ws-accent-bg text-slate-950 font-semibold' : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Fetch Online SFX & Cartoon BGM Panel */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold flex items-center gap-1.5">
              <Globe className="w-4 h-4 ws-accent-text" /> Discover Online CC0 Sound Effects &amp; Cartoon BGM
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {['flute', 'marimba', 'rain', 'bell', 'birds', 'footsteps'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void handleOnlineAudioSearch(preset)}
                  className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500 whitespace-nowrap"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleOnlineAudioSearch();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              value={audioSearchQuery}
              onChange={(e) => setAudioSearchQuery(e.target.value)}
              placeholder={
                offlineMode
                  ? 'Offline Mode: search built-in CC0 cartoon BGM & foley packs...'
                  : 'Search Wikimedia Commons & CC0 cartoon audio (e.g. flute, rain, marimba, bell)...'
              }
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#181B22]"
            />
            <button
              type="submit"
              disabled={audioSearching}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 font-semibold rounded-lg ws-accent-bg text-slate-950 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              {audioSearching ? 'Searching...' : 'Search SFX & BGM'}
            </button>
          </form>

          {audioNotice && (
            <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              {audioNotice}
            </div>
          )}

          {audioCandidates.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] text-slate-500">
                {audioLiveSource ? 'Live Wikimedia Commons + CC0 Cartoon Audio' : 'Curated CC0 Cartoon Foley & BGM Pack'} · {audioCandidates.length} track(s)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {audioCandidates.map((cand) => (
                  <div key={cand.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] flex flex-col justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold truncate">{cand.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {cand.sourceAdapter} · {cand.licenseName} · {cand.durationSec}s
                      </div>
                      <div className="text-[11px] text-slate-400 line-clamp-2">{cand.description}</div>
                    </div>
                    <button
                      type="button"
                      disabled={fetchingAudioId === cand.id}
                      onClick={() => void handleFetchOnlineAudio(cand)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold ws-accent-bg text-slate-950 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {fetchingAudioId === cand.id ? 'Generating / Saving...' : 'Save WAV to Library'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {filteredSfx.map((sfx) => (
            <div key={sfx.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="font-semibold truncate">{sfx.name}</div>
                  <div className="text-slate-500 capitalize">
                    {sfx.category} · <span className="font-mono tabular-nums">{sfx.durationSec}s</span> · {sfx.license}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{sfx.attribution}</div>
                </div>
                {!sfx.audioUrl && (
                  <button
                    type="button"
                    onClick={() => previewSfx(sfx)}
                    className="shrink-0 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-[11px] whitespace-nowrap"
                  >
                    {playingSfxId === sfx.id ? 'Playing...' : 'Preview'}
                  </button>
                )}
              </div>
              {sfx.audioUrl && (
                <audio key={sfx.audioUrl} controls src={sfx.audioUrl} className="w-full h-8" />
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
