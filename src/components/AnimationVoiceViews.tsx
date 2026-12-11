import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Mic,
  Music,
  Plus,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  AssetRecord,
  CharacterRig,
  SoundEffectItem,
  StudioScene,
  VoiceProfile,
} from '../types/workstation';
import { PuppetPreview } from './PuppetPreview';

interface AnimationWorkspaceProps {
  characters: CharacterRig[];
  voices: VoiceProfile[];
  assets?: AssetRecord[];
  mode?: 'factory' | 'workspace';
  focusCharacterId?: string | null;
  onSaveCharacter: (c: Partial<CharacterRig>) => Promise<void>;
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
  mode = 'workspace',
  focusCharacterId = null,
  onSaveCharacter,
}) => {
  const [selected, setSelected] = useState<CharacterRig>(
    () => characters.find((c) => c.id === focusCharacterId) || characters[0]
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
    await onSaveCharacter({
      name: newName,
      species: newSpecies,
      ageAppearance: newAge,
      personality: newPersonality,
      outfit: newOutfit,
      voiceId: newVoice,
      palette: {
        primary: newPrimary,
        secondary: '#F59E0B',
        skinOrFur: newSpecies === 'animal' ? '#92400E' : '#E8B89A',
        accent: '#10B981',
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
                <option value="human">Human</option>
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

              <PuppetPreview
                character={selected}
                action={action}
                expression={expression}
                viseme={viseme}
                playing={true}
              />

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
}

export const VoiceAudioStudioView: React.FC<VoiceAudioStudioProps> = ({
  voices,
  soundLibrary = [],
}) => {
  const [selectedVoice, setSelectedVoice] = useState<VoiceProfile>(voices[0]);
  const [text, setText] = useState(voices[0]?.sampleText || 'Hello friends!');
  const [dialogueVol, setDialogueVol] = useState(85);
  const [ambienceVol, setAmbienceVol] = useState(35);
  const [musicVol, setMusicVol] = useState(25);
  const [speaking, setSpeaking] = useState(false);
  const [sfxCategory, setSfxCategory] = useState<string>('all');
  const [playingSfxId, setPlayingSfxId] = useState<string | null>(null);

  const previewSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.pitch = selectedVoice.pitch;
    utter.rate = selectedVoice.rate;
    utter.lang = selectedVoice.language === 'nepali' ? 'ne-NP' : 'en-US';
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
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

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-3">
          <h2 className="text-sm font-semibold">Nepali &amp; English Voice Library</h2>
          <div className="space-y-2">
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
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">Voice Testing, Phoneme Alignment &amp; Mixing</h3>
            <span className="text-xs text-slate-500 font-mono">Piper ONNX + Web Speech Preview</span>
          </div>

          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full p-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
          />

          <div className="flex items-center gap-3">
            <button
              onClick={previewSpeech}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
            >
              <Volume2 className="w-3.5 h-3.5" />
              {speaking ? 'Speaking...' : 'Preview Voice'}
            </button>
            <span className="text-xs text-slate-500 inline-flex items-center gap-1">
              <Mic className="w-3.5 h-3.5" /> Rhubarb Phoneme Mode: {selectedVoice.language === 'nepali' ? 'Phonetic (ne_NP)' : 'Standard EN'}
            </span>
          </div>

          {/* Deterministic Waveform Bar Preview */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 mb-2">Phoneme Amplitude Envelope</div>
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
          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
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
        </div>
      </div>

      {/* Organized Local Sound Effects & Ambience Library */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Music className="w-4 h-4 ws-accent-text" /> Local Sound Effects &amp; Ambience Library
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Categorized cartoon SFX &amp; ambience with explicit licensing and attribution tracking.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'footsteps', 'birds', 'water', 'wind', 'school', 'laughter'].map((cat) => (
              <button
                key={cat}
                onClick={() => setSfxCategory(cat)}
                className={`px-2.5 py-1 rounded-lg capitalize ${
                  sfxCategory === cat ? 'ws-accent-bg text-slate-950 font-semibold' : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {filteredSfx.map((sfx) => (
            <div key={sfx.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="font-semibold truncate">{sfx.name}</div>
                <div className="text-slate-500 capitalize">
                  {sfx.category} · <span className="font-mono">{sfx.durationSec}s</span> · {sfx.license}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{sfx.attribution}</div>
              </div>
              <button
                type="button"
                onClick={() => previewSfx(sfx)}
                className="shrink-0 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-[11px]"
              >
                {playingSfxId === sfx.id ? 'Playing...' : 'Preview'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
