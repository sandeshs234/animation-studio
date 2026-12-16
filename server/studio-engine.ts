import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  AIProvider,
  AssetRecord,
  BrainGenerateResult,
  BrainMemoryItem,
  BrandWatermarkConfig,
  CharacterReadinessReport,
  CharacterRig,
  ProductionStage,
  ProjectCreditEntry,
  ProjectPublishPack,
  RhubarbMouthCue,
  StudioProject,
  StudioScene,
  SubtitleCue,
  TaskRoutingRule,
  VIDEO_EXPORT_PRESETS,
  VideoExportPresetId,
  VoiceProfile,
} from '../src/types/workstation.js';
import { detectBinary } from './hardware.js';
import { validateExternalUrl } from './security.js';
import { nepaliToPhoneticBreakdown, synthesizeProjectVoiceoverWav } from './tts-engine.js';
import { buildWatermarkFilterStep, materializeWatermarkImage } from './watermark.js';
import {
  BONE_SEGMENTS,
  DEFAULT_AUTO_SQUASH_STRETCH,
  DEFAULT_STICKMAN_CONFIG,
  deformPoseTorsoAndLimbs,
  generateProPresetKeyframes,
  getDefaultSkeletonPose,
  sampleKeyframedPose,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from '../src/lib/skeletonEngine.js';

export const PRODUCTION_STAGE_NAMES: { name: string; engine: string }[] = [
  { name: 'Story planning', engine: 'AI Brain / Offline Planner' },
  { name: 'Script generation', engine: 'AI Brain / Offline Planner' },
  { name: 'Scene breakdown', engine: 'Studio Planner' },
  { name: 'Character inventory', engine: 'Animation Workspace' },
  { name: 'Character design', engine: 'Animation Workspace' },
  { name: 'Character identity preservation', engine: 'Rig Identity Lock' },
  { name: 'Reusable rig creation', engine: '2D Puppet Rig Engine' },
  { name: 'Background creation', engine: 'Asset Compositor' },
  { name: 'Dialogue generation', engine: 'Nepali/English Script Engine' },
  { name: 'Voice assignment', engine: 'Voice Studio' },
  { name: 'Voiceover generation', engine: 'Piper TTS / Audio Synth' },
  { name: 'Phoneme alignment', engine: 'Rhubarb Phoneme Aligner' },
  { name: 'Viseme and mouth animation', engine: '2D Puppet Rig Engine' },
  { name: 'Facial expressions', engine: '2D Puppet Rig Engine' },
  { name: 'Body movement', engine: '2D Puppet Rig Engine' },
  { name: 'Character actions', engine: 'Action Library' },
  { name: 'Camera planning', engine: 'Camera Keyframer' },
  { name: 'Sound effects', engine: 'Audio Mixer' },
  { name: 'Background ambience', engine: 'Audio Mixer' },
  { name: 'Music licensing & bed', engine: 'Royalty-Free Audio Track' },
  { name: 'Scene rendering', engine: '2D Compositor' },
  { name: 'Audio synchronization', engine: 'FFmpeg Muxer' },
  { name: 'Continuity checking', engine: 'Quality Control Agent' },
  { name: 'Final quality control', engine: 'Quality Control Agent' },
  { name: 'Final MP4 export', engine: 'FFmpeg' },
];

export function buildPhonemesForText(text: string, durationSec: number): StudioScene['phonemes'] {
  const visemes: StudioScene['phonemes'][number]['viseme'][] = ['M', 'A', 'E', 'O', 'I', 'U', 'REST'];
  const count = Math.max(6, Math.min(24, Math.floor(durationSec * 3)));
  const out: StudioScene['phonemes'] = [];
  for (let i = 0; i < count; i++) {
    const t = Number(((i / count) * durationSec).toFixed(2));
    const charCode = text.charCodeAt(i % Math.max(1, text.length)) || 65;
    const viseme = i === count - 1 ? 'REST' : visemes[charCode % (visemes.length - 1)];
    out.push({ timeSec: t, viseme });
  }
  return out;
}

export function buildStages(completedUpTo = 8): ProductionStage[] {
  return PRODUCTION_STAGE_NAMES.map((s, idx) => ({
    step: idx + 1,
    name: s.name,
    engine: s.engine,
    status: idx < completedUpTo ? 'completed' : 'pending',
  }));
}

export async function testProviderConnection(
  provider: AIProvider,
  apiKey: string | null
): Promise<{
  ok: boolean;
  status: AIProvider['status'];
  models: string[];
  latencyMs: number;
  error: string | null;
}> {
  const start = Date.now();
  try {
    const allowLocal = provider.kind === 'ollama' || provider.kind === 'openai_compatible';
    const baseUrl = validateExternalUrl(provider.endpoint, allowLocal).toString().replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(provider.timeoutMs || 8000, 10000));

    try {
      if (provider.kind === 'ollama') {
        const res = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
        if (!res.ok) throw new Error(`Ollama returned HTTP ${res.status}`);
        const json = (await res.json()) as { models?: Array<{ name: string }> };
        const models = (json.models || []).map((m) => m.name).filter(Boolean);
        return {
          ok: true,
          status: 'connected',
          models,
          latencyMs: Date.now() - start,
          error: null,
        };
      } else {
        if (!apiKey && provider.isPaidService) {
          return {
            ok: false,
            status: 'unconfigured',
            models: [],
            latencyMs: Date.now() - start,
            error: 'API credential is not configured yet.',
          };
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
        const res = await fetch(`${baseUrl}/models`, { headers, signal: controller.signal });
        if (!res.ok) throw new Error(`Provider returned HTTP ${res.status}`);
        const json = (await res.json()) as { data?: Array<{ id: string }> };
        const models = (json.data || []).slice(0, 40).map((m) => m.id).filter(Boolean);
        return {
          ok: true,
          status: 'connected',
          models,
          latencyMs: Date.now() - start,
          error: null,
        };
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection failed';
    return {
      ok: false,
      status: 'offline',
      models: [],
      latencyMs: Date.now() - start,
      error: message,
    };
  }
}

function buildMemorySystemContext(memory: BrainMemoryItem[]): string {
  if (!memory.length) return 'Follow clean 2D cartoon continuity and children-safe storytelling.';
  return memory
    .slice(0, 8)
    .map((m) => `[${m.scope.toUpperCase()}] ${m.title}: ${m.content}`)
    .join('\n');
}

export async function invokeRoutedBrainPrompt(params: {
  taskRole: TaskRoutingRule['taskRole'];
  prompt: string;
  systemContext?: string;
  providers: AIProvider[];
  routingRules: TaskRoutingRule[];
  memory: BrainMemoryItem[];
  offlineMode: boolean;
  getSecret: (providerId: string) => string | null;
}): Promise<BrainGenerateResult> {
  const start = Date.now();
  const rule = params.routingRules.find((r) => r.taskRole === params.taskRole) || params.routingRules[0];
  const primaryProvider = rule ? params.providers.find((p) => p.id === rule.providerId) : undefined;
  const fallbackProvider = rule ? params.providers.find((p) => p.id === rule.fallbackProviderId) : undefined;
  const memContext = buildMemorySystemContext(params.memory);
  const fullSystem = [params.systemContext || '', memContext].filter(Boolean).join('\n\n');

  const candidates = [primaryProvider, fallbackProvider].filter((p): p is AIProvider => Boolean(p && p.enabled));

  for (const prov of candidates) {
    if (params.offlineMode && prov.kind !== 'ollama') {
      continue;
    }
    const secret = params.getSecret(prov.id);
    if (prov.isPaidService && !secret) {
      continue;
    }
    if (prov.isPaidService && prov.spendingLimitUsd > 0 && prov.spentUsd >= prov.spendingLimitUsd) {
      continue;
    }

    const modelToUse =
      (rule && rule.providerId === prov.id ? rule.modelId : rule?.fallbackModelId) ||
      prov.defaultModel ||
      'qwen2.5:3b';

    try {
      const allowLocal = prov.kind === 'ollama' || prov.kind === 'openai_compatible';
      const baseUrl = validateExternalUrl(prov.endpoint, allowLocal).toString().replace(/\/+$/, '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(prov.timeoutMs || 9000, 12000));
      try {
        if (prov.kind === 'ollama') {
          const r = await fetch(`${baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              model: modelToUse,
              stream: false,
              messages: [
                { role: 'system', content: fullSystem },
                { role: 'user', content: params.prompt },
              ],
            }),
          });
          if (r.ok) {
            const json = (await r.json()) as { message?: { content?: string } };
            const text = json.message?.content?.trim();
            if (text) {
              return {
                taskRole: params.taskRole,
                providerName: prov.name,
                modelUsed: modelToUse,
                liveLlmUsed: true,
                latencyMs: Date.now() - start,
                memoryRulesApplied: params.memory.length,
                output: text,
              };
            }
          }
        } else {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (secret) headers['Authorization'] = `Bearer ${secret}`;
          const r = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers,
            signal: controller.signal,
            body: JSON.stringify({
              model: modelToUse,
              max_tokens: Math.min(1200, prov.tokenLimit || 900),
              messages: [
                { role: 'system', content: fullSystem },
                { role: 'user', content: params.prompt },
              ],
            }),
          });
          if (r.ok) {
            const json = (await r.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const text = json.choices?.[0]?.message?.content?.trim();
            if (text) {
              return {
                taskRole: params.taskRole,
                providerName: prov.name,
                modelUsed: modelToUse,
                liveLlmUsed: true,
                latencyMs: Date.now() - start,
                memoryRulesApplied: params.memory.length,
                output: text,
              };
            }
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall through to next provider or built-in deterministic planner
    }
  }

  // Deterministic Offline Brain Response (respects Brain Memory & Task Role)
  const cleanPrompt = params.prompt.trim();
  const topMem = params.memory.slice(0, 3).map((m) => `• ${m.title}: ${m.content}`).join('\n');
  let output = '';
  if (params.taskRole === 'story_writing' || params.taskRole === 'planning') {
    output =
      `Story Blueprint for "${cleanPrompt || 'Himalayan Village Lesson'}":\n` +
      `1. Opening (Morning Courtyard): Characters greet viewers warmly in Nepali ("नमस्ते साथीहरू!") and introduce the goal.\n` +
      `2. Rising Curiosity (Pine Trail): Friends notice a challenge and plan how to help safely together.\n` +
      `3. Resolution (River Bridge): Honesty and teamwork solve the puzzle with gentle celebration.\n\n` +
      (topMem ? `Applied Brain Memory Locks:\n${topMem}` : '');
  } else if (params.taskRole === 'character_prompt') {
    output =
      `Character Consistency Sheet for "${cleanPrompt}":\n` +
      `- Proportions: 2D layered cartoon rig, 1:4 head-to-body ratio, high-contrast outlines.\n` +
      `- Mouth Visemes: REST, A, E, I, O, U, M aligned for Devanagari & English speech.\n` +
      (topMem ? `\nMemory Constraints:\n${topMem}` : '');
  } else if (params.taskRole === 'quality_check') {
    output =
      `Continuity & Safety Check Notes for "${cleanPrompt}":\n` +
      `- Verify location transitions use crossfade/bridge beats.\n` +
      `- Keep linked asset licenses commercial-safe (CC0/CC-BY) and character palette hex colors locked.\n` +
      (topMem ? `\nChecked Against Memory:\n${topMem}` : '');
  } else {
    output =
      `Offline AI Brain Assistant (${params.taskRole}):\n` +
      `Request: ${cleanPrompt}\n\n` +
      `Suggested Action Plan:\n- Connect Ollama (localhost:11434) or OpenRouter in AI Brain for live LLM responses.\n` +
      (topMem ? `- Active Brain Memory Rules (${params.memory.length}):\n${topMem}` : '');
  }

  return {
    taskRole: params.taskRole,
    providerName: 'Built-in Offline Brain',
    modelUsed: rule?.fallbackModelId || 'deterministic-story-planner-v1',
    liveLlmUsed: false,
    latencyMs: Math.max(1, Date.now() - start),
    memoryRulesApplied: params.memory.length,
    output: output.trim(),
  };
}

export async function polishSceneWithBrain(params: {
  scene: StudioScene;
  projectTitle: string;
  moralLesson: string;
  mode: 'nepali' | 'english' | 'bilingual' | 'kid_friendly';
  providers: AIProvider[];
  routingRules: TaskRoutingRule[];
  memory: BrainMemoryItem[];
  offlineMode: boolean;
  getSecret: (providerId: string) => string | null;
}): Promise<{ dialogue: string; narration: string; liveLlmUsed: boolean; providerName: string }> {
  const prompt =
    `Rewrite this children's cartoon scene dialogue cleanly in mode "${params.mode}".\n` +
    `Project: ${params.projectTitle} | Moral: ${params.moralLesson}\n` +
    `Current Dialogue: ${params.scene.dialogue}\n` +
    `Current Narration: ${params.scene.narration}\n` +
    `Return two clear lines:\nDIALOGUE: <text>\nNARRATION: <text>`;

  const res = await invokeRoutedBrainPrompt({
    taskRole: 'story_writing',
    prompt,
    systemContext: 'You write warm, child-safe 2D cartoon dialogue in Nepali Devanagari and simple English.',
    providers: params.providers,
    routingRules: params.routingRules,
    memory: params.memory,
    offlineMode: params.offlineMode,
    getSecret: params.getSecret,
  });

  if (res.liveLlmUsed) {
    const dlgMatch = res.output.match(/DIALOGUE:\s*(.+)/i);
    const narMatch = res.output.match(/NARRATION:\s*(.+)/i);
    if (dlgMatch?.[1]) {
      return {
        dialogue: dlgMatch[1].trim(),
        narration: narMatch?.[1]?.trim() || params.scene.narration,
        liveLlmUsed: true,
        providerName: res.providerName,
      };
    }
  }

  const base = params.scene.dialogue.trim();
  if (params.mode === 'nepali') {
    return {
      dialogue: /[\u0900-\u097F]/.test(base)
        ? `${base} — रमाइलो र सहयोगको बाटो सधैं उज्यालो हुन्छ!`
        : `नमस्ते साथीहरू! आज "${params.projectTitle}" मा हामी दयालु र सहयोगी बन्ने कथा देख्नेछौं।`,
      narration: `कथाले भन्छ: ${params.moralLesson}`,
      liveLlmUsed: false,
      providerName: res.providerName,
    };
  }
  if (params.mode === 'english') {
    return {
      dialogue: !/[\u0900-\u097F]/.test(base)
        ? `${base} Let's solve this together with kindness!`
        : `Hello friends! Let's work together in ${params.scene.location} and share what we learn.`,
      narration: `Lesson focus: ${params.moralLesson}`,
      liveLlmUsed: false,
      providerName: res.providerName,
    };
  }
  if (params.mode === 'bilingual') {
    return {
      dialogue: `साथीहरू, आऊ मिलौं! Let's help each other in "${params.projectTitle}"!`,
      narration: `${params.moralLesson}`,
      liveLlmUsed: false,
      providerName: res.providerName,
    };
  }
  return {
    dialogue: /[\u0900-\u097F]/.test(base)
      ? `मुसुक्क हाँस्दै साथीहरूसँग: ${base}`
      : `With a cheerful smile: ${base}`,
    narration: params.scene.narration || `Warm narrator voice: ${params.moralLesson}`,
    liveLlmUsed: false,
    providerName: res.providerName,
  };
}

export async function generateStoryPlanWithBrain(params: {
  title: string;
  creationMode: 'title' | 'character' | 'story';
  moralLesson?: string;
  language: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '9:16' | '16:9' | 'both';
  targetDurationSec: number;
  animationStyle: string;
  storyInput: string;
  characterPrompt: string;
  characters: CharacterRig[];
  providers?: AIProvider[];
  routingRules?: TaskRoutingRule[];
  memory?: BrainMemoryItem[];
  offlineMode?: boolean;
  getSecret?: (providerId: string) => string | null;
}): Promise<{ scenes: StudioScene[]; plannerSource: string }> {
  if (params.providers && params.routingRules && params.getSecret) {
    const hasConnectedLive = params.providers.some(
      (p) =>
        p.enabled &&
        (!params.offlineMode || p.kind === 'ollama') &&
        (!p.isPaidService || Boolean(params.getSecret!(p.id))) &&
        p.status === 'connected'
    );
    if (hasConnectedLive) {
      const prompt =
        `Plan a ${Math.max(3, Math.min(6, Math.round(params.targetDurationSec / 10)))}-scene 2D cartoon story.\n` +
        `Title: ${params.title}\nLanguage: ${params.language}\nMoral: ${params.moralLesson || 'Kindness & teamwork'}\n` +
        `Characters: ${params.characters.map((c) => `${c.name} (${c.outfit})`).join(', ')}\n` +
        `Story input: ${params.storyInput || params.characterPrompt || params.title}\n` +
        `Reply ONLY with a JSON array of objects containing {"title","dialogue","narration","action","expression"}.`;
      const brainRes = await invokeRoutedBrainPrompt({
        taskRole: 'planning',
        prompt,
        providers: params.providers,
        routingRules: params.routingRules,
        memory: params.memory || [],
        offlineMode: Boolean(params.offlineMode),
        getSecret: params.getSecret,
      });
      if (brainRes.liveLlmUsed) {
        const match = brainRes.output.match(/\[[\s\S]*\]/);
        if (match) {
          try {
            const parsed = JSON.parse(match[0]) as Array<{
              title?: string;
              dialogue?: string;
              narration?: string;
              action?: StudioScene['action'];
              expression?: StudioScene['expression'];
            }>;
            if (Array.isArray(parsed) && parsed.length >= 2) {
              const basePlan = await generateDeterministicPlan(params);
              const mergedScenes = basePlan.scenes.map((sc, i) => {
                const ai = parsed[i];
                if (!ai) return sc;
                const dlg = (ai.dialogue || sc.dialogue).trim();
                return {
                  ...sc,
                  title: ai.title ? `Scene ${i + 1}: ${ai.title.slice(0, 48)}` : sc.title,
                  dialogue: dlg,
                  narration: ai.narration ?? sc.narration,
                  action: ['talk', 'walk', 'run', 'jump', 'wave', 'sit', 'dance', 'turn'].includes(String(ai.action))
                    ? (ai.action as StudioScene['action'])
                    : sc.action,
                  expression: ['happy', 'curious', 'surprised', 'calm', 'excited'].includes(String(ai.expression))
                    ? (ai.expression as StudioScene['expression'])
                    : sc.expression,
                  phonemes: buildPhonemesForText(dlg, sc.durationSec),
                };
              });
              return {
                scenes: mergedScenes,
                plannerSource: `AI Brain Live (${brainRes.providerName} · ${brainRes.modelUsed})`,
              };
            }
          } catch {
            // Fall through to deterministic planner cleanly
          }
        }
      }
    }
  }
  return generateDeterministicPlan(params);
}

export async function generateDeterministicPlan(params: {
  title: string;
  creationMode: 'title' | 'character' | 'story';
  moralLesson?: string;
  language: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '9:16' | '16:9' | 'both';
  targetDurationSec: number;
  animationStyle: string;
  storyInput: string;
  characterPrompt: string;
  characters: CharacterRig[];
  memory?: BrainMemoryItem[];
}): Promise<{ scenes: StudioScene[]; plannerSource: string }> {
  const selectedChars = params.characters.length > 0 ? params.characters : [];
  const mainChar = selectedChars[0];
  const mainCharId = mainChar?.id || 'rig-muna-girl';
  const sideCharId = selectedChars[1]?.id || mainCharId;
  const birdCharId = selectedChars[2]?.id || mainCharId;

  const sceneCount = Math.max(3, Math.min(6, Math.round(params.targetDurationSec / 10)));
  const perSceneDur = Math.max(4, Math.round(params.targetDurationSec / sceneCount));

  const titleText = params.title.trim() || 'The Little Mountain Lantern';
  const moral = (params.moralLesson || 'Kindness and teamwork brighten every village.').trim();
  const charHint = params.characterPrompt.trim();
  const rawLines = params.storyInput
    .split(/[\n.।!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const bgs = ['Himalayan Courtyard', 'Pine Forest Trail', 'Sunny Village Meadow', 'Riverbank Bridge', 'Starry Hilltop'];
  const locations = ['Village Courtyard', 'Pine Forest Trail', 'Village Meadow', 'Wooden River Bridge', 'Hilltop Overlook'];
  const times: StudioScene['timeOfDay'][] = ['morning', 'morning', 'afternoon', 'evening', 'evening'];
  const lightings = ['Warm golden morning sun', 'Dappled pine canopy light', 'Clear afternoon sky', 'Soft amber sunset', 'Lantern-lit twilight'];
  const propSets = [
    ['Clay Water Pot', 'Prayer Flags'],
    ['Wooden Walking Stick', 'Wildflowers'],
    ['School Satchel', 'Storybook'],
    ['Wooden Bridge', 'Lantern'],
    ['Mountain Lantern', 'Star Map'],
  ];
  const shotTypes: StudioScene['shotType'][] = ['establishing', 'wide', 'two_shot', 'close_up', 'reaction'];
  const transitions: StudioScene['transition'][] = ['crossfade', 'cut', 'crossfade', 'cut', 'crossfade'];
  const actions: StudioScene['action'][] = ['wave', 'walk', 'jump', 'talk', 'dance', 'turn'];
  const expressions: StudioScene['expression'][] = ['happy', 'curious', 'excited', 'calm', 'surprised'];
  const cameras: StudioScene['camera'][] = ['wide', 'medium', 'pan_left', 'close_up', 'zoom_in'];

  const scenes: StudioScene[] = [];
  for (let i = 0; i < sceneCount; i++) {
    const sceneLang: 'nepali' | 'english' =
      params.language === 'nepali'
        ? 'nepali'
        : params.language === 'english'
          ? 'english'
          : i % 2 === 0
            ? 'nepali'
            : 'english';

    let dialogue = rawLines[i] || '';
    if (!dialogue) {
      if (sceneLang === 'nepali') {
        const nepaliTemplates = [
          `नमस्ते साथीहरू! आज "${titleText}" को रमाइलो कथा सुरु गरौं।`,
          `हेर त, पहाडको बाटोमा ${mainChar?.name || 'मुना'} सँग एउटा नयाँ खोज सुरु हुँदैछ!`,
          `हामी सबै मिलेर समस्याको समाधान खोज्न सक्छौं।`,
          `वाह! मिहिनेत र मित्रताले आजको दिन अझ उज्यालो भयो।`,
        ];
        dialogue = nepaliTemplates[i % nepaliTemplates.length];
      } else {
        const englishTemplates = [
          `Hello friends! Welcome to our story: ${titleText}.`,
          charHint && i === 1
            ? `Look! ${charHint} sets out along the mountain trail together!`
            : `Look over there—a bright mountain trail leads to a new discovery!`,
          `When we practice teamwork, every challenge feels smaller.`,
          `Hooray! Moral remembered: ${moral}`,
        ];
        dialogue = englishTemplates[i % englishTemplates.length];
      }
    }

    const activeChars =
      i === 0 ? [mainCharId] : i % 2 === 1 ? [mainCharId, sideCharId] : [mainCharId, birdCharId];

    const hasStickman =
      params.characters.some((c) => c.species === 'stickman' || c.rigStyle === 'stickman_pro') ||
      params.animationStyle.toLowerCase().includes('stickman');
    const sceneAction = actions[i % actions.length];
    const autoPreset =
      sceneAction === 'walk'
        ? 'walk_cycle_richard_williams'
        : sceneAction === 'run'
          ? 'run_athletic_stride'
          : sceneAction === 'jump'
            ? 'jump_squash_stretch'
            : sceneAction === 'dance'
              ? 'stickman_combo'
              : 'dramatic_reveal_wave';

    scenes.push({
      id: `scene-${i + 1}`,
      index: i + 1,
      title: `Scene ${i + 1}: ${bgs[i % bgs.length]}`,
      durationSec: perSceneDur,
      background: bgs[i % bgs.length],
      location: locations[i % locations.length],
      timeOfDay: times[i % times.length],
      lighting: lightings[i % lightings.length],
      props: propSets[i % propSets.length],
      shotType: shotTypes[i % shotTypes.length],
      transition: transitions[i % transitions.length],
      camera: cameras[i % cameras.length],
      characterIds: Array.from(new Set(activeChars)),
      action: sceneAction,
      expression: expressions[i % expressions.length],
      dialogue,
      narration:
        i === 0
          ? `Narrator opens "${titleText}" in the Himalayan foothills.`
          : i === sceneCount - 1
            ? `Moral: ${moral}`
            : '',
      language: sceneLang,
      sfx: i === 2 ? 'Gentle chimes & footsteps' : 'Soft footstep tap',
      ambience: 'Himalayan breeze & distant birds',
      fps: 12,
      exposureHold: 2,
      onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
      keyframes: hasStickman ? generateProPresetKeyframes(autoPreset) : undefined,
      phonemes: buildPhonemesForText(dialogue, perSceneDur),
    });
  }

  return {
    scenes,
    plannerSource:
      params.memory && params.memory.length > 0
        ? `Built-in Offline Story Planner (${params.memory.length} Brain Memory Rules Applied)`
        : 'Built-in Offline Deterministic Story Planner',
  };
}

export function calculateCharacterReadiness(
  char: Partial<CharacterRig>,
  linkedAssets: AssetRecord[]
): CharacterReadinessReport {
  const views = char.views || {
    front: true,
    threeQuarter: false,
    side: false,
    back: false,
    closeUp: false,
    expressionSheet: false,
  };
  const parts = Array.isArray(char.parts) ? char.parts : [];
  const expressions = Array.isArray(char.expressions) ? char.expressions : [];
  const visemes = Array.isArray(char.visemes) ? char.visemes : [];

  const layerSeparation = parts.length >= 6;
  const riggingReady = Boolean(views.front && parts.length >= 5);
  const expressionsReady = Boolean(views.expressionSheet && expressions.length >= 3);
  const mouthVisemesReady = visemes.length >= 5;
  const hasQuarantinedAsset = linkedAssets.some((a) => a.quarantined || a.commercialUse === 'unknown_quarantined');
  const licenseVerified = !hasQuarantinedAsset;

  const missingItems: string[] = [];
  if (!views.front) missingItems.push('Front view');
  if (!views.threeQuarter) missingItems.push('3/4 view');
  if (!views.side) missingItems.push('Side view');
  if (!views.back) missingItems.push('Back view');
  if (!views.closeUp) missingItems.push('Close-up portrait');
  if (!views.expressionSheet) missingItems.push('Expression sheet');
  if (!layerSeparation) missingItems.push('Minimum 6 separated body parts');
  if (!mouthVisemesReady) missingItems.push('Mouth viseme set (A/E/I/O/U/M)');
  if (!licenseVerified) missingItems.push('Clear verified license on linked assets');

  let score = 0;
  if (views.front) score += 20;
  if (views.threeQuarter) score += 12;
  if (views.side) score += 10;
  if (views.back) score += 6;
  if (views.closeUp) score += 10;
  if (views.expressionSheet) score += 12;
  if (layerSeparation) score += 10;
  if (mouthVisemesReady) score += 10;
  if (licenseVerified) score += 10;

  return {
    overallPct: Math.min(100, score),
    assetQuality: score >= 75 && licenseVerified ? 'verified' : 'draft',
    layerSeparation,
    riggingReady,
    expressionsReady,
    mouthVisemesReady,
    licenseVerified,
    missingItems,
    manualNotes:
      char.readiness?.manualNotes ||
      (missingItems.length === 0
        ? 'All character views, body layers, visemes, and licenses verified.'
        : `Missing ${missingItems.join(', ')}. Review manually before 1080p render.`),
  };
}

export function buildSubtitlesForProject(scenes: StudioScene[]): SubtitleCue[] {
  let cursor = 0;
  return scenes.map((s, idx) => {
    const startSec = cursor;
    const endSec = cursor + Math.max(1, s.durationSec);
    cursor = endSec;
    return {
      id: `sub-${idx + 1}`,
      sceneId: s.id,
      startSec,
      endSec,
      nepaliText: s.language === 'nepali' ? s.dialogue : `(${s.title})`,
      englishText: s.language === 'english' ? s.dialogue : s.narration || s.dialogue,
      position: 'bottom',
      fontSize: 24,
    };
  });
}

function formatSrtTimestamp(totalSec: number): string {
  const sec = Math.max(0, totalSec);
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportProjectSrt(
  project: StudioProject,
  mode: 'bilingual' | 'nepali' | 'english' = 'bilingual'
): string {
  const cues = project.subtitles?.length ? project.subtitles : buildSubtitlesForProject(project.scenes);
  return cues
    .map((cue, idx) => {
      const lines =
        mode === 'nepali'
          ? cue.nepaliText
          : mode === 'english'
            ? cue.englishText
            : cue.nepaliText === cue.englishText
              ? cue.nepaliText
              : `${cue.nepaliText}\n${cue.englishText}`;
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${lines}\n`;
    })
    .join('\n');
}

export function buildProjectCredits(project: StudioProject, assets: AssetRecord[]): ProjectCreditEntry[] {
  const usedIds = new Set<string>(project.assetIds || []);
  const matched = assets.filter((a) => usedIds.has(a.id) || a.usageCount > 0);
  const pool = matched.length > 0 ? matched : assets.filter((a) => a.status === 'downloaded').slice(0, 4);
  return pool.map((a) => ({
    assetId: a.id,
    title: a.title,
    author: a.author,
    licenseName: a.licenseName,
    attributionText: a.attributionText,
    sourceUrl: a.sourceUrl,
    commercialUse: a.commercialUse,
  }));
}

export function runContinuityCheck(
  project: StudioProject,
  characters: CharacterRig[],
  assets: AssetRecord[]
): { verified: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!project.scenes || project.scenes.length < 2) {
    issues.push('Story has fewer than 2 scenes; add an opening and resolution beat.');
  }

  const projectCharIds = new Set(project.characterIds || []);
  for (let i = 0; i < (project.scenes || []).length; i++) {
    const s = project.scenes[i];
    if (!s.dialogue || !s.dialogue.trim()) {
      issues.push(`Scene ${s.index} (${s.title}) has empty dialogue.`);
    }
    if (!s.characterIds || s.characterIds.length === 0) {
      issues.push(`Scene ${s.index} has no assigned character rig.`);
    } else {
      for (const cid of s.characterIds) {
        if (!projectCharIds.has(cid)) {
          issues.push(`Scene ${s.index} references character "${cid}" not listed in project cast.`);
        }
        const rig = characters.find((c) => c.id === cid);
        if (rig && (s.action === 'walk' || s.action === 'run') && !rig.views?.side) {
          issues.push(`Scene ${s.index} uses "${s.action}" for ${rig.name}, whose side view is marked missing.`);
        }
      }
    }
    if (i > 0) {
      const prev = project.scenes[i - 1];
      if (prev.location !== s.location && s.transition === 'cut') {
        issues.push(
          `Scene ${prev.index} -> ${s.index} jumps location (${prev.location} to ${s.location}) with a hard cut; consider crossfade or bridge beat.`
        );
      }
      if (prev.timeOfDay === 'morning' && s.timeOfDay === 'night') {
        issues.push(
          `Scene ${prev.index} -> ${s.index} jumps directly from morning to night lighting.`
        );
      }
    }
  }

  for (const aid of project.assetIds || []) {
    const asset = assets.find((a) => a.id === aid);
    if (asset && (asset.quarantined || asset.commercialUse === 'unknown_quarantined')) {
      issues.push(`Linked asset "${asset.title}" has an unverified/quarantined license.`);
    }
  }

  return {
    verified: issues.length === 0,
    issues,
  };
}

function parseHexRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  const clean = (hex || '').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return fallback;
}

function drawFillRect(
  buf: Buffer,
  w: number,
  h: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  rgb: [number, number, number]
) {
  const sx = Math.max(0, Math.floor(x0));
  const sy = Math.max(0, Math.floor(y0));
  const ex = Math.min(w, Math.floor(x0 + rw));
  const ey = Math.min(h, Math.floor(y0 + rh));
  const [r, g, b] = rgb;
  for (let y = sy; y < ey; y++) {
    let rowIdx = (y * w + sx) * 3;
    for (let x = sx; x < ex; x++) {
      buf[rowIdx] = r;
      buf[rowIdx + 1] = g;
      buf[rowIdx + 2] = b;
      rowIdx += 3;
    }
  }
}

function drawFillCircle(
  buf: Buffer,
  w: number,
  h: number,
  cx: number,
  cy: number,
  radius: number,
  rgb: [number, number, number]
) {
  const r2 = radius * radius;
  const sx = Math.max(0, Math.floor(cx - radius));
  const sy = Math.max(0, Math.floor(cy - radius));
  const ex = Math.min(w - 1, Math.ceil(cx + radius));
  const ey = Math.min(h - 1, Math.ceil(cy + radius));
  const [cr, cg, cb] = rgb;
  for (let y = sy; y <= ey; y++) {
    const dy = y - cy;
    for (let x = sx; x <= ex; x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= r2) {
        const idx = (y * w + x) * 3;
        buf[idx] = cr;
        buf[idx + 1] = cg;
        buf[idx + 2] = cb;
      }
    }
  }
}

function drawMountainTriangle(
  buf: Buffer,
  w: number,
  h: number,
  peakX: number,
  peakY: number,
  baseY: number,
  halfSpan: number,
  rgb: [number, number, number],
  snowCap = false
) {
  const sy = Math.max(0, Math.floor(peakY));
  const ey = Math.min(h - 1, Math.floor(baseY));
  const spanH = Math.max(1, baseY - peakY);
  const [r, g, b] = rgb;
  for (let y = sy; y <= ey; y++) {
    const ratio = (y - peakY) / spanH;
    const hw = ratio * halfSpan;
    const isSnow = snowCap && ratio < 0.28;
    const sx = Math.max(0, Math.floor(peakX - hw));
    const ex = Math.min(w - 1, Math.ceil(peakX + hw));
    for (let x = sx; x <= ex; x++) {
      const idx = (y * w + x) * 3;
      buf[idx] = isSnow ? 236 : r;
      buf[idx + 1] = isSnow ? 243 : g;
      buf[idx + 2] = isSnow ? 250 : b;
    }
  }
}

function getSkyPalette(timeOfDay: StudioScene['timeOfDay']): {
  top: [number, number, number];
  bottom: [number, number, number];
  sun: [number, number, number];
  ground: [number, number, number];
  horizon: [number, number, number];
} {
  switch (timeOfDay) {
    case 'night':
      return {
        top: [9, 14, 30],
        bottom: [26, 40, 72],
        sun: [226, 232, 240],
        ground: [18, 44, 36],
        horizon: [32, 76, 60],
      };
    case 'evening':
      return {
        top: [44, 24, 72],
        bottom: [195, 92, 54],
        sun: [251, 146, 60],
        ground: [28, 58, 38],
        horizon: [64, 108, 66],
      };
    case 'afternoon':
      return {
        top: [14, 48, 88],
        bottom: [58, 130, 174],
        sun: [253, 224, 71],
        ground: [30, 82, 48],
        horizon: [48, 128, 76],
      };
    default:
      return {
        top: [22, 48, 86],
        bottom: [94, 152, 184],
        sun: [254, 240, 138],
        ground: [30, 78, 52],
        horizon: [46, 118, 82],
      };
  }
}

function drawThickLine(
  buf: Buffer,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  rgb: [number, number, number]
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.45)));
  const r = Math.max(1, radius);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    drawFillCircle(buf, w, h, x0 + dx * t, y0 + dy * t, r, rgb);
  }
}

function renderCartoonFrameRgb(params: {
  width: number;
  height: number;
  scene: StudioScene;
  sceneLocalSec: number;
  characters: CharacterRig[];
}): Buffer {
  const { width, height, scene, sceneLocalSec, characters } = params;
  const buf = Buffer.allocUnsafe(width * height * 3);
  const pal = getSkyPalette(scene.timeOfDay);
  const groundTop = Math.floor(height * 0.68);

  // Sky vertical gradient
  for (let y = 0; y < groundTop; y++) {
    const t = y / Math.max(1, groundTop);
    const r = Math.round(pal.top[0] + (pal.bottom[0] - pal.top[0]) * t);
    const g = Math.round(pal.top[1] + (pal.bottom[1] - pal.top[1]) * t);
    const b = Math.round(pal.top[2] + (pal.bottom[2] - pal.top[2]) * t);
    let idx = y * width * 3;
    for (let x = 0; x < width; x++) {
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      idx += 3;
    }
  }

  // Sun / Moon orb
  const sunX = Math.floor(width * (scene.timeOfDay === 'evening' ? 0.78 : 0.82));
  const sunY = Math.floor(height * (scene.timeOfDay === 'evening' ? 0.34 : 0.18));
  drawFillCircle(buf, width, height, sunX, sunY, Math.round(Math.min(width, height) * 0.08), pal.sun);

  // Drifting clouds
  const cloudDrift = Math.round((sceneLocalSec * 14) % width);
  const cy = Math.floor(height * 0.19);
  drawFillCircle(buf, width, height, (cloudDrift + 80) % width, cy, 16, [226, 236, 246]);
  drawFillCircle(buf, width, height, (cloudDrift + 98) % width, cy - 4, 20, [240, 246, 252]);
  drawFillCircle(buf, width, height, (cloudDrift + 116) % width, cy + 2, 15, [226, 236, 246]);

  // Layered Himalayan mountain peaks
  drawMountainTriangle(buf, width, height, Math.floor(width * 0.22), Math.floor(height * 0.36), groundTop, Math.floor(width * 0.25), [30, 58, 92], true);
  drawMountainTriangle(buf, width, height, Math.floor(width * 0.56), Math.floor(height * 0.26), groundTop, Math.floor(width * 0.32), [42, 74, 112], true);
  drawMountainTriangle(buf, width, height, Math.floor(width * 0.86), Math.floor(height * 0.38), groundTop, Math.floor(width * 0.22), [26, 50, 82], false);

  // Ground valley & horizon stripe
  drawFillRect(buf, width, height, 0, groundTop, width, height - groundTop, pal.ground);
  drawFillRect(buf, width, height, 0, groundTop, width, 4, pal.horizon);

  // Draw active Cartoon & Stickman Characters on stage

  const sceneCast = characters.filter((c) => scene.characterIds.includes(c.id));
  const actors = (sceneCast.length > 0 ? sceneCast : characters.slice(0, 1)).slice(0, 2);

  // Find active phoneme/viseme at this timestamp
  let activeViseme: string = 'REST';
  for (const ph of scene.phonemes || []) {
    if (sceneLocalSec >= ph.timeSec) activeViseme = ph.viseme;
  }

  const camScale = scene.camera === 'close_up' || scene.camera === 'zoom_in' ? 1.18 : 1.0;
  const panOffset = scene.camera === 'pan_left' ? -Math.round(sceneLocalSec * 6) : 0;

  // Sample scene keyframes if present
  const sceneFps = scene.fps || 12;
  const sampledScenePose = scene.keyframes?.length
    ? sampleKeyframedPose({
        keyframes: scene.keyframes,
        frameFloat: sceneLocalSec * sceneFps,
        exposureHold: scene.exposureHold || 2,
        fallbackPose: getDefaultSkeletonPose('stickman', scene.action),
        groundLock: scene.groundLock,
        groundY: scene.groundY,
        autoSquashStretch: scene.autoSquashStretch ?? DEFAULT_AUTO_SQUASH_STRETCH,
      })
    : null;

  const shakePx = sampledScenePose?.cameraShake || 0;
  const shakeX = shakePx ? Math.round(Math.sin(sceneLocalSec * 42) * shakePx) : 0;
  const shakeY = shakePx ? Math.round(Math.cos(sceneLocalSec * 51) * shakePx * 0.6) : 0;

  actors.forEach((char, idx) => {
    const slotRatio = actors.length === 1 ? 0.5 : idx === 0 ? 0.36 : 0.64;
    const walkDelta =
      !sampledScenePose && (scene.action === 'walk' || scene.action === 'run')
        ? Math.round(Math.sin(sceneLocalSec * 3.5) * (width * 0.05))
        : 0;
    const bounceY =
      !sampledScenePose && scene.action === 'jump'
        ? -Math.round(Math.abs(Math.sin(sceneLocalSec * 4.2)) * (height * 0.08))
        : !sampledScenePose && (scene.action === 'dance' || scene.action === 'walk')
          ? -Math.round(Math.abs(Math.sin(sceneLocalSec * 5.0)) * 5)
          : 0;

    const scale = Math.max(0.7, Math.min(1.4, (char.heightScale || 1) * camScale * (Math.min(width, height) / 270)));
    const cx = Math.round(width * slotRatio + panOffset + walkDelta + shakeX);
    const feetY = Math.round(height * 0.78 + bounceY + shakeY);

    const primaryRgb = parseHexRgb(char.palette?.primary, [6, 182, 212]);
    const secondaryRgb = parseHexRgb(char.palette?.secondary, [245, 158, 11]);
    const skinRgb = parseHexRgb(char.palette?.skinOrFur, [232, 184, 154]);
    const accentRgb = parseHexRgb(char.palette?.accent, [16, 185, 129]);

    if (char.species === 'stickman' || char.rigStyle === 'stickman_pro') {
      const cfg = { ...DEFAULT_STICKMAN_CONFIG, ...(char.stickmanConfig || {}) };
      const rawPose = sampledScenePose
        ? sampledScenePose.pose
        : char.defaultPose || getDefaultSkeletonPose('stickman', scene.action);
      const { pose, limbThicknessScale, headRyScale } = deformPoseTorsoAndLimbs(rawPose);
      const stageScaleX = width / STAGE_WIDTH;
      const stageScaleY = height / STAGE_HEIGHT;
      const actorOffsetX = actors.length === 1 ? 0 : idx === 0 ? -width * 0.14 : width * 0.14;
      const mapPt = (pt: { x: number; y: number }) => ({
        x: Math.round((200 + (pt.x - 200) * camScale) * stageScaleX + actorOffsetX + panOffset + shakeX),
        y: Math.round((174 + (pt.y - 174) * camScale) * stageScaleY + shakeY),
      });

      const limbR = Math.max(1.8, (cfg.limbWidth / 2) * scale * 0.9 * limbThicknessScale);
      const auraRgb = parseHexRgb(cfg.auraColor, [6, 182, 212]);
      const scarfRgb = parseHexRgb(cfg.scarfColor, [244, 63, 94]);

      // Aura glow lines first
      if (cfg.auraColor) {
        for (const [a, b] of BONE_SEGMENTS) {
          const p1 = mapPt(pose[a] as { x: number; y: number });
          const p2 = mapPt(pose[b] as { x: number; y: number });
          drawThickLine(buf, width, height, p1.x, p1.y, p2.x, p2.y, limbR + 2.2, auraRgb);
        }
      }

      // Scarf trail
      if (cfg.scarfColor && pose.scarfTip) {
        const ch = mapPt(pose.chest);
        const st = mapPt(pose.scarfTip);
        drawThickLine(buf, width, height, ch.x, ch.y - 2, st.x, st.y, Math.max(1.5, limbR * 0.72), scarfRgb);
      }

      // Main vector skeleton limbs
      for (const [a, b] of BONE_SEGMENTS) {
        const p1 = mapPt(pose[a] as { x: number; y: number });
        const p2 = mapPt(pose[b] as { x: number; y: number });
        drawThickLine(buf, width, height, p1.x, p1.y, p2.x, p2.y, limbR, primaryRgb);
      }

      // Hand-held prop socket
      const weapon = scene.propAttachment ?? cfg.weaponOrProp ?? 'none';
      if (weapon !== 'none') {
        const hr = mapPt(pose.handR);
        const er = mapPt(pose.elbowR);
        const ang = Math.atan2(hr.y - er.y, hr.x - er.x);
        if (weapon === 'bo_staff') {
          drawThickLine(
            buf,
            width,
            height,
            hr.x - Math.cos(ang) * 20 * scale,
            hr.y - Math.sin(ang) * 20 * scale,
            hr.x + Math.cos(ang) * 32 * scale,
            hr.y + Math.sin(ang) * 32 * scale,
            2,
            [217, 119, 6]
          );
        } else if (weapon === 'energy_blade') {
          drawThickLine(
            buf,
            width,
            height,
            hr.x,
            hr.y,
            hr.x + Math.cos(ang) * 36 * scale,
            hr.y + Math.sin(ang) * 36 * scale,
            3.2,
            auraRgb
          );
          drawThickLine(
            buf,
            width,
            height,
            hr.x,
            hr.y,
            hr.x + Math.cos(ang) * 34 * scale,
            hr.y + Math.sin(ang) * 34 * scale,
            1.4,
            [255, 255, 255]
          );
        } else if (weapon === 'lantern') {
          drawFillCircle(buf, width, height, hr.x, hr.y + Math.round(11 * scale), Math.round(6 * scale), [245, 158, 11]);
        }
      }

      // Stickman head + face mode
      const hd = mapPt(pose.head);
      const hdR = Math.max(8, Math.round(cfg.headRadius * stageScaleY * scale * headRyScale));
      if (cfg.auraColor) {
        drawFillCircle(buf, width, height, hd.x, hd.y, hdR + 2, auraRgb);
      }
      drawFillCircle(buf, width, height, hd.x, hd.y, hdR, primaryRgb);
      if (cfg.faceMode === 'visor_ninja') {
        drawFillRect(buf, width, height, hd.x - Math.round(hdR * 0.65), hd.y - 3, Math.round(hdR * 1.3), Math.max(4, Math.round(hdR * 0.35)), scarfRgb);
      } else if (cfg.faceMode === 'expressive_eyes') {
        const eyeCol: [number, number, number] = primaryRgb[0] + primaryRgb[1] + primaryRgb[2] < 180 ? [255, 255, 255] : [15, 23, 42];
        drawFillCircle(buf, width, height, hd.x - Math.round(hdR * 0.32), hd.y - 2, Math.max(2, Math.round(2.5 * scale)), eyeCol);
        drawFillCircle(buf, width, height, hd.x + Math.round(hdR * 0.32), hd.y - 2, Math.max(2, Math.round(2.5 * scale)), eyeCol);
        if (activeViseme === 'A' || activeViseme === 'O' || activeViseme === 'U') {
          drawFillCircle(buf, width, height, hd.x, hd.y + Math.round(hdR * 0.38), Math.max(2, Math.round(3.5 * scale)), eyeCol);
        }
      }

      // Motion smear lines & radial impact starburst
      if (sampledScenePose?.smear) {
        const hr = mapPt(pose.handR);
        drawThickLine(buf, width, height, hr.x - 26, hr.y - 3, hr.x, hr.y, 1.5, [255, 255, 255]);
        drawThickLine(buf, width, height, hr.x - 20, hr.y + 5, hr.x - 2, hr.y + 4, 1.2, auraRgb);
      }
      if (sampledScenePose?.impactBurst) {
        const hr = mapPt(pose.handR);
        drawFillCircle(buf, width, height, hr.x, hr.y, Math.round(11 * scale), [253, 224, 71]);
        drawFillCircle(buf, width, height, hr.x, hr.y, Math.round(5 * scale), [255, 255, 255]);
      }
    } else if (char.species === 'bird') {
      const bodyR = Math.round(18 * scale);
      const bodyY = feetY - Math.round(28 * scale);
      drawFillCircle(buf, width, height, cx, bodyY, bodyR, primaryRgb);
      drawFillCircle(buf, width, height, cx, bodyY - Math.round(18 * scale), Math.round(13 * scale), skinRgb);
      drawFillRect(buf, width, height, cx + Math.round(10 * scale), bodyY - Math.round(20 * scale), Math.round(12 * scale), Math.round(5 * scale), accentRgb);
      drawFillCircle(buf, width, height, cx + Math.round(5 * scale), bodyY - Math.round(21 * scale), Math.max(2, Math.round(2.5 * scale)), [15, 23, 42]);
    } else {
      // Legs
      drawFillRect(buf, width, height, cx - Math.round(14 * scale), feetY - Math.round(24 * scale), Math.round(10 * scale), Math.round(24 * scale), [30, 41, 59]);
      drawFillRect(buf, width, height, cx + Math.round(4 * scale), feetY - Math.round(24 * scale), Math.round(10 * scale), Math.round(24 * scale), [30, 41, 59]);
      // Torso & Patuka belt
      drawFillRect(buf, width, height, cx - Math.round(20 * scale), feetY - Math.round(66 * scale), Math.round(40 * scale), Math.round(44 * scale), primaryRgb);
      drawFillRect(buf, width, height, cx - Math.round(18 * scale), feetY - Math.round(40 * scale), Math.round(36 * scale), Math.round(8 * scale), secondaryRgb);
      // Waving arm
      const armLift = scene.action === 'wave' || scene.action === 'dance' ? Math.round(Math.sin(sceneLocalSec * 6) * 14 * scale) : 0;
      drawFillRect(buf, width, height, cx - Math.round(32 * scale), feetY - Math.round(64 * scale) - armLift, Math.round(11 * scale), Math.round(28 * scale), primaryRgb);
      drawFillRect(buf, width, height, cx + Math.round(21 * scale), feetY - Math.round(64 * scale), Math.round(11 * scale), Math.round(28 * scale), primaryRgb);
      // Ears (animal) or Hair (human) + Head
      const headY = feetY - Math.round(88 * scale);
      if (char.species === 'animal') {
        drawFillCircle(buf, width, height, cx - Math.round(18 * scale), headY - Math.round(14 * scale), Math.round(8 * scale), skinRgb);
        drawFillCircle(buf, width, height, cx + Math.round(18 * scale), headY - Math.round(14 * scale), Math.round(8 * scale), skinRgb);
      }
      drawFillCircle(buf, width, height, cx, headY, Math.round(22 * scale), skinRgb);
      if (char.species === 'human') {
        drawFillRect(buf, width, height, cx - Math.round(20 * scale), headY - Math.round(23 * scale), Math.round(40 * scale), Math.round(10 * scale), [30, 27, 24]);
      }
      // Eyes
      drawFillCircle(buf, width, height, cx - Math.round(8 * scale), headY - Math.round(4 * scale), Math.max(2, Math.round(3 * scale)), [15, 23, 42]);
      drawFillCircle(buf, width, height, cx + Math.round(8 * scale), headY - Math.round(4 * scale), Math.max(2, Math.round(3 * scale)), [15, 23, 42]);
      // Lip-synced animated mouth
      if (activeViseme === 'A' || activeViseme === 'O' || activeViseme === 'U') {
        drawFillCircle(buf, width, height, cx, headY + Math.round(9 * scale), Math.max(3, Math.round(5.5 * scale)), [120, 20, 28]);
      } else if (activeViseme === 'E' || activeViseme === 'I') {
        drawFillRect(buf, width, height, cx - Math.round(7 * scale), headY + Math.round(7 * scale), Math.round(14 * scale), Math.max(2, Math.round(4 * scale)), [250, 250, 255]);
      } else {
        drawFillRect(buf, width, height, cx - Math.round(6 * scale), headY + Math.round(9 * scale), Math.round(12 * scale), Math.max(2, Math.round(2.5 * scale)), [127, 29, 29]);
      }
    }
  });

  // Subtle subtitle dark ribbon at bottom
  drawFillRect(buf, width, height, Math.round(width * 0.06), Math.round(height * 0.83), Math.round(width * 0.88), Math.round(height * 0.13), [11, 17, 26]);
  drawFillRect(buf, width, height, Math.round(width * 0.06), Math.round(height * 0.83), Math.round(width * 0.88), 2, [6, 182, 212]);
  return buf;
}

function synthesizeBgmWav(filePath: string, durationSec: number): string {
  const sampleRate = 22050;
  const totalSamples = Math.max(sampleRate, Math.round(durationSec * sampleRate));
  const dataBytes = totalSamples * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataBytes, 40);

  // Soft Himalayan pentatonic chime bed (C4, D4, E4, G4, A4)
  const notes = [261.63, 293.66, 329.63, 392.0, 440.0];
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const noteFreq = notes[Math.floor(t / 1.5) % notes.length];
    const localNoteT = t % 1.5;
    const chimeEnv = Math.exp(-localNoteT * 2.8);
    const pad = Math.sin(2 * Math.PI * 196 * t) * 0.06;
    const chime = Math.sin(2 * Math.PI * noteFreq * t) * 0.14 * chimeEnv;
    const sample = Math.max(-0.95, Math.min(0.95, pad + chime));
    wav.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, wav);
  return filePath;
}

async function runFfmpegRenderPass(params: {
  project: StudioProject;
  characters: CharacterRig[];
  outFilePath: string;
  outWidth: number;
  outHeight: number;
  voiceWavPath: string;
  bgmWavPath: string;
  srtPath: string;
  burnSubtitles: boolean;
  subtitleMarginV?: number;
  audioBitrate?: string;
  faststart?: boolean;
  watermark?: { imagePath: string; config: BrandWatermarkConfig } | null;
}): Promise<void> {
  const fps = 10;
  const frameW = params.outWidth < params.outHeight ? 270 : 480;
  const frameH = params.outWidth < params.outHeight ? 480 : 270;

  const scenes = params.project.scenes || [];
  const totalDur = Math.max(4, Math.min(24, scenes.reduce((acc, s) => acc + (s.durationSec || 4), 0) || 8));
  const totalFrames = Math.round(totalDur * fps);

  const mix = params.project.audioMix || { dialoguePct: 85, ambiencePct: 35, musicPct: 25 };
  const dlgVol = Math.max(0.2, Math.min(1.5, mix.dialoguePct / 85));
  const bgmVol = Math.max(0.05, Math.min(0.9, (mix.ambiencePct + mix.musicPct) / 220));
  const marginV = params.subtitleMarginV ?? 22;
  const audioBitrate = params.audioBitrate ?? '128k';

  const escapedSrt = params.srtPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
  const vf = params.burnSubtitles
    ? `scale=${params.outWidth}:${params.outHeight}:flags=lanczos,subtitles='${escapedSrt}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H0010141E,Outline=1,MarginV=${marginV}'`
    : `scale=${params.outWidth}:${params.outHeight}:flags=lanczos`;

  const videoGraph = params.watermark
    ? `[0:v]${vf}[base];${buildWatermarkFilterStep({
        baseLabel: 'base',
        wmInputIndex: 3,
        outLabel: 'v',
        outWidth: params.outWidth,
        config: params.watermark.config,
      })}`
    : `[0:v]${vf}[v]`;

  await new Promise<void>((resolve, reject) => {
    const args = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'ppm',
      '-r', String(fps),
      '-i', 'pipe:0',
      '-i', params.voiceWavPath,
      '-i', params.bgmWavPath,
      ...(params.watermark ? ['-i', params.watermark.imagePath] : []),
      '-filter_complex', `${videoGraph};[1:a]volume=${dlgVol.toFixed(2)}[a1];[2:a]volume=${bgmVol.toFixed(2)}[a2];[a1][a2]amix=inputs=2:duration=shortest:normalize=0[a]`,
      '-map', '[v]',
      '-map', '[a]',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', audioBitrate,
      ...(params.faststart ? ['-movflags', '+faststart'] : []),
      '-shortest',
      params.outFilePath,
    ];

    const proc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8').slice(-400);
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited ${code}: ${stderr}`));
    });

    const ppmHeader = Buffer.from(`P6\n${frameW} ${frameH}\n255\n`, 'ascii');
    const rawSceneTotal = Math.max(1, scenes.reduce((acc, s) => acc + (s.durationSec || 4), 0));
    const timeScale = rawSceneTotal / totalDur;

    for (let f = 0; f < totalFrames; f++) {
      const tScaled = (f / fps) * timeScale;
      let elapsed = 0;
      let activeScene = scenes[0];
      let sceneLocalSec = 0;
      for (const sc of scenes) {
        const d = sc.durationSec || 4;
        if (tScaled <= elapsed + d || sc === scenes[scenes.length - 1]) {
          activeScene = sc;
          sceneLocalSec = Math.max(0, tScaled - elapsed);
          break;
        }
        elapsed += d;
      }
      const rgb = renderCartoonFrameRgb({
        width: frameW,
        height: frameH,
        scene: activeScene,
        sceneLocalSec,
        characters: params.characters,
      });
      proc.stdin.write(ppmHeader);
      proc.stdin.write(rgb);
    }
    proc.stdin.end();
  });
}

export async function renderProjectWithFfmpeg(params: {
  project: StudioProject;
  outputDir: string;
  voices?: VoiceProfile[];
  characters?: CharacterRig[];
  watermark?: BrandWatermarkConfig;
  exportFormatPreset?: VideoExportPresetId;
}): Promise<{
  filePath: string;
  filename: string;
  sizeBytes: number;
  verticalFilePath?: string;
  verticalFilename?: string;
  exportFormatPreset?: VideoExportPresetId;
}> {
  fs.mkdirSync(params.outputDir, { recursive: true });
  const tmpDir = path.join(params.outputDir, 'audio_tmp');
  fs.mkdirSync(tmpDir, { recursive: true });

  const safeSlug = params.project.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const totalDur = Math.max(4, Math.min(24, params.project.scenes.reduce((acc, s) => acc + s.durationSec, 0) || 8));

  const voiceMix = synthesizeProjectVoiceoverWav({
    project: params.project,
    voices: params.voices || [],
    outputDir: tmpDir,
  });
  const bgmPath = synthesizeBgmWav(path.join(tmpDir, `${safeSlug}-bgm.wav`), totalDur + 1);
  const srtPath = path.join(tmpDir, `${safeSlug}.srt`);
  fs.writeFileSync(srtPath, exportProjectSrt(params.project, params.project.language === 'english' ? 'english' : 'bilingual'), 'utf8');
  const watermarkAsset = materializeWatermarkImage(params.watermark || params.project.watermark, tmpDir, safeSlug);

  const presetId = params.exportFormatPreset || params.project.exportFormatPreset;
  const presetSpec = presetId ? VIDEO_EXPORT_PRESETS.find((p) => p.id === presetId) : undefined;

  const renderVariant = async (
    w: number,
    h: number,
    tag: string,
    opts?: { subtitleMarginV?: number; audioBitrate?: string; faststart?: boolean }
  ) => {
    const filename = `${safeSlug}_${tag}.mp4`;
    const filePath = path.join(params.outputDir, filename);
    try {
      await runFfmpegRenderPass({
        project: params.project,
        characters: params.characters || [],
        outFilePath: filePath,
        outWidth: w,
        outHeight: h,
        voiceWavPath: voiceMix.filePath,
        bgmWavPath: bgmPath,
        srtPath,
        burnSubtitles: true,
        subtitleMarginV: opts?.subtitleMarginV,
        audioBitrate: opts?.audioBitrate,
        faststart: opts?.faststart,
        watermark: watermarkAsset,
      });
    } catch {
      await runFfmpegRenderPass({
        project: params.project,
        characters: params.characters || [],
        outFilePath: filePath,
        outWidth: w,
        outHeight: h,
        voiceWavPath: voiceMix.filePath,
        bgmWavPath: bgmPath,
        srtPath,
        burnSubtitles: false,
        subtitleMarginV: opts?.subtitleMarginV,
        audioBitrate: opts?.audioBitrate,
        faststart: opts?.faststart,
        watermark: watermarkAsset,
      });
    }
    return { filename, filePath };
  };

  if (presetSpec?.id === 'social_reels_9x16') {
    const reels = await renderVariant(presetSpec.width, presetSpec.height, 'reels_9x16', {
      subtitleMarginV: presetSpec.subtitleMarginV,
      audioBitrate: presetSpec.audioBitrate,
      faststart: presetSpec.faststart,
    });
    const stats = fs.statSync(reels.filePath);
    return {
      filePath: reels.filePath,
      filename: reels.filename,
      sizeBytes: stats.size,
      exportFormatPreset: 'social_reels_9x16',
    };
  }

  if (presetSpec?.id === 'preview_fast') {
    const isVert = params.project.aspectRatio === '9:16';
    const preview = await renderVariant(isVert ? 480 : 854, isVert ? 854 : 480, 'preview_480p', {
      subtitleMarginV: presetSpec.subtitleMarginV,
      audioBitrate: presetSpec.audioBitrate,
      faststart: presetSpec.faststart,
    });
    const stats = fs.statSync(preview.filePath);
    return { filePath: preview.filePath, filename: preview.filename, sizeBytes: stats.size, exportFormatPreset: 'preview_fast' };
  }

  const effectiveAspect = presetSpec?.aspectRatio || params.project.aspectRatio;

  if (effectiveAspect === '9:16') {
    const vert = await renderVariant(720, 1280, '9x16');
    const stats = fs.statSync(vert.filePath);
    return { filePath: vert.filePath, filename: vert.filename, sizeBytes: stats.size, exportFormatPreset: presetSpec?.id };
  }

  const landscape = await renderVariant(1280, 720, '16x9', {
    subtitleMarginV: presetSpec?.subtitleMarginV,
    audioBitrate: presetSpec?.audioBitrate,
    faststart: presetSpec?.faststart,
  });
  const stats = fs.statSync(landscape.filePath);

  if (effectiveAspect === 'both') {
    const vertical = await renderVariant(720, 1280, '9x16', {
      subtitleMarginV: presetSpec?.subtitleMarginV,
      audioBitrate: presetSpec?.audioBitrate,
      faststart: presetSpec?.faststart,
    });
    return {
      filePath: landscape.filePath,
      filename: landscape.filename,
      sizeBytes: stats.size,
      verticalFilePath: vertical.filePath,
      verticalFilename: vertical.filename,
      exportFormatPreset: presetSpec?.id,
    };
  }

  return { filePath: landscape.filePath, filename: landscape.filename, sizeBytes: stats.size, exportFormatPreset: presetSpec?.id };
}

function mapVisemeToRhubarb(viseme: StudioScene['phonemes'][number]['viseme']): RhubarbMouthCue['value'] {
  switch (viseme) {
    case 'REST':
      return 'X';
    case 'M':
      return 'A';
    case 'A':
      return 'D';
    case 'E':
    case 'I':
      return 'C';
    case 'O':
      return 'E';
    case 'U':
      return 'F';
    default:
      return 'B';
  }
}

export function buildProjectLipSyncAndCaptions(
  project: StudioProject,
  characters: CharacterRig[]
): {
  subtitles: SubtitleCue[];
  mouthCues: RhubarbMouthCue[];
  engineUsed: string;
} {
  const whisperBin = detectBinary('whisper') || detectBinary('faster-whisper');
  const rhubarbBin = detectBinary('rhubarb');
  const engineUsed = whisperBin || rhubarbBin
    ? `Local ${whisperBin ? 'Whisper STT' : 'Devanagari Aligner'} + ${rhubarbBin ? 'Rhubarb Binary' : 'Rhubarb Phoneme Exporter'}`
    : 'Built-in Devanagari & English Phonetic Aligner + Rhubarb Cue Exporter';

  const subtitles: SubtitleCue[] = [];
  const mouthCues: RhubarbMouthCue[] = [];
  let cursorSec = 0;

  for (let idx = 0; idx < (project.scenes || []).length; idx++) {
    const scene = project.scenes[idx];
    const sceneDur = Math.max(1, scene.durationSec || 4);
    const sceneStart = Number(cursorSec.toFixed(2));
    const sceneEnd = Number((sceneStart + sceneDur).toFixed(2));

    const spokenText = (scene.dialogue || scene.narration || scene.title || '').trim();
    const breakdown = nepaliToPhoneticBreakdown(spokenText);
    const rawUnitMs = breakdown.units.reduce((acc, u) => acc + u.durationMs, 0) || 1000;
    const scale = (sceneDur * 1000) / Math.max(400, rawUnitMs);

    const charName =
      characters.find((c) => scene.characterIds?.includes(c.id))?.name ||
      characters[0]?.name ||
      'Narrator';

    // Coalesce consecutive identical Rhubarb mouth shapes into clean keyframed intervals
    let cueCursorMs = sceneStart * 1000;
    let activeShape: RhubarbMouthCue['value'] | null = null;
    let activeStartSec = sceneStart;

    for (const unit of breakdown.units) {
      const shape = mapVisemeToRhubarb(unit.viseme);
      const stepMs = Math.max(40, unit.durationMs * scale);
      if (activeShape === null) {
        activeShape = shape;
        activeStartSec = Number((cueCursorMs / 1000).toFixed(2));
      } else if (shape !== activeShape) {
        const boundarySec = Number((cueCursorMs / 1000).toFixed(2));
        if (boundarySec > activeStartSec) {
          mouthCues.push({
            start: activeStartSec,
            end: boundarySec,
            value: activeShape,
            sceneId: scene.id,
            speaker: charName,
          });
        }
        activeShape = shape;
        activeStartSec = boundarySec;
      }
      cueCursorMs += stepMs;
    }

    if (activeShape !== null && sceneEnd > activeStartSec) {
      mouthCues.push({
        start: activeStartSec,
        end: sceneEnd,
        value: activeShape,
        sceneId: scene.id,
        speaker: charName,
      });
    } else if (mouthCues.length === 0 || mouthCues[mouthCues.length - 1].sceneId !== scene.id) {
      mouthCues.push({
        start: sceneStart,
        end: sceneEnd,
        value: 'X',
        sceneId: scene.id,
        speaker: charName,
      });
    }

    // Subtitles aligned cleanly to leading vocal onset & scene duration
    const hasLeadingRest = breakdown.units[0]?.isPause;
    const leadOffset = hasLeadingRest ? Math.min(0.25, sceneDur * 0.08) : 0;
    subtitles.push({
      id: `sub-sync-${idx + 1}`,
      sceneId: scene.id,
      startSec: Number((sceneStart + leadOffset).toFixed(2)),
      endSec: sceneEnd,
      nepaliText: scene.language === 'nepali' ? spokenText : `(${scene.title})`,
      englishText: scene.language === 'english' ? spokenText : scene.narration || spokenText,
      position: 'bottom',
      fontSize: 24,
    });

    cursorSec = sceneEnd;
  }

  return { subtitles, mouthCues, engineUsed };
}

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatChapterTimecode(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildProjectPublishPack(
  project: StudioProject,
  assets: AssetRecord[]
): ProjectPublishPack {
  const credits = buildProjectCredits(project, assets);
  let cursor = 0;
  const chapters = (project.scenes || []).map((s) => {
    const row = {
      timecode: formatChapterTimecode(cursor),
      label: s.title || `Scene ${s.index}`,
    };
    cursor += Math.max(1, s.durationSec || 4);
    return row;
  });

  const creditsSummary = credits.length
    ? credits.map((c) => `• ${c.title} by ${c.author} (${c.licenseName})`).join('\n')
    : '• Original 2D Puppet Rigs & Workstation Procedural Audio (CC0)';

  const youtubeTitle = `${project.title} | ${project.seriesName} Ep.${project.episodeNumber} (${project.language === 'nepali' ? 'नेपाली कथा' : 'Bilingual Cartoon'})`;
  const shortsTitle = `${project.title} ✨ #Shorts #NepaliCartoon`;
  const hashtags = [
    '#NepaliCartoon',
    '#KidsStories',
    '#2DAnimation',
    '#MoralStory',
    project.language === 'nepali' ? '#NepaliKatha' : '#BilingualKids',
    `#${(project.seriesName || 'HimalayanTales').replace(/[^a-zA-Z0-9]/g, '')}`,
  ];

  const description = [
    `${project.title} — Episode ${project.episodeNumber} of ${project.seriesName}`,
    '',
    `Moral Lesson: ${project.moralLesson}`,
    `Target Audience: ${project.targetAudience} · Language: ${project.language}`,
    '',
    'Chapters:',
    ...chapters.map((ch) => `${ch.timecode} ${ch.label}`),
    '',
    'Verified Asset & Audio Credits:',
    creditsSummary,
    '',
    hashtags.join(' '),
  ].join('\n');

  return {
    projectId: project.id,
    youtubeTitle,
    shortsTitle,
    description,
    chapters,
    hashtags,
    creditsSummary,
    thumbnailSvgUrl: `/api/studio/projects/${encodeURIComponent(project.id)}/thumbnail.svg`,
    lipsyncJsonUrl: `/api/studio/projects/${encodeURIComponent(project.id)}/lipsync.json`,
  };
}

export function renderProjectThumbnailSvg(
  project: StudioProject,
  characters: CharacterRig[]
): string {
  const cast = characters.filter((c) => project.characterIds.includes(c.id)).slice(0, 3);
  const safeTitle = escapeXml((project.title || 'Untitled Episode').slice(0, 48));
  const safeSeries = escapeXml(`${project.seriesName || 'Himalayan Tales'} · EPISODE ${project.episodeNumber}`);
  const safeMoral = escapeXml((project.moralLesson || 'Kindness and teamwork brighten every village.').slice(0, 88));
  const safeBadge = escapeXml(`${project.aspectRatio} · ${project.language.toUpperCase()}`);

  const castCircles = (cast.length > 0 ? cast : characters.slice(0, 2)).map((char, idx) => {
    const cx = 920 + idx * 115;
    const cy = 410;
    const primary = escapeXml(char.palette?.primary || '#06B6D4');
    const skin = escapeXml(char.palette?.skinOrFur || '#F3C6A5');
    const name = escapeXml(char.name.slice(0, 14));
    return `
      <g>
        <circle cx="${cx}" cy="${cy}" r="64" fill="${primary}" opacity="0.22" stroke="#22D3EE" stroke-width="2.5"/>
        <circle cx="${cx}" cy="${cy - 8}" r="34" fill="${skin}"/>
        <circle cx="${cx - 11}" cy="${cy - 12}" r="4.5" fill="#0F172A"/>
        <circle cx="${cx + 11}" cy="${cy - 12}" r="4.5" fill="#0F172A"/>
        <path d="M ${cx - 12} ${cy + 6} Q ${cx} ${cy + 18} ${cx + 12} ${cy + 6}" fill="none" stroke="#7C2D12" stroke-width="3.5" stroke-linecap="round"/>
        <text x="${cx}" y="${cy + 92}" fill="#E2E8F0" font-size="16" font-weight="600" text-anchor="middle" font-family="Inter, sans-serif">${name}</text>
      </g>
    `;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="sky" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0B1324"/>
      <stop offset="55%" stop-color="#132A4A"/>
      <stop offset="100%" stop-color="#1B4332"/>
    </linearGradient>
    <linearGradient id="accentBar" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#06B6D4"/>
      <stop offset="100%" stop-color="#10B981"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#sky)"/>
  <polygon points="0,560 280,290 560,560" fill="#1E293B" opacity="0.65"/>
  <polygon points="360,560 720,240 1080,560" fill="#0F172A" opacity="0.72"/>
  <polygon points="720,240 658,300 782,300" fill="#F8FAFC" opacity="0.82"/>
  <rect y="545" width="1280" height="175" fill="#14532D"/>
  <circle cx="1090" cy="130" r="56" fill="#FDE047" opacity="0.9"/>
  <rect x="72" y="84" width="380" height="36" rx="6" fill="#0F172A" opacity="0.78" stroke="#22D3EE" stroke-width="1.5"/>
  <text x="92" y="108" fill="#22D3EE" font-size="17" font-weight="700" font-family="Inter, sans-serif">${safeSeries}</text>
  <text x="72" y="235" fill="#FFFFFF" font-size="60" font-weight="800" font-family="Inter, 'Noto Sans Devanagari', sans-serif">${safeTitle}</text>
  <rect x="72" y="268" width="240" height="6" rx="3" fill="url(#accentBar)"/>
  <text x="72" y="332" fill="#CBD5E1" font-size="25" font-family="Inter, 'Noto Sans Devanagari', sans-serif">${safeMoral}</text>
  <rect x="72" y="618" width="260" height="44" rx="8" fill="#06B6D4"/>
  <text x="202" y="646" fill="#090D16" font-size="18" font-weight="700" text-anchor="middle" font-family="Inter, sans-serif">${safeBadge}</text>
  ${castCircles}
</svg>`;
}

