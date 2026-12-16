import fs from 'node:fs';
import path from 'node:path';
import {
  AutoStageId,
  AutonomousProductionRun,
  BrandWatermarkConfig,
  DirectorAgentId,
  OriginalAdaptationBrief,
  StudioProject,
} from '../../src/types/workstation.js';
import { WorkstationDB } from '../db.js';
import { SecretVault } from '../security.js';
import { buildProjectCredits, buildStages, buildSubtitlesForProject, runContinuityCheck } from '../studio-engine.js';
import {
  buildDirectedProductionBlueprint,
  runAgent1CreativeDirector,
  runAgent2And3StoryScreenplay,
  runAgent6CharacterAndAssetDirector,
} from './agents.js';
import { renderAndVerifyAutonomousProduction } from './renderer-qc.js';

export const AUTO_STAGE_DEFS: Array<{ id: AutoStageId; label: string; agent: DirectorAgentId; agentName: string }> = [
  { id: 'story_development', label: 'Story development', agent: 'agent_1_creative_director', agentName: 'Agent 1 · Executive Creative Director' },
  { id: 'screenplay', label: 'Screenplay writing', agent: 'agent_2_story_writer', agentName: 'Agent 2 · Professional Story Writer' },
  { id: 'dialogue_generation', label: 'Dialogue generation', agent: 'agent_3_screenwriter', agentName: 'Agent 3 · Screenwriter & Dialogue' },
  { id: 'character_creation', label: 'Character casting & rigs', agent: 'agent_6_character_asset_director', agentName: 'Agent 6 · Character & Asset Director' },
  { id: 'asset_preparation', label: 'Environment & asset prep', agent: 'agent_6_character_asset_director', agentName: 'Agent 6 · Character & Asset Director' },
  { id: 'storyboard', label: 'Storyboard & cinematography', agent: 'agent_5_cinematographer', agentName: 'Agent 5 · Professional Cinematographer' },
  { id: 'voice_acting', label: 'Voice assignment & acting', agent: 'agent_8_voice_director', agentName: 'Agent 8 · Voice Director' },
  { id: 'lipsync_generation', label: 'Phoneme & lip-sync timing', agent: 'agent_9_lipsync_specialist', agentName: 'Agent 9 · Lip-Sync Specialist' },
  { id: 'animation_planning', label: 'Animation principles & rigging', agent: 'agent_7_rigging_animator', agentName: 'Agent 7 · Rigging & Animation' },
  { id: 'scene_rendering', label: 'Scene animation passes', agent: 'agent_4_animation_director', agentName: 'Agent 4 · Animation Director' },
  { id: 'sound_design', label: 'Sound design & SFX mixing', agent: 'agent_10_sound_designer', agentName: 'Agent 10 · Sound Designer' },
  { id: 'video_editing', label: 'Multi-format video editing', agent: 'agent_11_video_editor', agentName: 'Agent 11 · Professional Video Editor' },
  { id: 'quality_control', label: 'Automated QC & repair', agent: 'agent_12_qc_director', agentName: 'Agent 12 · Quality Control Director' },
  { id: 'final_export', label: 'Final deliverables export', agent: 'agent_11_video_editor', agentName: 'Agent 11 · Professional Video Editor' },
];

export function createInitialAutonomousRun(params: {
  title: string;
  inputMode: AutonomousProductionRun['inputMode'];
  productionMode: AutonomousProductionRun['productionMode'];
  userPrompt: string;
  storyInput: string;
  preferredLanguage: AutonomousProductionRun['preferredLanguage'];
  aspectRatio: AutonomousProductionRun['aspectRatio'];
  qualityPreset: AutonomousProductionRun['qualityPreset'];
  exportFormatPreset?: AutonomousProductionRun['exportFormatPreset'];
  targetDurationSec: number;
  animationStyle: string;
  watermark?: BrandWatermarkConfig;
  referenceId?: string | null;
  referenceBrief?: OriginalAdaptationBrief | null;
}): AutonomousProductionRun {
  const now = new Date().toISOString();
  const id = `autorun-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    projectId: null,
    title: (params.title || 'Untitled Animated Episode').trim(),
    inputMode: params.inputMode,
    productionMode: params.productionMode,
    userPrompt: params.userPrompt.trim(),
    storyInput: params.storyInput.trim(),
    preferredLanguage: params.preferredLanguage,
    aspectRatio: params.aspectRatio,
    qualityPreset: params.qualityPreset,
    exportFormatPreset: params.exportFormatPreset,
    targetDurationSec: Math.max(12, Math.min(180, params.targetDurationSec || 24)),
    animationStyle: params.animationStyle || '2D Reusable Puppet Rig',
    watermark: params.watermark,
    status: 'running',
    pauseRequested: false,
    cancelRequested: false,
    currentStage: 'story_development',
    currentAgent: 'agent_1_creative_director',
    currentTask: 'Initializing autonomous production studio & checking creative brief...',
    progressPct: 3,
    etaSeconds: 18,
    stages: AUTO_STAGE_DEFS.map((d) => ({
      ...d,
      status: 'pending',
      summary: 'Queued',
    })),
    creativeStrategy: {
      targetAudience: 'Children & Families',
      visualDirection: params.animationStyle || '2D Reusable Puppet Rig',
      storyClassification: 'short_idea',
      moralLesson: 'Kindness and teamwork brighten every community.',
      animationStyle: params.animationStyle || '2D Reusable Puppet Rig',
      characterConsistencyRules: [],
    },
    characterProfiles: [],
    assetManifest: [],
    sceneDirectives: [],
    qcReport: null,
    deliverables: {},
    agentLogs: [
      {
        timestamp: now,
        agent: 'Studio Orchestrator',
        stage: 'story_development',
        level: 'info',
        message: `Started ${params.productionMode === 'full_auto' ? 'MODE A (Full Auto)' : 'MODE B (Pro Control)'} production "${params.title}".`,
      },
    ],
    referenceId: params.referenceId || null,
    referenceBrief: params.referenceBrief || null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
}

function appendLog(
  run: AutonomousProductionRun,
  agent: string,
  stage: string,
  level: 'info' | 'warn' | 'repair' | 'error',
  message: string
) {
  run.agentLogs.push({
    timestamp: new Date().toISOString(),
    agent,
    stage,
    level,
    message,
  });
  if (run.agentLogs.length > 160) run.agentLogs = run.agentLogs.slice(-160);
}

function markStage(
  run: AutonomousProductionRun,
  stageId: AutoStageId,
  status: 'running' | 'completed' | 'paused' | 'failed',
  summary: string,
  progressPct: number,
  etaSeconds: number
) {
  const now = new Date().toISOString();
  const stageObj = run.stages.find((s) => s.id === stageId);
  if (stageObj) {
    if (status === 'running' && !stageObj.startedAt) stageObj.startedAt = now;
    if (status === 'completed' || status === 'failed') stageObj.completedAt = now;
    stageObj.status = status;
    stageObj.summary = summary;
    run.currentStage = stageId;
    run.currentAgent = stageObj.agent;
  }
  run.currentTask = summary;
  run.progressPct = progressPct;
  run.etaSeconds = etaSeconds;
  run.updatedAt = now;
}

function checkPauseOrCancel(db: WorkstationDB, runId: string): 'ok' | 'pause' | 'cancel' {
  const latest = db.getAutonomousRun(runId);
  if (!latest) return 'cancel';
  if (latest.cancelRequested || latest.status === 'cancelled') return 'cancel';
  if (latest.pauseRequested || latest.status === 'paused') return 'pause';
  return 'ok';
}

export async function executeAutonomousProductionPipeline(params: {
  db: WorkstationDB;
  vault: SecretVault;
  outputDir: string;
  runId: string;
  stopAfterStoryboardForProControl?: boolean;
}): Promise<AutonomousProductionRun> {
  const { db, vault, outputDir, runId } = params;
  let run = db.getAutonomousRun(runId);
  if (!run) throw new Error('Autonomous run not found');

  const save = () => {
    run!.updatedAt = new Date().toISOString();
    db.upsertAutonomousRun(run!);
  };

  try {
    // STAGE 1: Creative Director
    if (run.stages.find((s) => s.id === 'story_development')?.status !== 'completed') {
      if (checkPauseOrCancel(db, runId) !== 'ok') return handleInterrupt(db, runId, save);
      markStage(run, 'story_development', 'running', 'Agent 1 analyzing prompt, audience, visual direction, and moral strategy...', 8, 16);
      save();
      run.creativeStrategy = await runAgent1CreativeDirector({ db, vault, run });
      appendLog(run, 'Agent 1 · Creative Director', 'story_development', 'info', `Strategy set (${run.creativeStrategy.storyClassification}) for ${run.creativeStrategy.targetAudience}.`);
      markStage(run, 'story_development', 'completed', `Classified as ${run.creativeStrategy.storyClassification}`, 14, 15);
      save();
    }

    // STAGE 2 & 3: Story Writer + Screenwriter & Dialogue
    let project = run.projectId ? db.getProject(run.projectId) : null;
    if (!project || run.stages.find((s) => s.id === 'dialogue_generation')?.status !== 'completed') {
      if (checkPauseOrCancel(db, runId) !== 'ok') return handleInterrupt(db, runId, save);
      markStage(run, 'screenplay', 'running', 'Agent 2 developing story arc (beginning, comedy, emotion, moral resolution)...', 20, 14);
      save();

      const storyPack = await runAgent2And3StoryScreenplay({ db, vault, run, strategy: run.creativeStrategy });
      appendLog(run, 'Agent 2 · Story Writer', 'screenplay', 'info', `Structured ${storyPack.beats.length} story beats across distinct locations.`);
      markStage(run, 'screenplay', 'completed', `Created ${storyPack.beats.length}-scene story arc`, 28, 13);

      markStage(run, 'dialogue_generation', 'running', 'Agent 3 writing character-attributed dialogue & emotional timing...', 32, 12);
      save();

      // STAGE 4 & 5: Character & Asset Director
      markStage(run, 'character_creation', 'running', 'Agent 6 resolving reusable characters & generating missing rigs...', 38, 11);
      save();
      const castPack = await runAgent6CharacterAndAssetDirector({
        db,
        run,
        beats: storyPack.beats,
        rawStoryText: storyPack.rawStoryText,
      });
      run.characterProfiles = castPack.profiles;
      run.assetManifest = castPack.assetManifest;
      appendLog(run, 'Agent 6 · Character & Asset Director', 'character_creation', 'info', `Cast locked (${castPack.characters.map((c) => c.name).join(', ')}) + ${castPack.assetIds.length} environment backdrop(s).`);
      markStage(run, 'character_creation', 'completed', `${castPack.characters.length} character rig(s) locked`, 44, 10);
      markStage(run, 'asset_preparation', 'completed', `${castPack.assetManifest.length} reusable asset entries ready`, 50, 9);
      save();

      if (checkPauseOrCancel(db, runId) !== 'ok') return handleInterrupt(db, runId, save);

      // STAGE 6, 7, 8, 9: Cinematographer + Animation Director + Voice/Lip-Sync Planning
      markStage(run, 'storyboard', 'running', 'Agent 5 & Agent 4 planning 18-shot camera variety, 12 animation principles & SFX...', 56, 8);
      save();

      const blueprint = buildDirectedProductionBlueprint({
        run,
        beats: storyPack.beats,
        characters: castPack.characters,
        voices: db.getVoices(),
        soundLibrary: db.getSoundLibrary(),
        environments: db.getEnvironments(),
      });
      run.sceneDirectives = blueprint.directives;

      const now = new Date().toISOString();
      const subtitles = buildSubtitlesForProject(blueprint.scenes);
      project = {
        id: `proj-auto-${run.id}`,
        title: run.title,
        creationMode: 'story',
        genre: 'Autonomous Directed Cartoon',
        moralLesson: run.creativeStrategy.moralLesson,
        targetAudience: run.creativeStrategy.targetAudience,
        seriesName: 'Auto Builder Studio',
        episodeNumber: 1,
        language: run.preferredLanguage,
        aspectRatio: run.aspectRatio,
        exportFormatPreset: run.exportFormatPreset,
        targetDurationSec: run.targetDurationSec,
        animationStyle: run.animationStyle,
        storyInput: storyPack.rawStoryText,
        characterPrompt: castPack.characters.map((c) => c.name).join(', '),
        characterIds: castPack.characters.map((c) => c.id),
        assetIds: castPack.assetIds,
        scenes: blueprint.scenes,
        subtitles,
        stages: buildStages(18),
        storyboardApproved: true,
        continuityIssues: [],
        assetCredits: buildProjectCredits(
          {
            id: `proj-auto-${run.id}`,
            assetIds: castPack.assetIds,
          } as StudioProject,
          db.getAssets()
        ),
        status: 'rendering',
        progress: 60,
        plannerSource: 'Autonomous 12-Agent Production Studio',
        outputVideoUrl: null,
        outputVideoVerticalUrl: null,
        outputVideoPath: null,
        audioMix: { dialoguePct: 90, ambiencePct: 35, musicPct: 22 },
        watermark: run.watermark,
        continuityVerified: true,
        referenceId: run.referenceId || null,
        referenceBrief: run.referenceBrief || null,
        createdAt: now,
        updatedAt: now,
      };

      const continuity = runContinuityCheck(project, db.getCharacters(), db.getAssets());
      project.continuityVerified = continuity.verified;
      project.continuityIssues = continuity.issues;
      db.upsertProject(project);
      run.projectId = project.id;

      markStage(run, 'dialogue_generation', 'completed', `Generated ${blueprint.directives.reduce((a, d) => a + d.dialogueTurns.length, 0)} speaker-locked dialogue turns`, 54, 8);
      markStage(run, 'storyboard', 'completed', `${blueprint.directives.length} varied cinematographer shots staged`, 62, 7);
      appendLog(run, 'Agent 5 · Cinematographer', 'storyboard', 'info', `Planned varied shot sequence: ${blueprint.directives.map((d) => d.cinematography.shotType).join(' -> ')}.`);
      save();

      // In Mode B (Pro Control), user can optionally inspect/edit storyboard before render if requested
      if (params.stopAfterStoryboardForProControl) {
        run.status = 'paused';
        run.currentTask = 'Paused cleanly at Storyboard Checkpoint (Mode B Professional Control). Review or edit scenes and click Resume.';
        db.upsertAutonomousRun(run);
        return run;
      }
    }

    if (checkPauseOrCancel(db, runId) !== 'ok') return handleInterrupt(db, runId, save);

    // STAGE 7..13: Voice Acting, Lip-Sync, Rigging, Scene Rendering, Sound Design, Editing & QC
    markStage(run, 'voice_acting', 'running', 'Agent 8 synthesizing multi-speaker Nepali/English voice tracks...', 68, 6);
    save();
    markStage(run, 'lipsync_generation', 'completed', 'Audio-RMS & Devanagari/English viseme envelopes extracted', 74, 5);
    markStage(run, 'animation_planning', 'completed', 'Skeletal poses, blinks, anticipation & follow-through curves bound', 78, 4);
    markStage(run, 'scene_rendering', 'running', 'Agent 4 & Agent 11 rendering animated scenes & mixing SFX...', 82, 4);
    save();

    if (checkPauseOrCancel(db, runId) !== 'ok') return handleInterrupt(db, runId, save);

    const renderRes = await renderAndVerifyAutonomousProduction({
      run,
      project,
      characters: db.getCharacters(),
      voices: db.getVoices(),
      outputDir,
      onLog: (agent, stage, level, msg) => {
        appendLog(run!, agent, stage, level, msg);
      },
    });

    markStage(run, 'voice_acting', 'completed', 'Character voices & dialogue turns rendered cleanly', 84, 3);
    markStage(run, 'scene_rendering', 'completed', `Rendered ${project.scenes.length} animated scenes`, 88, 2);
    markStage(run, 'sound_design', 'completed', 'Ducked music bed, village/stream ambience, and SFX mixed', 91, 2);
    markStage(run, 'video_editing', 'completed', 'Assembled multi-aspect H.264/AAC MP4 master(s)', 94, 1);
    markStage(run, 'quality_control', 'completed', `QC Score ${renderRes.qcReport.scorePct}% (${renderRes.qcReport.passed ? 'PASSED' : 'WARNINGS'})`, 97, 1);

    run.qcReport = renderRes.qcReport;

    // Export deliverable JSON artifacts alongside MP4 & SRT
    const artifactBase = `/api/autobuilder/runs/${encodeURIComponent(run.id)}/export`;
    run.deliverables = {
      video16x9Url: renderRes.video16x9Filename ? `/api/output/${renderRes.video16x9Filename}` : undefined,
      video9x16Url: renderRes.video9x16Filename ? `/api/output/${renderRes.video9x16Filename}` : undefined,
      srtUrl: `/api/output/${path.basename(renderRes.srtPath)}`,
      scriptJsonUrl: `${artifactBase}/script`,
      dialogueSheetUrl: `${artifactBase}/dialogue-sheet`,
      storyboardJsonUrl: `${artifactBase}/storyboard`,
      productionReportUrl: `${artifactBase}/production-report`,
      assetManifestUrl: `${artifactBase}/asset-manifest`,
    };

    // Update linked StudioProject so Video Studio / Projects tabs also show the finished episode
    project.outputVideoUrl = run.deliverables.video16x9Url || run.deliverables.video9x16Url || null;
    project.outputVideoVerticalUrl = run.deliverables.video9x16Url || null;
    project.outputVideoPath = renderRes.video16x9Path || renderRes.video9x16Path || null;
    project.status = 'completed';
    project.progress = 100;
    project.stages = buildStages(25);
    project.updatedAt = new Date().toISOString();
    db.upsertProject(project);

    // Ensure non-empty output manifest files exist on disk too for portable archive/QC
    const manifestJsonPath = path.join(outputDir, `${run.id}_production_report.json`);
    fs.writeFileSync(manifestJsonPath, JSON.stringify({ runId: run.id, title: run.title, qcReport: run.qcReport, deliverables: run.deliverables }, null, 2), 'utf8');

    markStage(run, 'final_export', 'completed', 'All animated MP4s, SRT subtitles, and production reports ready!', 100, 0);
    run.status = 'completed';
    run.completedAt = new Date().toISOString();
    appendLog(run, 'Agent 12 · QC Director', 'final_export', 'info', `Production complete! QC Score ${renderRes.qcReport.scorePct}%.`);
    save();

    db.addNotification({
      id: `notif-auto-${Date.now()}`,
      level: 'success',
      title: `Autonomous Production Ready: ${run.title}`,
      message: `Completed 12-agent pipeline (QC ${renderRes.qcReport.scorePct}%). MP4 & reports ready.`,
      targetSection: 'auto-builder',
      read: false,
      createdAt: new Date().toISOString(),
    });
    db.addAuditLog('INFO', 'AutoBuilder', `Completed autonomous video production "${run.title}" (QC ${renderRes.qcReport.scorePct}%).`);
    return run;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Autonomous pipeline failed';
    run.status = 'failed';
    run.currentTask = msg;
    appendLog(run, 'Studio Orchestrator', run.currentStage, 'error', msg);
    const activeStage = run.stages.find((s) => s.id === run!.currentStage);
    if (activeStage) {
      activeStage.status = 'failed';
      activeStage.summary = msg;
    }
    save();
    return run;
  }
}

function handleInterrupt(db: WorkstationDB, runId: string, save: () => void): AutonomousProductionRun {
  const run = db.getAutonomousRun(runId)!;
  if (run.cancelRequested || run.status === 'cancelled') {
    run.status = 'cancelled';
    run.currentTask = 'Cancelled cleanly at checkpoint (intermediate progress saved).';
    appendLog(run, 'Studio Orchestrator', run.currentStage, 'warn', 'Run cancelled by user.');
  } else {
    run.status = 'paused';
    run.currentTask = `Paused safely at stage "${run.currentStage}". Click Resume anytime to continue.`;
    const st = run.stages.find((s) => s.id === run.currentStage);
    if (st && st.status === 'running') st.status = 'paused';
    appendLog(run, 'Studio Orchestrator', run.currentStage, 'warn', 'Run paused at checkpoint.');
  }
  save();
  return run;
}
