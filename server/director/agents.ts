import crypto from 'node:crypto';
import {
  AssetRecord,
  AutoAssetManifestEntry,
  AutoCharacterProfile,
  AutonomousProductionRun,
  CameraShotKind,
  CharacterRig,
  DialogueTurn,
  DirectorSfxCue,
  DirectorSceneDirective,
  EnvironmentPreset,
  SoundEffectItem,
  StudioProject,
  StudioScene,
  VoiceProfile,
} from '../../src/types/workstation.js';
import {
  generateProPresetKeyframes,
  getDefaultSkeletonPose,
} from '../../src/lib/skeletonEngine.js';
import {
  classifyLicenseCommercial,
  sanitizeSvgContent,
  searchOnlineBackgrounds,
  searchOnlineCharacters,
  svgToDataUrl,
} from '../asset-engine.js';
import { WorkstationDB } from '../db.js';
import { SecretVault, sha256Buffer } from '../security.js';
import {
  buildPhonemesForText,
  calculateCharacterReadiness,
  invokeRoutedBrainPrompt,
  testProviderConnection,
} from '../studio-engine.js';

const promptResponseCache = new Map<string, { output: string; provider: string; live: boolean }>();

export async function runCachedAgentBrainPrompt(params: {
  db: WorkstationDB;
  vault: SecretVault;
  taskRole: 'reasoning' | 'story_writing' | 'planning' | 'character_prompt' | 'quality_check';
  prompt: string;
  systemContext: string;
}): Promise<{ output: string; providerName: string; liveLlmUsed: boolean; cached: boolean }> {
  const hash = crypto.createHash('sha256').update(`${params.taskRole}:${params.systemContext}:${params.prompt}`).digest('hex');
  const hit = promptResponseCache.get(hash);
  if (hit) {
    return { output: hit.output, providerName: hit.provider, liveLlmUsed: hit.live, cached: true };
  }

  const settings = params.db.getSettings();
  const providers = params.db.getProviders();

  // Verify live provider connectivity first (never make paid cloud calls without key + budget + permission)
  const validLiveAvailable = await Promise.any(
    providers
      .filter(
        (p) =>
          p.enabled &&
          (!settings.offlineMode || p.kind === 'ollama') &&
          (!p.isPaidService || Boolean(params.vault.getSecret(p.id))) &&
          (!p.isPaidService || p.spendingLimitUsd <= 0 || p.spentUsd < p.spendingLimitUsd)
      )
      .map(async (p) => {
        if (p.status === 'connected') return p;
        const probe = await testProviderConnection(p, params.vault.getSecret(p.id));
        p.status = probe.status;
        p.lastError = probe.error;
        if (probe.models.length > 0) p.availableModels = probe.models;
        params.db.upsertProvider(p);
        if (!probe.ok) throw new Error('offline');
        return p;
      })
  ).catch(() => null);

  if (!validLiveAvailable) {
    const res = await invokeRoutedBrainPrompt({
      taskRole: params.taskRole,
      prompt: params.prompt,
      systemContext: params.systemContext,
      providers: [],
      routingRules: params.db.getRoutingRules(),
      memory: params.db.getBrainMemory(),
      offlineMode: true,
      getSecret: (id) => params.vault.getSecret(id),
    });
    promptResponseCache.set(hash, { output: res.output, provider: res.providerName, live: false });
    return { output: res.output, providerName: res.providerName, liveLlmUsed: false, cached: false };
  }

  const res = await invokeRoutedBrainPrompt({
    taskRole: params.taskRole,
    prompt: params.prompt,
    systemContext: params.systemContext,
    providers,
    routingRules: params.db.getRoutingRules(),
    memory: params.db.getBrainMemory(),
    offlineMode: settings.offlineMode,
    getSecret: (id) => params.vault.getSecret(id),
  });
  promptResponseCache.set(hash, { output: res.output, provider: res.providerName, live: res.liveLlmUsed });
  return { output: res.output, providerName: res.providerName, liveLlmUsed: res.liveLlmUsed, cached: false };
}

/**
 * AGENT 1: Executive Creative Director
 */
export async function runAgent1CreativeDirector(params: {
  db: WorkstationDB;
  vault: SecretVault;
  run: AutonomousProductionRun;
}): Promise<AutonomousProductionRun['creativeStrategy']> {
  const rawText = (params.run.storyInput || params.run.userPrompt || params.run.title).trim();
  const sentenceCount = rawText.split(/[.।!?\n]+/).map((s) => s.trim()).filter(Boolean).length;
  const hasDialogueMarkers = /:|\b(says|said|dialogue|scene)\b|भन्छ|भनिन्|दिए/i.test(rawText);

  const storyClassification: 'complete_script' | 'short_idea' | 'needs_rewrite' =
    sentenceCount >= 4 || (sentenceCount >= 3 && hasDialogueMarkers)
      ? 'complete_script'
      : sentenceCount >= 2
        ? 'short_idea'
        : 'needs_rewrite';

  const isChildStory =
    !/dark|horror|violence|crime/i.test(rawText) ||
    /kid|child|village|moral|animal|bird|bear|friend|school|stream|story|कथा/i.test(rawText);

  const brainRes = await runCachedAgentBrainPrompt({
    db: params.db,
    vault: params.vault,
    taskRole: 'planning',
    prompt: `Analyze story strategy for "${params.run.title}". Classification: ${storyClassification}. Input: ${rawText.slice(0, 500)}`,
    systemContext: 'You are Agent 1 (Executive Creative Director) for a 2D cartoon animation studio.',
  });

  const moralMatch = rawText.match(/moral[:\s-]+([^\n.।]+)/i);
  const moralLesson = moralMatch?.[1]?.trim() ||
    (params.run.preferredLanguage === 'nepali'
      ? 'दया, इमान्दारी र सहकार्यले हरेक समस्या समाधान हुन्छ।'
      : 'Kindness, curiosity, and teamwork brighten every community.');

  return {
    targetAudience: isChildStory ? 'Children & Families (Ages 4–11)' : 'General Animation Audience',
    visualDirection:
      params.run.animationStyle.toLowerCase().includes('stickman')
        ? 'Expressive 2-Bone IK Stickman Vector Animation with Squash-and-Stretch Smears & Layered Himalayan/Village Backdrops'
        : `Vibrant 2D Layered Puppet Cartoon · ${brainRes.providerName}`,
    storyClassification,
    moralLesson,
    animationStyle: params.run.animationStyle || '2D Reusable Puppet Rig',
    characterConsistencyRules: [
      'Preserve primary outfit hex palette, silhouette, and heightScale across all scenes',
      'Assign one consistent voiceId per characterId across the entire episode',
      'Lock non-speaking characters mouth viseme to REST and show listening reaction blinks',
    ],
  };
}

interface ParsedStoryBeat {
  title: string;
  location: string;
  timeOfDay: StudioScene['timeOfDay'];
  narration: string;
  speakerHints: Array<{ nameHint: string; line: string; tone: DialogueTurn['emotionalTone']; action: StudioScene['action']; expression: StudioScene['expression'] }>;
  sfxKeyword: string;
  comedyMoment: boolean;
  emotionalMoment: boolean;
}

/**
 * AGENT 2 + AGENT 3: Story Writer + Screenwriter & Dialogue Specialist
 */
export async function runAgent2And3StoryScreenplay(params: {
  db: WorkstationDB;
  vault: SecretVault;
  run: AutonomousProductionRun;
  strategy: AutonomousProductionRun['creativeStrategy'];
}): Promise<{
  beats: ParsedStoryBeat[];
  rawStoryText: string;
}> {
  const sourceText = (params.run.storyInput || params.run.userPrompt || params.run.title).trim();
  const targetScenes = Math.max(4, Math.min(8, Math.round(params.run.targetDurationSec / 6)));

  const lines = sourceText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  // If complete script or rich multi-sentence story provided, preserve every narrative beat faithfully!
  if (params.strategy.storyClassification === 'complete_script') {
    const sentences = sourceText
      .split(/(?<=[.।!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 4);

    const grouped: string[] = [];
    const chunkSize = Math.max(1, Math.ceil(sentences.length / targetScenes));
    for (let i = 0; i < sentences.length; i += chunkSize) {
      grouped.push(sentences.slice(i, i + chunkSize).join(' '));
    }
    const beats: ParsedStoryBeat[] = grouped.slice(0, Math.max(4, targetScenes)).map((chunk, idx) => {
      const lower = chunk.toLowerCase();
      const loc =
        /school|classroom|academy/.test(lower)
          ? 'Village Schoolyard'
          : /river|stream|bridge|water|brook/.test(lower)
            ? 'Mountain Stream Bridge'
            : /forest|pine|jungle|trail|woods/.test(lower)
              ? 'Pine Forest Trail'
              : /meadow|festival|garden|park/.test(lower)
                ? 'Sunny Village Meadow'
                : /home|house|kitchen|courtyard|village/.test(lower)
                  ? 'Himalayan Village Courtyard'
                  : /hill|peak|star|sunset|camp/.test(lower)
                    ? 'Starry Hilltop Overlook'
                    : idx % 3 === 0
                      ? 'Himalayan Village Courtyard'
                      : idx % 3 === 1
                        ? 'Pine Forest Trail'
                        : 'Mountain Stream Bridge';

      const timeOfDay: StudioScene['timeOfDay'] =
        /night|star|moon|bedtime/.test(lower)
          ? 'night'
          : /evening|sunset|dusk/.test(lower)
            ? 'evening'
            : /afternoon|noon/.test(lower)
              ? 'afternoon'
              : 'morning';

      const action: StudioScene['action'] =
        /run|sprint|chase|rush/.test(lower)
          ? 'run'
          : /walk|stroll|hike|path/.test(lower)
            ? 'walk'
            : /jump|leap|hop|splash/.test(lower)
              ? 'jump'
              : /dance|celebrate|cheer/.test(lower)
                ? 'dance'
                : /wave|greet|hello|namaste/.test(lower)
                  ? 'wave'
                  : 'talk';

      const expression: StudioScene['expression'] =
        /laugh|giggle|funny|silly|slip|comed/.test(lower)
          ? 'happy'
          : /cry|sad|worried|scared|lost|tear/.test(lower)
            ? 'surprised'
            : /wonder|curious|why|what|find|look/.test(lower)
              ? 'curious'
              : /hooray|yay|excited|found|bright/.test(lower)
                ? 'excited'
                : 'calm';

      const dialogueParts = chunk
        .split(/(?<=[.।!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const speakerHints = (dialogueParts.length >= 2 ? dialogueParts.slice(0, 2) : [chunk]).map((line, lineIdx) => {
        const prefixMatch = line.match(/^([A-Z\u0900-\u097F][\w\u0900-\u097F\s]{1,22}):\s*(.+)$/);
        const cleanedLine = prefixMatch ? prefixMatch[2].trim() : line;
        const nameHint = prefixMatch ? prefixMatch[1].trim() : lineIdx === 0 ? 'hero' : 'friend';
        return {
          nameHint,
          line: cleanedLine,
          tone: (expression === 'surprised'
            ? 'surprised'
            : expression === 'excited'
              ? 'excited'
              : /laugh|funny|oops|splash/.test(cleanedLine.toLowerCase())
                ? 'comedic'
                : 'cheerful') as DialogueTurn['emotionalTone'],
          action: lineIdx === 0 ? action : 'talk',
          expression,
        };
      });

      return {
        title: `Scene ${idx + 1}: ${loc}`,
        location: loc,
        timeOfDay,
        narration: idx === grouped.length - 1 ? `Moral: ${params.strategy.moralLesson}` : '',
        speakerHints,
        sfxKeyword:
          action === 'run' || action === 'walk'
            ? 'footsteps'
            : loc.includes('Stream')
              ? 'water'
              : /laugh|funny|oops|splash/.test(lower)
                ? 'comedy_boing'
                : 'birds',
        comedyMoment: /laugh|funny|silly|splash|slip|comed/.test(lower),
        emotionalMoment: /cry|sad|worried|kind|hug|help|moral|thank/.test(lower),
      };
    });

    return { beats, rawStoryText: sourceText };
  }

  // Try Live LLM enhancement if available, otherwise rich deterministic structured story writer
  const llm = await runCachedAgentBrainPrompt({
    db: params.db,
    vault: params.vault,
    taskRole: 'story_writing',
    prompt: `Write a ${targetScenes}-scene animated children's cartoon script for "${params.run.title}" (${params.run.preferredLanguage}). Include beginning, comedy, emotional reaction, conflict, resolution, moral: ${params.strategy.moralLesson}. Prompt: ${sourceText}`,
    systemContext: 'You are Agent 2 (Story Writer) & Agent 3 (Screenwriter). Preserve user intent.',
  });

  const isNepali = params.run.preferredLanguage === 'nepali';
  const isBilingual = params.run.preferredLanguage === 'bilingual';

  const storySeeds: ParsedStoryBeat[] = [
    {
      title: 'Scene 1: Morning Village Greeting',
      location: 'Himalayan Village Courtyard',
      timeOfDay: 'morning',
      narration: isNepali
        ? `"${params.run.title}" को कथा बिहानीको उज्यालो गाउँबाट सुरु हुन्छ।`
        : `Our story "${params.run.title}" begins in a sunlit mountain village.`,
      speakerHints: [
        {
          nameHint: 'hero',
          line: isNepali
            ? `नमस्ते साथीहरू! आज "${params.run.title}" को यात्रामा सँगै जाऔं है!`
            : isBilingual
              ? `नमस्ते साथीहरू! Good morning! Let's begin our adventure for "${params.run.title}"!`
              : `Good morning friends! Who is ready for our adventure in "${params.run.title}"?`,
          tone: 'cheerful',
          action: 'wave',
          expression: 'happy',
        },
        {
          nameHint: 'friend',
          line: isNepali
            ? 'म तयार छु! खोलाको पुलमा अनौठो आवाज आएको छ, हेर्न जाऔं।'
            : 'Wait for me! I heard a cheerful mystery down by the forest trail!',
          tone: 'excited',
          action: 'talk',
          expression: 'curious',
        },
      ],
      sfxKeyword: 'birds',
      comedyMoment: false,
      emotionalMoment: false,
    },
    {
      title: 'Scene 2: Walk Along the Pine Trail (Comedy Beat)',
      location: 'Pine Forest Trail',
      timeOfDay: 'morning',
      narration: '',
      speakerHints: [
        {
          nameHint: 'hero',
          line: isNepali
            ? 'बिस्तारै हिंडौं है, बाटोमा चिप्लो पात र चकचके हाँस लुकेका छन्!'
            : isBilingual
              ? 'बिस्तारै हिंडौं! Watch your step on the mossy pine stones—whoops!'
              : 'Watch your step along the pine trail—whoops, did that pinecone just bounce?!',
          tone: 'comedic',
          action: 'walk',
          expression: 'curious',
        },
        {
          nameHint: 'animal',
          line: isNepali
            ? 'हाहा! मेरो टोपी उफ्रिएर रुखमा बस्यो नि!'
            : 'Haha! Boing! My little berry basket bounced right onto my nose!',
          tone: 'comedic',
          action: 'jump',
          expression: 'happy',
        },
      ],
      sfxKeyword: 'comedy_boing',
      comedyMoment: true,
      emotionalMoment: false,
    },
    {
      title: 'Scene 3: Emotional Dilemma at the Stream Bridge',
      location: 'Mountain Stream Bridge',
      timeOfDay: 'afternoon',
      narration: '',
      speakerHints: [
        {
          nameHint: 'animal',
          line: isNepali
            ? 'ओहो! सानो चराको गुँड हावाले हल्लिएको रहेछ, म त डराएँ नि!'
            : 'Oh no! Look at the rushing stream—someone dropped their lantern across the bridge!',
          tone: 'sad',
          action: 'talk',
          expression: 'surprised',
        },
        {
          nameHint: 'friend',
          line: isNepali
            ? 'नडराऊ साथी, हामी मिलेर बिस्तारै सुरक्षित ठाउँमा राखौंला।'
            : isBilingual
              ? 'नडराऊ साथी! Take a deep breath—when we hold hands and help together, we are strong.'
              : 'Do not worry, friend. Teamwork and calm steps will help us rescue it safely!',
          tone: 'warm',
          action: 'talk',
          expression: 'calm',
        },
      ],
      sfxKeyword: 'water',
      comedyMoment: false,
      emotionalMoment: true,
    },
    {
      title: 'Scene 4: Team Dash & Resolution Celebration',
      location: 'Sunny Village Meadow',
      timeOfDay: 'evening',
      narration: `Moral: ${params.strategy.moralLesson}`,
      speakerHints: [
        {
          nameHint: 'hero',
          line: isNepali
            ? 'स्याबास! सानो सहयोग र मिलनसार मनले सबैको मुहार उज्यालो बनायो।'
            : isBilingual
              ? `स्याबास साथीहरू! Hooray! Remember: ${params.strategy.moralLesson}`
              : `Hooray! Helping together turned fear into joy! ${params.strategy.moralLesson}`,
          tone: 'excited',
          action: 'dance',
          expression: 'excited',
        },
        {
          nameHint: 'friend',
          line: isNepali
            ? 'साँचै हो, मित्रता नै सबैभन्दा ठूलो शक्ति हो!'
            : 'True friendship and kindness always find a bright way home!',
          tone: 'warm',
          action: 'wave',
          expression: 'happy',
        },
      ],
      sfxKeyword: 'chime',
      comedyMoment: false,
      emotionalMoment: true,
    },
  ];

  // If LLM returned useful numbered lines, log provenance while preserving deterministic structured dialogue turns
  const combinedText = llm.liveLlmUsed ? `${sourceText}\n\n${llm.output}` : sourceText;
  return {
    beats: storySeeds.slice(0, targetScenes),
    rawStoryText: combinedText,
  };
}

/**
 * AGENT 6: Character & Asset Director
 * Searches offline library first, then online asset adapters, creating reusable rigs while never swapping identity mid-story.
 */
export async function runAgent6CharacterAndAssetDirector(params: {
  db: WorkstationDB;
  run: AutonomousProductionRun;
  beats: ParsedStoryBeat[];
  rawStoryText: string;
}): Promise<{
  characters: CharacterRig[];
  profiles: AutoCharacterProfile[];
  assetManifest: AutoAssetManifestEntry[];
  assetIds: string[];
}> {
  const existingChars = params.db.getCharacters();
  const existingAssets = params.db.getAssets();
  const existingEnvs = params.db.getEnvironments();
  const allowLive = !params.db.getSettings().offlineMode;
  const now = new Date().toISOString();

  const text = `${params.run.title} ${params.run.userPrompt} ${params.rawStoryText}`.toLowerCase();
  const wantsStickman =
    params.run.animationStyle.toLowerCase().includes('stickman') || /stickman|parkour|martial/.test(text);

  // Guarantee at least: 1 human hero, 1 human supporting character, 1 animal/bird character (or matching requested cast)
  const chosen: CharacterRig[] = [];
  const newlyCreatedIds = new Set<string>();

  if (wantsStickman) {
    const stickHero = existingChars.find((c) => c.id === 'rig-stick-kiran' || c.species === 'stickman');
    if (stickHero) chosen.push(stickHero);
  }

  const humanHero = existingChars.find((c) => c.id === 'rig-muna-girl') || existingChars.find((c) => c.species === 'human');
  if (humanHero && !chosen.some((c) => c.id === humanHero.id)) chosen.push(humanHero);

  // Look for a human supporting character (teacher/friend/elder) or create reusable one
  let supportingHuman = existingChars.find(
    (c) => c.species === 'human' && !chosen.some((x) => x.id === c.id)
  );
  if (!supportingHuman) {
    // Search online characters safely or synthesize reusable character rig
    const search = await searchOnlineCharacters('village friend teacher nepali', allowLive);
    const pick = search.candidates[0];
    supportingHuman = {
      id: 'rig-sagar-friend',
      name: /teacher|guru/.test(text) ? 'Guru Sagar (सागर)' : 'Raju (राजु)',
      species: 'human',
      rigStyle: 'puppet_2d',
      defaultPose: getDefaultSkeletonPose('human'),
      role: 'Supporting village friend',
      ageAppearance: '9 years old',
      personality: 'Cheerful, helpful, funny',
      proportions: 'Cartoon 1:4 head-to-body ratio',
      hairStyle: 'Short dark tousled hair with Nepali Dhaka cap',
      accessories: ['Dhaka topi cap', 'Trail compass'],
      heightScale: 1.0,
      speakingStyle: 'Warm, upbeat supporting friend voice',
      palette: { primary: '#2563EB', secondary: '#F59E0B', skinOrFur: '#E5B495', accent: '#10B981' },
      outfit: pick?.outfit || 'Blue hillside jacket with striped Dhaka topi cap',
      voiceId: 'voice-ne-sagar',
      language: params.run.preferredLanguage === 'english' ? 'english' : 'bilingual',
      actions: ['talk', 'walk', 'run', 'wave', 'jump', 'dance'],
      expressions: ['happy', 'curious', 'surprised', 'calm', 'excited'],
      visemes: ['REST', 'A', 'E', 'I', 'O', 'U', 'M'],
      views: { front: true, threeQuarter: true, side: true, back: false, closeUp: true, expressionSheet: true },
      parts: ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth', 'Outfit'],
      readiness: calculateCharacterReadiness({ views: { front: true, threeQuarter: true, side: true, back: false, closeUp: true, expressionSheet: true }, parts: ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth', 'Outfit'], expressions: ['happy', 'curious', 'surprised', 'calm'], visemes: ['REST', 'A', 'E', 'I', 'O', 'U', 'M'] }, []),
      rigValidated: true,
      identityNotes: 'Created by Agent 6 as reusable human supporting character; preserves blue jacket and Dhaka topi.',
      assetIds: [],
      createdAt: now,
    };
    params.db.upsertCharacter(supportingHuman);
    newlyCreatedIds.add(supportingHuman.id);
  }
  if (!chosen.some((c) => c.id === supportingHuman!.id)) chosen.push(supportingHuman);

  // Look for animal or bird character
  const animalMatch = existingChars.find(
    (c) => (c.species === 'animal' || c.species === 'bird') && !chosen.some((x) => x.id === c.id)
  );
  if (animalMatch) {
    chosen.push(animalMatch);
  } else {
    const birdSearch = await searchOnlineCharacters('himalayan mountain bear bird', allowLive);
    const birdPick = birdSearch.candidates[0];
    const fallbackAnimal: CharacterRig = {
      id: 'rig-bhalu-bear',
      name: birdPick?.name || 'Bhalu Dai',
      species: 'animal',
      rigStyle: 'puppet_2d',
      defaultPose: getDefaultSkeletonPose('animal'),
      role: 'Animal companion',
      ageAppearance: 'Friendly bear',
      personality: 'Gentle, humorous, loyal',
      proportions: 'Rounded 2D animal rig',
      hairStyle: 'Soft rounded bear ears',
      accessories: ['Berry satchel'],
      heightScale: 1.15,
      speakingStyle: 'Warm, deep animal companion voice',
      palette: { primary: '#78350F', secondary: '#D97706', skinOrFur: '#92400E', accent: '#10B981' },
      outfit: 'Green woven vest',
      voiceId: 'voice-ne-bhalu',
      language: 'bilingual',
      actions: ['talk', 'walk', 'wave', 'jump', 'dance'],
      expressions: ['happy', 'curious', 'surprised', 'calm', 'excited'],
      visemes: ['REST', 'A', 'E', 'I', 'O', 'U', 'M'],
      views: { front: true, threeQuarter: true, side: true, back: false, closeUp: true, expressionSheet: true },
      parts: ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Ears', 'Eyes', 'Mouth'],
      readiness: calculateCharacterReadiness({ views: { front: true, threeQuarter: true, side: true, back: false, closeUp: true, expressionSheet: true }, parts: ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Ears', 'Eyes', 'Mouth'], expressions: ['happy', 'curious', 'surprised', 'calm'], visemes: ['REST', 'A', 'E', 'I', 'O', 'U', 'M'] }, []),
      rigValidated: true,
      identityNotes: 'Reusable animal companion rig.',
      assetIds: [],
      createdAt: now,
    };
    params.db.upsertCharacter(fallbackAnimal);
    newlyCreatedIds.add(fallbackAnimal.id);
    chosen.push(fallbackAnimal);
  }

  // Ensure every beat location has an environment / verified background asset
  const assetManifest: AutoAssetManifestEntry[] = [];
  const linkedAssetIds: string[] = [];
  const distinctLocations = Array.from(new Set(params.beats.map((b) => b.location)));

  for (const loc of distinctLocations) {
    const existingEnv = existingEnvs.find((e) => e.name.toLowerCase().includes(loc.split(' ')[0].toLowerCase()));
    let bgAsset = existingAssets.find(
      (a) => a.category === 'background' && a.title.toLowerCase().includes(loc.split(' ')[0].toLowerCase())
    );
    if (!bgAsset) {
      const search = await searchOnlineBackgrounds(loc, allowLive);
      const pickBg = search.candidates[0];
      if (pickBg) {
        const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="${pickBg.skyColor}"/><rect y="122" width="320" height="58" fill="${pickBg.groundColor}"/></svg>`;
        const sanitized = sanitizeSvgContent(rawSvg);
        if (sanitized.safe) {
          const sha256 = sha256Buffer(`${loc}:${sanitized.sanitizedSvg}`);
          const id = `asset-auto-bg-${sha256.slice(0, 10)}`;
          bgAsset = {
            id,
            title: loc,
            description: pickBg.description,
            category: 'background',
            format: 'svg',
            style: '2D Layered Cartoon Backdrop',
            orientation: 'landscape',
            sourceAdapter: pickBg.sourceAdapter,
            sourceUrl: pickBg.sourceUrl,
            author: pickBg.author,
            licenseName: pickBg.licenseName,
            attributionText: `${loc} by ${pickBg.author} (${pickBg.licenseName})`,
            commercialUse: classifyLicenseCommercial(pickBg.licenseName).commercialUse,
            modificationAllowed: true,
            redistributionNote: 'Created/cached by Agent 6 in isolated Workspaces/Assets.',
            quarantined: false,
            sanitized: true,
            sha256,
            fileSizeBytes: Buffer.byteLength(sanitized.sanitizedSvg, 'utf8'),
            animationSuitable: true,
            tags: pickBg.tags,
            previewDataUrl: svgToDataUrl(sanitized.sanitizedSvg),
            localPath: `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${id}.svg`,
            collection: 'Online Backgrounds',
            favorite: false,
            usageCount: 1,
            status: 'downloaded',
            downloadedAt: now,
          };
          params.db.upsertAsset(bgAsset);
        }
      }
    }

    if (bgAsset) {
      linkedAssetIds.push(bgAsset.id);
      assetManifest.push({
        id: bgAsset.id,
        name: bgAsset.title,
        category: 'environment',
        source: bgAsset.sourceAdapter,
        license: bgAsset.licenseName,
        pathOrUrl: bgAsset.localPath || bgAsset.sourceUrl,
        reusable: true,
        animatedCapable: true,
      });
    } else if (existingEnv) {
      assetManifest.push({
        id: existingEnv.id,
        name: existingEnv.name,
        category: 'environment',
        source: 'Offline Environment Library',
        license: 'CC0 1.0 Studio Built-in',
        pathOrUrl: 'Workstation Built-in Procedural Environment',
        reusable: true,
        animatedCapable: true,
      });
    }
  }

  const profiles: AutoCharacterProfile[] = chosen.map((c) => {
    const rigType: AutoCharacterProfile['rigType'] =
      c.species === 'stickman' || c.rigStyle === 'stickman_pro'
        ? 'stickman_pro'
        : c.parts.length >= 6 && c.visemes.length >= 5
          ? 'puppet_2d'
          : 'static_sprite_fallback';
    const limitationNote =
      rigType === 'static_sprite_fallback'
        ? 'Static sprite lacks separated limb layers; bound to procedural squash/bounce fallback.'
        : !c.views.back
          ? 'Back-turn walk uses 3/4 turnaround approximation (back view not drawn).'
          : undefined;

    assetManifest.push({
      id: c.id,
      name: c.name,
      category: 'character_rig',
      source: newlyCreatedIds.has(c.id) ? 'Agent 6 Reusable Rig Creator' : 'Offline Character Library',
      license: 'Studio Reusable Rig (MIT/CC0)',
      pathOrUrl: `Workspaces/Characters/${c.id}`,
      reusable: true,
      animatedCapable: rigType !== 'static_sprite_fallback',
      limitationNote,
    });

    return {
      characterId: c.id,
      name: c.name,
      species: c.species,
      appearance: `${c.ageAppearance}, ${c.hairStyle}`,
      proportions: c.proportions,
      clothing: c.outfit,
      palette: c.palette,
      facialFeatures: `Expressive eyes, animated eyebrows, ${c.visemes.length}-shape mouth visemes`,
      voiceId: c.voiceId,
      personality: c.personality,
      animationCapabilities: c.actions,
      rigType,
      limitationNote,
      expressionLibrary: c.expressions,
      newlyCreated: newlyCreatedIds.has(c.id),
    };
  });

  return {
    characters: chosen,
    profiles,
    assetManifest,
    assetIds: Array.from(new Set(linkedAssetIds)),
  };
}

/**
 * AGENT 4 + 5 + 7 + 8 + 9 + 10:
 * Builds complete StudioProject scenes + rich DirectorSceneDirectives (varied shots, 12 animation principles,
 * speaker-locked dialogue turns, consistent voices, IK keyframes, and SFX/music design).
 */
export function buildDirectedProductionBlueprint(params: {
  run: AutonomousProductionRun;
  beats: ParsedStoryBeat[];
  characters: CharacterRig[];
  voices: VoiceProfile[];
  soundLibrary: SoundEffectItem[];
  environments: EnvironmentPreset[];
}): {
  scenes: StudioScene[];
  directives: DirectorSceneDirective[];
} {
  const { run, beats, characters, voices } = params;
  const hero = characters[0];
  const friend = characters[1] || hero;
  const animal = characters[2] || friend;

  // Assign distinct voices per characterId and lock them consistently across every scene
  const characterVoiceMap = new Map<string, string>();
  for (const ch of characters) {
    let vId = ch.voiceId;
    if (run.preferredLanguage === 'english') {
      vId = ch.species === 'animal' ? 'voice-en-leo' : 'voice-en-amy';
    } else if (!voices.some((v) => v.id === vId)) {
      vId = ch.species === 'animal' ? 'voice-ne-bhalu' : ch.species === 'bird' ? 'voice-ne-muna' : 'voice-ne-sagar';
    }
    characterVoiceMap.set(ch.id, vId);
  }

  // Diverse camera shot choreography across scenes — never repeat same shot back-to-back!
  const variedShots: CameraShotKind[] = [
    'wide_establishing',
    'tracking',
    'two_shot',
    'medium_close_up',
    'over_shoulder',
    'reaction',
    'dynamic_action',
    'dolly',
  ];

  const perSceneDur = Math.max(4, Math.round(run.targetDurationSec / Math.max(1, beats.length)));
  const useStickman =
    run.animationStyle.toLowerCase().includes('stickman') ||
    characters.some((c) => c.species === 'stickman' || c.rigStyle === 'stickman_pro');

  const scenes: StudioScene[] = [];
  const directives: DirectorSceneDirective[] = [];

  beats.forEach((beat, idx) => {
    const sceneId = `scene-${idx + 1}`;
    const shotKind: CameraShotKind = variedShots[idx % variedShots.length];
    const transition: StudioScene['transition'] = idx === 0 ? 'crossfade' : idx % 2 === 1 ? 'cut' : 'crossfade';

    // Map speakers from hints reliably
    const turns: DialogueTurn[] = [];
    const turnCount = Math.max(1, beat.speakerHints.length);
    const turnDur = Number((perSceneDur / turnCount).toFixed(2));

    beat.speakerHints.forEach((hint, tIdx) => {
      let speaker = hero;
      const nh = hint.nameHint.toLowerCase();
      if (nh.includes('animal') || nh.includes('bear') || nh.includes('bird') || nh.includes('bhalu') || nh.includes('chari')) {
        speaker = animal;
      } else if (nh.includes('friend') || nh.includes('raju') || nh.includes('sagar') || nh.includes('guru')) {
        speaker = friend;
      } else {
        const matched = characters.find((c) => c.name.toLowerCase().includes(nh));
        if (matched) speaker = matched;
        else if (tIdx % 3 === 1) speaker = friend;
        else if (tIdx % 3 === 2) speaker = animal;
      }

      const startSec = Number((tIdx * turnDur).toFixed(2));
      const endSec = Number(Math.min(perSceneDur, (tIdx + 1) * turnDur).toFixed(2));
      const voiceId = characterVoiceMap.get(speaker.id) || speaker.voiceId;
      const lang: DialogueTurn['language'] = /[\u0900-\u097F]/.test(hint.line)
        ? /[a-zA-Z]{4,}/.test(hint.line)
          ? 'mixed'
          : 'nepali'
        : 'english';

      turns.push({
        id: `turn-${idx + 1}-${tIdx + 1}`,
        characterId: speaker.id,
        characterName: speaker.name,
        text: hint.line,
        language: lang,
        emotionalTone: hint.tone,
        speakingSpeed: hint.tone === 'excited' || hint.tone === 'comedic' ? 1.08 : hint.tone === 'calm' ? 0.92 : 1.0,
        voiceId,
        startSec,
        endSec,
        facialExpression: hint.expression,
        bodyGesture: hint.action,
      });
    });

    const sceneChars = Array.from(
      new Set([
        ...turns.map((t) => t.characterId),
        idx === 0 ? friend.id : animal.id,
      ])
    ).slice(0, 3);

    const leadTurn = turns[0];
    const combinedDialogue = turns.map((t) => t.text).join(' ');
    const legacyCam: StudioScene['camera'] =
      shotKind === 'close_up' || shotKind === 'medium_close_up' || shotKind === 'extreme_close_up'
        ? 'close_up'
        : shotKind === 'pan' || shotKind === 'tracking'
          ? 'pan_left'
          : shotKind === 'dolly' || shotKind === 'zoom'
            ? 'zoom_in'
            : shotKind === 'wide_establishing' || shotKind === 'extreme_wide'
              ? 'wide'
              : 'medium';

    const legacyShotType: StudioScene['shotType'] =
      shotKind === 'wide_establishing'
        ? 'establishing'
        : shotKind === 'extreme_wide' || shotKind === 'full_body' || shotKind === 'tracking' || shotKind === 'pan' || shotKind === 'follow'
          ? 'wide'
          : shotKind === 'over_shoulder'
            ? 'over_shoulder'
            : shotKind === 'two_shot'
              ? 'two_shot'
              : shotKind === 'reaction'
                ? 'reaction'
                : shotKind === 'close_up' || shotKind === 'medium_close_up'
                  ? 'close_up'
                  : shotKind === 'extreme_close_up'
                    ? 'extreme_close_up'
                    : 'medium';

    const autoPreset =
      leadTurn.bodyGesture === 'walk'
        ? 'walk_cycle_richard_williams'
        : leadTurn.bodyGesture === 'run'
          ? 'run_athletic_stride'
          : leadTurn.bodyGesture === 'jump'
            ? 'jump_squash_stretch'
            : leadTurn.bodyGesture === 'dance'
              ? 'stickman_combo'
              : 'dramatic_reveal_wave';

    const sceneObj: StudioScene = {
      id: sceneId,
      index: idx + 1,
      title: beat.title,
      durationSec: perSceneDur,
      background: beat.location,
      location: beat.location,
      timeOfDay: beat.timeOfDay,
      lighting:
        beat.timeOfDay === 'night'
          ? 'Lantern rim light with starry twilight'
          : beat.timeOfDay === 'evening'
            ? 'Warm golden sunset bounce light'
            : beat.timeOfDay === 'afternoon'
              ? 'Crisp mountain afternoon sun'
              : 'Warm morning sunlight',
      props:
        beat.location.includes('Stream')
          ? ['Wooden Bridge', 'Lantern']
          : beat.location.includes('Forest')
            ? ['Pine Trees', 'Berry Satchel']
            : ['Prayer Flags', 'Stone Bench'],
      shotType: legacyShotType,
      transition,
      camera: legacyCam,
      characterIds: sceneChars,
      action: leadTurn.bodyGesture,
      expression: leadTurn.facialExpression,
      dialogue: combinedDialogue,
      narration: beat.narration,
      language: run.preferredLanguage === 'english' ? 'english' : 'nepali',
      sfx: beat.sfxKeyword,
      ambience: beat.location.includes('Stream') ? 'Mountain river stream & birds' : 'Himalayan breeze & village birdsong',
      fps: 12,
      exposureHold: 2,
      onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
      groundLock: true,
      groundY: 174,
      keyframes: useStickman ? generateProPresetKeyframes(autoPreset) : undefined,
      phonemes: buildPhonemesForText(combinedDialogue, perSceneDur),
    };

    const sfxCues: DirectorSfxCue[] = [];
    if (leadTurn.bodyGesture === 'walk' || leadTurn.bodyGesture === 'run') {
      sfxCues.push({ timeSec: 0.4, category: 'footsteps', label: 'Trail footsteps', intensity: 0.55 });
    }
    if (beat.comedyMoment) {
      sfxCues.push({ timeSec: Number((perSceneDur * 0.45).toFixed(2)), category: 'comedy_boing', label: 'Comedy bounce spring', intensity: 0.68 });
      sfxCues.push({ timeSec: Number((perSceneDur * 0.65).toFixed(2)), category: 'laughter', label: 'Cheerful giggle chime', intensity: 0.5 });
    }
    if (beat.location.includes('Stream')) {
      sfxCues.push({ timeSec: 0.2, category: 'water', label: 'Mountain brook splash', intensity: 0.42 });
    }
    if (idx === beats.length - 1) {
      sfxCues.push({ timeSec: 0.3, category: 'chime', label: 'Warm resolution bell chime', intensity: 0.6 });
    }

    const listenerId = sceneChars.find((id) => id !== leadTurn.characterId) || leadTurn.characterId;
    const directive: DirectorSceneDirective = {
      sceneId,
      index: idx + 1,
      title: beat.title,
      audienceFocus: `${leadTurn.characterName} delivering key story beat in ${beat.location}`,
      emotionalGoal: beat.comedyMoment ? 'Playful laughter & energy' : beat.emotionalMoment ? 'Heartfelt empathy & moral warmth' : 'Wonder & curiosity',
      foregroundAction: `${leadTurn.characterName} performs "${leadTurn.bodyGesture}" with expressive mouth visemes while ${listenerId} reacts.`,
      backgroundAction: 'Drifting clouds, swaying mountain light, and gentle parallax trees.',
      animationPrinciples: ['anticipation', 'squash_and_stretch', 'timing_and_spacing', 'follow_through', 'overlapping_action', 'staging', 'appeal'],
      movementBeats: [
        { timeSec: 0, characterId: leadTurn.characterId, state: 'enter', action: leadTurn.bodyGesture === 'talk' ? 'walk' : leadTurn.bodyGesture },
        { timeSec: Number((perSceneDur * 0.35).toFixed(2)), characterId: leadTurn.characterId, state: 'move', action: leadTurn.bodyGesture },
        { timeSec: Number((perSceneDur * 0.72).toFixed(2)), characterId: listenerId, state: 'react', action: turns[1]?.bodyGesture || 'wave' },
      ],
      reactionBeat: {
        timeSec: Number((perSceneDur * 0.6).toFixed(2)),
        characterId: listenerId,
        expression: turns[1]?.facialExpression || 'curious',
      },
      cinematography: {
        shotType: shotKind,
        cameraPosition: shotKind.includes('close') ? 'Intimate character plane' : 'Balanced 3/4 stage vista',
        cameraAngle: shotKind === 'dynamic_action' ? 'low_angle' : shotKind === 'wide_establishing' ? 'high_angle' : 'eye_level',
        cameraMovement:
          shotKind === 'tracking'
            ? 'tracking'
            : shotKind === 'pan'
              ? 'pan_right'
              : shotKind === 'dolly' || shotKind === 'zoom'
                ? 'dolly_in'
                : shotKind === 'follow'
                  ? 'follow'
                  : 'static',
        subjectFraming: sceneChars.length > 1 ? 'Rule-of-thirds two-character conversational framing' : 'Centered hero silhouette with headroom',
        transitionIn: idx === 0 ? 'crossfade' : transition,
        transitionOut: 'crossfade',
      },
      soundPlan: {
        ambienceType: beat.location.includes('Stream')
          ? 'stream_water'
          : beat.location.includes('Forest')
            ? 'forest_wind'
            : beat.timeOfDay === 'night'
              ? 'night_crickets'
              : 'village_birds',
        sfxCues,
        musicMood: beat.comedyMoment ? 'curious_marimba' : idx === beats.length - 1 ? 'triumph_finale' : 'warm_flute',
        musicVolume: 0.22,
      },
      dialogueTurns: turns,
      cachedIntermediate: {
        renderStatus: 'pending',
        qcNotes: [],
      },
    };

    scenes.push(sceneObj);
    directives.push(directive);
  });

  return { scenes, directives };
}
