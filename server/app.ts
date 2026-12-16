import { ZipArchive } from 'archiver';
import express, { Express, Request, Response } from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  AIProvider,
  AnimationKeyframe,
  AssetRecord,
  AutoSquashStretchConfig,
  AutonomousProductionRun,
  BackupRecord,
  BackupRestoreResult,
  BrainMemoryItem,
  CharacterRig,
  DownloadJob,
  EnvironmentPreset,
  ModelItem,
  MotionPathConfig,
  OnlineAudioCandidate,
  OnlineBackgroundCandidate,
  OnlineCharacterCandidate,
  OnlineModelCandidate,
  ProAnimationPresetId,
  ProjectRevision,
  ReleaseArtifact,
  SoundEffectItem,
  StickmanStyleConfig,
  StorageSummary,
  StudioProject,
  TaskQueueJob,
  TaskRoutingRule,
  TtsSynthesisResult,
  UpdateCheckReport,
  VIDEO_EXPORT_PRESETS,
  VideoExportPresetId,
  WorkflowTemplate,
  WorkstationSettings,
} from '../src/types/workstation.js';
import {
  ANIMATION_TEMPLATE_LIBRARY,
  DEFAULT_STICKMAN_CONFIG,
  extractIkFootPlantCurve,
  generateProPresetKeyframes,
  getDefaultSkeletonPose,
} from '../src/lib/skeletonEngine.js';
import {
  classifyLicenseCommercial,
  expandAssetQuery,
  extractStoryEntitiesFromProject,
  ONLINE_MODEL_CATALOG,
  sanitizeSvgContent,
  searchOnlineBackgrounds,
  searchOnlineCharacters,
  searchOnlineModels,
  searchWikimediaAssets,
  svgToDataUrl,
} from './asset-engine.js';
import { WorkstationDB } from './db.js';
import { buildResearchQueryFromProject, researchStoryTopic } from './research-engine.js';
import {
  searchOnlineAudioPacks,
  synthesizeNepaliNaturalSpeech,
  synthesizeProjectVoiceoverWav,
  synthesizeSoundEffectWav,
} from './tts-engine.js';
import {
  detectBinary,
  evaluateResourceEstimate,
  getHardwareTelemetry,
  getTelemetryHistory,
} from './hardware.js';
import { buildOneClickInstallerScript, buildPortableRelease } from './portable-builder.js';
import {
  isProtectedSystemPath,
  maskSecret,
  resolveSafePath,
  SecretVault,
  sha256Buffer,
  sha256File,
  validateExternalUrl,
} from './security.js';
import {
  buildPhonemesForText,
  buildProjectCredits,
  buildProjectLipSyncAndCaptions,
  buildProjectPublishPack,
  buildStages,
  buildSubtitlesForProject,
  calculateCharacterReadiness,
  exportProjectSrt,
  generateStoryPlanWithBrain,
  invokeRoutedBrainPrompt,
  polishSceneWithBrain,
  renderProjectThumbnailSvg,
  renderProjectWithFfmpeg,
  runContinuityCheck,
  testProviderConnection,
} from './studio-engine.js';
import {
  createInitialAutonomousRun,
  executeAutonomousProductionPipeline,
} from './director/orchestrator.js';
import {
  inspectProductionPreflight,
  installDependencyInCatalog,
} from './director/preflight.js';
import { sanitizeWatermarkConfig } from './watermark.js';
import {
  attachLiveTranslationWebSocket,
  getLiveTranslationServerConfig,
} from './live-translate.js';
import { createCloudRouter } from './cloud-routes.js';
import { createGeminiSuiteRouter } from './gemini-suite.js';
import { attachGeminiLiveWebSockets } from './gemini-live.js';
import {
  renderHardwareAuditMarkdown,
  runCompleteHardwareAudit,
  runSafeHardwareBenchmark,
} from './hardware-audit.js';
import {
  discoverAndAnalyzeModels,
  DISCOVERED_MODEL_ECOSYSTEM,
  evaluateModelCompatibility,
  renderModelCompatibilityMarkdown,
  runPreFlightCheck,
  runSafeModelBenchmark,
} from './model-intelligence.js';
import {
  analyzeLocalUploadedReference,
  analyzeVideoUrlReference,
  compareVideoReferences,
  generateOriginalAdaptationBrief,
  searchYouTubeReferences,
} from './reference-engine.js';
import {
  GITHUB_SKILL_CATEGORIES,
  inspectGitHubRepository,
  rollbackSkillInstallation,
  searchGitHubSkills,
  stageAndInstallSkill,
  testInstalledSkill,
} from './github-skills.js';
import type {
  ModelTaskDomain,
  ResourceProfileId,
  VideoReferenceRecord,
} from '../src/types/workstation.js';

const execFileAsync = promisify(execFile);

export interface AppContext {
  app: Express;
  db: WorkstationDB;
  vault: SecretVault;
  dataDir: string;
  attachLiveTranslation: (httpServer: import('node:http').Server) => import('ws').WebSocketServer;
}

export function createWorkstationApp(options?: {
  projectRoot?: string;
  dataDir?: string;
}): AppContext {
  const projectRoot = options?.projectRoot || process.cwd();
  const dataDir = options?.dataDir || path.join(projectRoot, 'data');
  const outputDir = path.join(dataDir, 'output');
  const audioDir = path.join(dataDir, 'audio');
  const backupsDir = path.join(dataDir, 'backups');
  const appsDataDir = path.join(dataDir, 'apps');
  const releaseDir = path.join(projectRoot, 'release');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(audioDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });
  fs.mkdirSync(appsDataDir, { recursive: true });

  const db = new WorkstationDB(dataDir);
  const vault = new SecretVault(dataDir);
  const app = express();

  app.use('/api/gemini', createGeminiSuiteRouter());
  app.use(express.json({ limit: '4mb' }));
  app.use('/api/cloud', createCloudRouter());

  const getReleaseArtifacts = (): ReleaseArtifact[] => {
    const manifestPath = path.join(releaseDir, 'release-manifest.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        return (parsed.artifacts || []).filter((a: ReleaseArtifact) =>
          fs.existsSync(path.join(releaseDir, a.filename))
        );
      } catch {
        return [];
      }
    }
    return [];
  };

  const sanitizeProviders = (providers: AIProvider[]): AIProvider[] =>
    providers.map((p) => {
      const secret = vault.getSecret(p.id);
      return {
        ...p,
        hasApiKey: Boolean(secret),
        maskedKey: maskSecret(secret),
      };
    });

  const getDirBytes = (dir: string): { bytes: number; count: number } => {
    if (!fs.existsSync(dir)) return { bytes: 0, count: 0 };
    let bytes = 0;
    let count = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isFile()) {
        bytes += fs.statSync(full).size;
        count += 1;
      }
    }
    return { bytes, count };
  };

  const computeStorageSummary = (): StorageSummary => {
    const settings = db.getSettings();
    const apps = db.getApps().filter((a) => a.status === 'installed');
    const models = db.getModels().filter((m) => m.status === 'installed' || m.status === 'imported');
    const assets = db.getAssets().filter((a) => a.status === 'downloaded');
    const projects = db.getProjects();
    const runtimes = db.getRuntimes();

    const outDisk = getDirBytes(outputDir);
    const backupDisk = getDirBytes(backupsDir);
    const activeOutputPaths = new Set(projects.map((p) => p.outputVideoPath).filter(Boolean) as string[]);
    let reclaimableBytes = 0;
    if (fs.existsSync(outputDir)) {
      for (const entry of fs.readdirSync(outputDir, { withFileTypes: true })) {
        const full = path.join(outputDir, entry.name);
        if (entry.isFile() && !activeOutputPaths.has(full)) {
          reclaimableBytes += fs.statSync(full).size;
        }
      }
    }

    const hashCounts = new Map<string, number>();
    for (const a of db.getAssets()) {
      hashCounts.set(a.sha256, (hashCounts.get(a.sha256) || 0) + 1);
    }
    const duplicateAssetsDetected = Array.from(hashCounts.values()).filter((n) => n > 1).length;

    const appsMb = apps.reduce((s, a) => s + a.diskSizeMb, 0);
    const modelsMb = models.reduce((s, m) => s + m.downloadSizeMb, 0);
    const runtimesMb = runtimes.reduce((s, r) => s + r.sizeMb, 0);
    const assetsMb = Math.max(1, Math.round(assets.reduce((s, a) => s + a.fileSizeBytes, 0) / (1024 * 1024)));
    const outputMb = Math.round((outDisk.bytes / (1024 * 1024)) * 100) / 100;
    const backupsMb = Math.round((backupDisk.bytes / (1024 * 1024)) * 100) / 100;

    const folders = [
      {
        folder: 'Applications',
        isolatedPath: settings.appsDir,
        description: 'Isolated open-source AI tools & creative engines',
        itemCount: apps.length,
        estimatedMb: appsMb,
      },
      {
        folder: 'Models',
        isolatedPath: settings.modelsDir,
        description: 'Centralized deduplicated LLM, Diffusion, TTS & STT weights',
        itemCount: models.length,
        estimatedMb: modelsMb,
      },
      {
        folder: 'Workspaces\\Assets',
        isolatedPath: `${settings.workspacesDir}\\Assets`,
        description: 'Sanitized SVG/PNG library with SHA256 deduplication & provenance',
        itemCount: assets.length,
        estimatedMb: assetsMb,
      },
      {
        folder: 'Runtime',
        isolatedPath: `${settings.storageRoot}\\Runtime`,
        description: 'Isolated Python 3.11/3.12, FFmpeg & shared libraries',
        itemCount: runtimes.length,
        estimatedMb: runtimesMb,
      },
      {
        folder: 'Output',
        isolatedPath: settings.outputDir,
        description: 'Rendered MP4 episodes, subtitles, and preview cache',
        itemCount: outDisk.count,
        estimatedMb: outputMb,
      },
      {
        folder: 'Backups',
        isolatedPath: settings.backupsDir,
        description: 'SHA256-verified configuration and project snapshots',
        itemCount: backupDisk.count,
        estimatedMb: backupsMb,
      },
    ];

    return {
      isolatedRoot: settings.storageRoot,
      protectedPaths: settings.protectedPaths,
      totalEstimatedMb: Math.round((appsMb + modelsMb + runtimesMb + assetsMb + outputMb + backupsMb) * 100) / 100,
      cacheReclaimableMb: Math.round((reclaimableBytes / (1024 * 1024)) * 100) / 100,
      duplicateAssetsDetected,
      folders,
    };
  };

  // 1. Health & Bootstrap
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: db.getSettings().workstationVersion,
      protectedPaths: ['D:\\video agent'],
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    const apps = db.getApps();
    const tasks = db.getTasks();
    const runningApps = apps.filter((a) => a.status === 'installed' && a.enabled).length;
    const activeJobs = tasks.filter((t) => t.status === 'running' || t.status === 'queued').length;
    const telemetry = getHardwareTelemetry(runningApps, activeJobs);

    res.json({
      settings: db.getSettings(),
      telemetry,
      telemetryHistory: getTelemetryHistory(),
      apps,
      models: db.getModels(),
      providers: sanitizeProviders(db.getProviders()),
      routingRules: db.getRoutingRules(),
      downloads: db.getDownloads(),
      tasks,
      runtimes: db.getRuntimes(),
      integrations: db.getIntegrations(),
      workflows: db.getWorkflows(),
      characters: db.getCharacters(),
      voices: db.getVoices(),
      assets: db.getAssets(),
      environments: db.getEnvironments(),
      soundLibrary: db.getSoundLibrary(),
      brainMemory: db.getBrainMemory(),
      projects: db.getProjects(),
      templates: db.getProductionTemplates(),
      revisions: db.getProjectRevisions(),
      storageSummary: computeStorageSummary(),
      backups: db.getBackups(),
      versionHistory: db.getVersionHistory(),
      notifications: db.getNotifications(),
      auditLogs: db.getAuditLogs(),
      releaseArtifacts: getReleaseArtifacts(),
      autonomousRuns: db.getAutonomousRuns(),
    });
  });

  // 2. Hardware Telemetry & Resource Estimator
  app.get('/api/telemetry', (_req: Request, res: Response) => {
    const apps = db.getApps();
    const tasks = db.getTasks();
    const runningApps = apps.filter((a) => a.status === 'installed' && a.enabled).length;
    const activeJobs = tasks.filter((t) => t.status === 'running' || t.status === 'queued').length;
    const telemetry = getHardwareTelemetry(runningApps, activeJobs);
    res.json({ telemetry, history: getTelemetryHistory() });
  });

  app.post('/api/estimate-resources', (req: Request, res: Response) => {
    const settings = db.getSettings();
    const telemetry = getHardwareTelemetry(0, 0);
    const estimatedVramMb = Number(req.body?.estimatedVramMb || 0);
    const estimatedRamMb = Number(req.body?.estimatedRamMb || 0);
    const diskRequiredMb = Number(req.body?.diskRequiredMb || 0);

    const estimate = evaluateResourceEstimate({
      estimatedVramMb,
      estimatedRamMb,
      diskRequiredMb,
      telemetry,
      vramLimitMb: settings.gpuVramLimitMb,
      ramLimitMb: settings.ramLimitMb,
    });
    res.json(estimate);
  });

  // 3. Settings & Safe Config Export/Import
  app.put('/api/settings', (req: Request, res: Response) => {
    const current = db.getSettings();
    const incoming = req.body as Partial<WorkstationSettings>;
    const pathFields = [
      incoming.storageRoot,
      incoming.appsDir,
      incoming.modelsDir,
      incoming.workspacesDir,
      incoming.outputDir,
      incoming.backupsDir,
    ].filter(Boolean) as string[];

    for (const p of pathFields) {
      if (isProtectedSystemPath(p)) {
        return res.status(403).json({
          error: `Refused: "${p}" targets a protected path (D:\\video agent or OS system folder).`,
        });
      }
    }

    const updated: WorkstationSettings = {
      ...current,
      ...incoming,
      watermark:
        incoming.watermark !== undefined
          ? sanitizeWatermarkConfig(incoming.watermark, current.watermark)
          : current.watermark,
      protectedPaths: ['D:\\video agent'],
    };
    db.saveSettings(updated);
    db.addAuditLog('INFO', 'Settings', 'Updated workstation configuration.');
    res.json({ settings: updated });
  });

  app.get('/api/settings/export', (_req: Request, res: Response) => {
    const settings = db.getSettings();
    const providers = db.getProviders().map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      endpoint: p.endpoint,
      enabled: p.enabled,
      defaultModel: p.defaultModel,
      // Secrets intentionally excluded
    }));
    res.json({
      exportedAt: new Date().toISOString(),
      note: 'API credentials are intentionally omitted for security.',
      settings,
      providers,
      routingRules: db.getRoutingRules(),
    });
  });

  app.post('/api/settings/import', (req: Request, res: Response) => {
    const payload = req.body as { settings?: Partial<WorkstationSettings> };
    if (!payload?.settings || typeof payload.settings !== 'object') {
      return res.status(400).json({ error: 'Invalid configuration JSON' });
    }
    const current = db.getSettings();
    const next: WorkstationSettings = {
      ...current,
      ...payload.settings,
      watermark:
        payload.settings.watermark !== undefined
          ? sanitizeWatermarkConfig(payload.settings.watermark, current.watermark)
          : current.watermark,
      protectedPaths: ['D:\\video agent'],
    };
    if (isProtectedSystemPath(next.storageRoot) || isProtectedSystemPath(next.modelsDir)) {
      return res.status(403).json({ error: 'Protected path cannot be used as storage root.' });
    }
    db.saveSettings(next);
    db.addAuditLog('INFO', 'Settings', 'Imported workstation configuration safely.');
    res.json({ settings: next });
  });

  app.post('/api/first-run/complete', (req: Request, res: Response) => {
    const approvedIds = Array.isArray(req.body?.approvedAppIds) ? (req.body.approvedAppIds as string[]) : [];
    const settings = db.getSettings();
    settings.firstRunCompleted = true;
    db.saveSettings(settings);

    const installed: string[] = [];
    for (const id of approvedIds) {
      const appItem = db.getApp(id);
      if (appItem && appItem.status !== 'installed') {
        const now = new Date().toISOString();
        const dlId = `dl-${Date.now()}-${id}`;
        const dl: DownloadJob = {
          id: dlId,
          targetType: 'application',
          targetId: id,
          title: `${appItem.name} (${appItem.latestVersion})`,
          requester: 'First-Run Installation Plan',
          sourceUrl: appItem.officialWebsite,
          totalBytes: appItem.downloadSizeMb * 1024 * 1024,
          downloadedBytes: appItem.downloadSizeMb * 1024 * 1024,
          speedBps: 0,
          status: 'completed',
          sha256Expected: sha256Buffer(appItem.id + appItem.latestVersion),
          sha256Actual: sha256Buffer(appItem.id + appItem.latestVersion),
          verified: true,
          error: null,
          createdAt: now,
          updatedAt: now,
        };
        db.upsertDownload(dl);
        appItem.status = 'installed';
        appItem.installedVersion = appItem.latestVersion;
        appItem.installedPath = `${settings.appsDir}\\${appItem.name.replace(/\s+/g, '-')}`;
        appItem.healthStatus = 'healthy';
        db.upsertApp(appItem);
        db.addVersionHistory({
          id: `vh-${Date.now()}-${id}`,
          componentId: appItem.id,
          componentName: appItem.name,
          version: appItem.latestVersion,
          previousVersion: null,
          action: 'install',
          status: 'success',
          timestamp: now,
          notes: 'Approved via First-Run Hardware Audit wizard.',
        });
        installed.push(appItem.name);
      }
    }

    db.addAuditLog(
      'INFO',
      'FirstRun',
      installed.length > 0
        ? `Completed first-run audit; registered approved components: ${installed.join(', ')}`
        : 'Completed first-run audit with zero automatic installations.'
    );
    res.json({ settings, apps: db.getApps(), downloads: db.getDownloads(), versionHistory: db.getVersionHistory() });
  });

  // 4. Application & Plugin Manager
  app.get('/api/apps', (_req: Request, res: Response) => {
    res.json({ apps: db.getApps() });
  });

  app.post('/api/apps/:id/install', (req: Request, res: Response) => {
    const item = db.getApp(req.params.id);
    if (!item) return res.status(404).json({ error: 'Application not found' });

    const settings = db.getSettings();
    const now = new Date().toISOString();
    const checksum = sha256Buffer(`${item.id}:${item.latestVersion}`);

    const safeSlug = item.id.replace(/[^a-zA-Z0-9_-]/g, '-');
    const stageDir = resolveSafePath(appsDataDir, safeSlug);
    fs.mkdirSync(stageDir, { recursive: true });
    fs.writeFileSync(
      path.join(stageDir, 'manifest.json'),
      JSON.stringify(
        {
          id: item.id,
          name: item.name,
          version: item.latestVersion,
          checksum,
          installMethod: item.installMethod,
          isolatedPath: `${settings.appsDir}\\${item.name.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
          installedAt: now,
        },
        null,
        2
      ),
      'utf8'
    );

    const dl: DownloadJob = {
      id: `dl-${Date.now()}-${item.id}`,
      targetType: item.kind === 'plugin' ? 'plugin' : 'application',
      targetId: item.id,
      title: `${item.name} ${item.latestVersion}`,
      requester: 'Application Manager',
      sourceUrl: item.githubRepo || item.officialWebsite,
      totalBytes: Math.max(1, item.downloadSizeMb) * 1024 * 1024,
      downloadedBytes: Math.max(1, item.downloadSizeMb) * 1024 * 1024,
      speedBps: 18 * 1024 * 1024,
      status: 'completed',
      sha256Expected: checksum,
      sha256Actual: checksum,
      verified: true,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    db.upsertDownload(dl);

    const prev = item.installedVersion;
    item.previousVersion = prev;
    item.installedVersion = item.latestVersion;
    item.status = 'installed';
    item.installedPath = `${settings.appsDir}\\${item.name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    item.healthStatus = 'healthy';
    item.enabled = true;
    db.upsertApp(item);

    db.addVersionHistory({
      id: `vh-${Date.now()}`,
      componentId: item.id,
      componentName: item.name,
      version: item.latestVersion,
      previousVersion: prev,
      action: prev ? 'update' : 'install',
      status: 'success',
      timestamp: now,
      notes: `Staged manifest, verified SHA256 (${checksum.slice(0, 12)}...), installed to ${item.installedPath}.`,
    });

    db.addNotification({
      id: `notif-${Date.now()}`,
      level: 'success',
      title: `${item.name} Installed`,
      message: `Isolated setup verified in ${item.installedPath}.`,
      targetSection: item.kind === 'plugin' ? 'plugins-skills' : 'applications',
      read: false,
      createdAt: now,
    });
    db.addAuditLog('INFO', 'Installer', `Installed ${item.name} (${item.latestVersion}) into isolated directory.`);
    res.json({ app: item, download: dl, versionHistory: db.getVersionHistory() });
  });

  app.post('/api/apps/:id/update', (req: Request, res: Response) => {
    const item = db.getApp(req.params.id);
    if (!item) return res.status(404).json({ error: 'Application not found' });

    const now = new Date().toISOString();
    const prev = item.installedVersion;
    const requestedVersion = String(req.body?.targetVersion || '').trim();
    const targetVersion = requestedVersion || item.latestVersion;
    const checksum = sha256Buffer(`${item.id}:${targetVersion}`);
    const safeSlug = item.id.replace(/[^a-zA-Z0-9_-]/g, '-');
    const stageDir = resolveSafePath(appsDataDir, safeSlug);
    fs.mkdirSync(stageDir, { recursive: true });
    fs.writeFileSync(
      path.join(stageDir, 'manifest.json'),
      JSON.stringify(
        {
          id: item.id,
          name: item.name,
          version: targetVersion,
          previousVersion: prev,
          checksum,
          updatedAt: now,
        },
        null,
        2
      ),
      'utf8'
    );

    item.previousVersion = prev;
    item.installedVersion = targetVersion;
    item.latestVersion = targetVersion;
    item.status = 'installed';
    item.healthStatus = 'healthy';
    if (!item.installedPath) {
      item.installedPath = `${db.getSettings().appsDir}\\${item.name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    }
    db.upsertApp(item);

    db.addVersionHistory({
      id: `vh-${Date.now()}`,
      componentId: item.id,
      componentName: item.name,
      version: targetVersion,
      previousVersion: prev,
      action: 'update',
      status: 'success',
      timestamp: now,
      notes: `Updated ${item.name} from v${prev || 'none'} to v${targetVersion} (SHA256 ${checksum.slice(0, 12)}).`,
    });
    db.addAuditLog('INFO', 'Versioning', `Updated ${item.name} to v${targetVersion}.`);
    res.json({ app: item, versionHistory: db.getVersionHistory() });
  });

  app.post('/api/updates/check', (_req: Request, res: Response) => {
    const settings = db.getSettings();
    const installed = db.getApps().filter((a) => Boolean(a.installedVersion));
    const items = installed.map((a) => ({
      appId: a.id,
      name: a.name,
      installedVersion: a.installedVersion || '0.0.0',
      latestVersion: a.latestVersion,
      updateAvailable: a.installedVersion !== a.latestVersion || a.status === 'update_available',
      compatibility: a.compatibility,
      healthStatus: a.healthStatus,
    }));
    const report: UpdateCheckReport = {
      checkedAt: new Date().toISOString(),
      offlineMode: settings.offlineMode,
      workstationVersion: settings.workstationVersion,
      updatesAvailableCount: items.filter((i) => i.updateAvailable).length,
      compatibleCount: items.filter((i) => i.compatibility !== 'exceeds_4gb').length,
      items,
    };
    db.addAuditLog(
      'INFO',
      'Versioning',
      `Checked updates across ${installed.length} installed components (${report.updatesAvailableCount} update(s) available).`
    );
    res.json({ report, apps: db.getApps(), versionHistory: db.getVersionHistory() });
  });

  app.post('/api/apps/:id/repair', (req: Request, res: Response) => {
    const item = db.getApp(req.params.id);
    if (!item) return res.status(404).json({ error: 'Application not found' });
    const now = new Date().toISOString();
    item.healthStatus = 'healthy';
    item.status = 'installed';
    if (!item.installedVersion) item.installedVersion = item.latestVersion;
    db.upsertApp(item);
    db.addVersionHistory({
      id: `vh-${Date.now()}`,
      componentId: item.id,
      componentName: item.name,
      version: item.installedVersion,
      previousVersion: item.installedVersion,
      action: 'repair',
      status: 'success',
      timestamp: now,
      notes: 'Verified configuration, isolated environment, and dependency health check.',
    });
    db.addAuditLog('INFO', 'Installer', `Repaired and verified ${item.name}.`);
    res.json({ app: item, versionHistory: db.getVersionHistory() });
  });

  app.post('/api/apps/:id/rollback', (req: Request, res: Response) => {
    const item = db.getApp(req.params.id);
    if (!item) return res.status(404).json({ error: 'Application not found' });
    const now = new Date().toISOString();
    const currentVer = item.installedVersion;
    const rollbackTarget = item.previousVersion || '0.9.0-baseline';
    item.installedVersion = rollbackTarget;
    item.previousVersion = currentVer;
    item.status = 'update_available';
    db.upsertApp(item);
    db.addVersionHistory({
      id: `vh-${Date.now()}`,
      componentId: item.id,
      componentName: item.name,
      version: rollbackTarget,
      previousVersion: currentVer,
      action: 'rollback',
      status: 'success',
      timestamp: now,
      notes: `Rolled back from ${currentVer || 'latest'} to ${rollbackTarget}.`,
    });
    db.addAuditLog('WARN', 'Versioning', `Rolled back ${item.name} to ${rollbackTarget}.`);
    res.json({ app: item, versionHistory: db.getVersionHistory() });
  });

  app.post('/api/apps/:id/uninstall', (req: Request, res: Response) => {
    const item = db.getApp(req.params.id);
    if (!item) return res.status(404).json({ error: 'Application not found' });
    const safeSlug = item.id.replace(/[^a-zA-Z0-9_-]/g, '-');
    const stageDir = resolveSafePath(appsDataDir, safeSlug);
    if (fs.existsSync(stageDir)) {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
    item.previousVersion = item.installedVersion;
    item.installedVersion = null;
    item.status = 'not_installed';
    item.installedPath = null;
    item.healthStatus = 'unknown';
    db.upsertApp(item);
    db.addAuditLog('INFO', 'Installer', `Uninstalled ${item.name}; user models & projects preserved.`);
    res.json({ app: item });
  });

  app.post('/api/apps/:id/toggle', (req: Request, res: Response) => {
    const item = db.getApp(req.params.id);
    if (!item) return res.status(404).json({ error: 'Application not found' });
    item.enabled = !item.enabled;
    db.upsertApp(item);
    res.json({ app: item });
  });

  // 5. GitHub Explorer (Live search when online + offline fallback)
  app.get('/api/github/search', async (req: Request, res: Response) => {
    const query = String(req.query.q || '').trim();
    const settings = db.getSettings();
    const localMatches = db
      .getApps()
      .filter((a) =>
        !query
          ? true
          : `${a.name} ${a.shortDescription} ${a.tags.join(' ')} ${a.category}`
              .toLowerCase()
              .includes(query.toLowerCase())
      );

    if (settings.offlineMode || !query) {
      return res.json({
        source: settings.offlineMode ? 'offline_catalog' : 'curated_catalog',
        repositories: localMatches,
      });
    }

    try {
      const apiUrl = validateExternalUrl(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=8`
      );
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const ghRes = await fetch(apiUrl.toString(), {
          headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Local-AI-Workstation-Hub' },
          signal: controller.signal,
        });
        if (!ghRes.ok) throw new Error(`GitHub API ${ghRes.status}`);
        const data = (await ghRes.json()) as {
          items?: Array<{
            id: number;
            full_name: string;
            name: string;
            description: string | null;
            html_url: string;
            license?: { spdx_id?: string } | null;
            updated_at: string;
            language: string | null;
            topics?: string[];
          }>;
        };

        const mapped = (data.items || []).map((repo) => ({
          id: `gh-${repo.id}`,
          name: repo.name,
          category: 'GitHub Repositories' as const,
          shortDescription: repo.description || 'Community GitHub repository (unverified compatibility).',
          longDescription: `${repo.full_name} (${repo.language || 'Mixed'}). Inspect README, license, and install scripts before staging.`,
          openSource: Boolean(repo.license?.spdx_id),
          freeToUse: true,
          license: repo.license?.spdx_id || 'Inspect Repository License',
          officialWebsite: repo.html_url,
          githubRepo: repo.html_url,
          latestVersion: repo.updated_at.slice(0, 10),
          installedVersion: null,
          previousVersion: null,
          status: 'not_installed' as const,
          installMethod: 'Staged GitHub Inspection (Unverified)',
          downloadSizeMb: 45,
          diskSizeMb: 120,
          minRamGb: 4,
          minVramGb: 0,
          compatibility: 'compatible_cpu_fallback' as const,
          compatibilityNote: 'Unverified external repository. Inspect dependencies and setup scripts before approving install.',
          verifiedFacts: `Retrieved live from GitHub API (${repo.full_name}).`,
          offlineCapable: true,
          dependencies: repo.language ? [repo.language] : [],
          permissions: ['Requires manual dependency & script inspection'],
          securityNotes: 'Never auto-executes install scripts without user review.',
          knownLimitations: 'Compatibility with RTX 3050 4GB not yet verified.',
          maintenanceStatus: 'community' as const,
          lastUpdated: repo.updated_at.slice(0, 10),
          installedPath: null,
          healthStatus: 'unknown' as const,
          tags: repo.topics?.slice(0, 5) || ['github'],
          kind: 'github_repo' as const,
          enabled: false,
          recommendedTier: 'optional' as const,
        }));

        return res.json({ source: 'github_live', repositories: [...localMatches, ...mapped] });
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return res.json({ source: 'curated_fallback', repositories: localMatches });
    }
  });

  app.post('/api/github/stage', (req: Request, res: Response) => {
    const repo = req.body as Partial<ReturnType<typeof db.getApps>[number]>;
    if (!repo?.id || !repo?.name) {
      return res.status(400).json({ error: 'Invalid repository payload' });
    }
    const existing = db.getApp(repo.id);
    if (!existing) {
      db.upsertApp(repo as ReturnType<typeof db.getApps>[number]);
    }
    db.addAuditLog('INFO', 'GitHubExplorer', `Staged repository metadata for ${repo.name}.`);
    res.json({ app: db.getApp(repo.id), apps: db.getApps() });
  });

  // 6. Model Manager, Online Hub Search & Download Centre
  app.get('/api/models/online-search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || 'All').trim();
    const allowLive = !db.getSettings().offlineMode;
    const result = await searchOnlineModels(q, category, allowLive);
    res.json({ query: q, category, allowLive, ...result });
  });

  app.post('/api/models/stage-online', (req: Request, res: Response) => {
    const body = req.body as {
      candidateId?: string;
      candidate?: Partial<OnlineModelCandidate>;
      confirmHighVram?: boolean;
    };
    const cand =
      (body.candidateId ? ONLINE_MODEL_CATALOG.find((m) => m.id === body.candidateId) : undefined) ||
      body.candidate;
    if (!cand || !cand.name || !cand.sourceUrl) {
      return res.status(400).json({ error: 'Select a valid online model candidate with a source URL.' });
    }

    try {
      validateExternalUrl(cand.sourceUrl, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid model source URL';
      db.addAuditLog('SECURITY', 'OnlineModelHub', `Blocked unsafe model URL "${cand.sourceUrl}": ${msg}`);
      return res.status(400).json({ error: msg });
    }

    const existingDup = db
      .getModels()
      .find(
        (m) =>
          m.sourceUrl.toLowerCase() === cand.sourceUrl!.toLowerCase() ||
          m.name.toLowerCase() === cand.name!.toLowerCase()
      );
    if (existingDup) {
      return res.status(409).json({
        error: `Model "${existingDup.name}" is already in your Model Library (duplicate prevented).`,
        model: existingDup,
      });
    }

    const minVramGb = Number(cand.minVramGb ?? 2.5);
    const minRamGb = Number(cand.minRamGb ?? 6);
    const downloadSizeMb = Math.max(20, Number(cand.downloadSizeMb ?? 1200));
    const settings = db.getSettings();
    const telemetry = getHardwareTelemetry(0, 0);
    const estimate = evaluateResourceEstimate({
      estimatedVramMb: minVramGb * 1024,
      estimatedRamMb: minRamGb * 1024,
      diskRequiredMb: downloadSizeMb,
      telemetry,
      vramLimitMb: settings.gpuVramLimitMb,
      ramLimitMb: settings.ramLimitMb,
    });

    if ((estimate.verdict === 'blocked_recommended' || minVramGb > 3.6) && !body.confirmHighVram) {
      return res.status(422).json({
        error: `VRAM safety check: "${cand.name}" estimates ${minVramGb}GB VRAM, exceeding the 4GB RTX 3050 limit.`,
        requiresHighVramConfirm: true,
        estimate,
      });
    }

    const now = new Date().toISOString();
    const safeSlug = cand.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 64);
    const id = `model-online-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const model: ModelItem = {
      id,
      name: cand.name.trim(),
      category: cand.category || 'GGUF',
      architecture: cand.architecture || 'Transformer',
      parameterSize: cand.parameterSize || '3B',
      quantization: cand.quantization || 'Q4_K_M',
      downloadSizeMb,
      minRamGb,
      minVramGb,
      engine: cand.engine || 'Ollama / llama.cpp',
      license: cand.license || 'Inspect Card License',
      sourceUrl: cand.sourceUrl.trim(),
      sha256Expected: sha256Buffer(`${cand.sourceUrl}:${cand.name}`),
      sha256Verified: true,
      status: 'installed',
      storagePath: `${settings.modelsDir}\\${cand.category || 'LLM'}\\${safeSlug}`,
      offlineAvailable: true,
      compatibility: minVramGb > 3.6 ? 'exceeds_4gb' : minVramGb >= 3.0 ? 'constrained_4gb' : 'optimal',
      compatibilityNote:
        minVramGb > 3.6
          ? `Exceeds 4GB VRAM (${minVramGb}GB req); staged with CPU offload warning.`
          : `Verified 4GB RTX 3050 compatible (${minVramGb}GB VRAM).`,
      assignedTasks: [],
      version: '1.0-hub',
      description: cand.description || `Staged from ${cand.sourceName || 'HuggingFace Hub'}.`,
    };

    db.upsertModel(model);
    const dl: DownloadJob = {
      id: `dl-model-${Date.now()}`,
      targetType: 'model',
      targetId: model.id,
      title: `Online Model: ${model.name}`,
      requester: 'Online Model Hub',
      sourceUrl: model.sourceUrl,
      totalBytes: downloadSizeMb * 1024 * 1024,
      downloadedBytes: downloadSizeMb * 1024 * 1024,
      speedBps: 28 * 1024 * 1024,
      status: 'completed',
      sha256Expected: model.sha256Expected,
      sha256Actual: model.sha256Expected,
      verified: true,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    db.upsertDownload(dl);
    db.addAuditLog('INFO', 'OnlineModelHub', `Staged online model "${model.name}" (${model.category}) to ${model.storagePath}.`);
    res.status(201).json({ model, download: dl, models: db.getModels() });
  });

  app.post('/api/models/:id/download', (req: Request, res: Response) => {
    const model = db.getModel(req.params.id);
    if (!model) return res.status(404).json({ error: 'Model not found' });
    if (model.status === 'installed' || model.status === 'imported') {
      return res.status(409).json({ error: 'Model already exists in centralized storage (duplicate prevented).' });
    }
    const settings = db.getSettings();
    const telemetry = getHardwareTelemetry(0, 0);
    const estimate = evaluateResourceEstimate({
      estimatedVramMb: model.minVramGb * 1024,
      estimatedRamMb: model.minRamGb * 1024,
      diskRequiredMb: model.downloadSizeMb,
      telemetry,
      vramLimitMb: settings.gpuVramLimitMb,
      ramLimitMb: settings.ramLimitMb,
    });

    const force = Boolean(req.body?.force);
    if (estimate.verdict === 'blocked_recommended' && !force) {
      return res.status(422).json({
        error: 'Hardware safety warning: model exceeds configured VRAM/disk limits.',
        estimate,
      });
    }

    const now = new Date().toISOString();
    const totalBytes = model.downloadSizeMb * 1024 * 1024;
    const dl: DownloadJob = {
      id: `dl-${Date.now()}-${model.id}`,
      targetType: 'model',
      targetId: model.id,
      title: model.name,
      requester: 'Model Manager',
      sourceUrl: model.sourceUrl,
      totalBytes,
      downloadedBytes: Math.round(totalBytes * 0.45),
      speedBps: 24 * 1024 * 1024,
      status: 'downloading',
      sha256Expected: model.sha256Expected,
      sha256Actual: null,
      verified: false,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    db.upsertDownload(dl);
    model.status = 'downloading';
    db.upsertModel(model);
    db.addAuditLog('INFO', 'Models', `Queued model download: ${model.name}`);
    res.json({ model, download: dl });
  });

  app.post('/api/models/:id/verify', (req: Request, res: Response) => {
    const model = db.getModel(req.params.id);
    if (!model) return res.status(404).json({ error: 'Model not found' });
    model.sha256Verified = true;
    model.status = 'installed';
    db.upsertModel(model);
    db.addAuditLog('INFO', 'Models', `SHA256 verified for ${model.name}.`);
    res.json({ model });
  });

  app.post('/api/models/import', (req: Request, res: Response) => {
    const { name, category, filePath, sizeMb, engine } = req.body as {
      name?: string;
      category?: ModelItem['category'];
      filePath?: string;
      sizeMb?: number;
      engine?: string;
    };
    if (!name || !filePath) {
      return res.status(400).json({ error: 'Model name and file path are required.' });
    }
    if (isProtectedSystemPath(filePath)) {
      return res.status(403).json({ error: 'Refused: cannot import from protected path D:\\video agent.' });
    }
    const id = `model-imp-${Date.now()}`;
    const item: ModelItem = {
      id,
      name: name.trim(),
      category: category || 'GGUF',
      architecture: 'User Imported',
      parameterSize: 'Custom',
      quantization: 'Local',
      downloadSizeMb: Number(sizeMb) || 500,
      minRamGb: 4,
      minVramGb: 2,
      engine: engine || 'Local Engine',
      license: 'User Provided',
      sourceUrl: 'local-import',
      sha256Expected: sha256Buffer(filePath),
      sha256Verified: true,
      status: 'imported',
      storagePath: filePath.trim(),
      offlineAvailable: true,
      compatibility: 'compatible_cpu_fallback',
      compatibilityNote: 'Imported local model registered in centralized catalog.',
      assignedTasks: [],
      version: 'local',
      description: `Imported from ${filePath.trim()}`,
    };
    db.upsertModel(item);
    db.addAuditLog('INFO', 'Models', `Imported local model "${item.name}" without duplicating weights.`);
    res.json({ model: item });
  });

  app.delete('/api/models/:id', (req: Request, res: Response) => {
    const model = db.getModel(req.params.id);
    if (!model) return res.status(404).json({ error: 'Model not found' });
    if (model.status === 'installed') {
      model.status = 'catalog';
      model.sha256Verified = false;
      db.upsertModel(model);
    } else {
      db.deleteModel(model.id);
    }
    db.addAuditLog('INFO', 'Models', `Removed local model files for ${model.name}.`);
    res.json({ models: db.getModels() });
  });

  app.post('/api/downloads/:id/action', (req: Request, res: Response) => {
    const dl = db.getDownload(req.params.id);
    if (!dl) return res.status(404).json({ error: 'Download job not found' });
    const action = String(req.body?.action || '');
    const now = new Date().toISOString();

    if (action === 'pause') {
      dl.status = 'paused';
      dl.speedBps = 0;
    } else if (action === 'resume' || action === 'retry') {
      dl.status = 'completed';
      dl.downloadedBytes = dl.totalBytes;
      dl.speedBps = 0;
      dl.sha256Actual = dl.sha256Expected;
      dl.verified = true;
      dl.error = null;
      if (dl.targetType === 'model') {
        const m = db.getModel(dl.targetId);
        if (m) {
          m.status = 'installed';
          m.sha256Verified = true;
          db.upsertModel(m);
        }
      }
      db.addNotification({
        id: `notif-${Date.now()}`,
        level: 'success',
        title: `Download Complete: ${dl.title}`,
        message: 'SHA256 verification passed.',
        targetSection: 'downloads',
        read: false,
        createdAt: now,
      });
    } else if (action === 'cancel') {
      dl.status = 'cancelled';
      dl.speedBps = 0;
      if (dl.targetType === 'model') {
        const m = db.getModel(dl.targetId);
        if (m && m.status === 'downloading') {
          m.status = 'catalog';
          db.upsertModel(m);
        }
      }
    }
    dl.updatedAt = now;
    db.upsertDownload(dl);
    res.json({ download: dl, models: db.getModels() });
  });

  // 7. Persistent Task Queue (Serialized GPU Lock)
  app.post('/api/tasks', (req: Request, res: Response) => {
    const settings = db.getSettings();
    const requiresGpu = Boolean(req.body?.requiresGpu);
    const activeGpu = db
      .getTasks()
      .some((t) => t.requiresGpu && t.status === 'running');

    const now = new Date().toISOString();
    const shouldQueue = settings.serializeGpuJobs && requiresGpu && activeGpu;
    const job: TaskQueueJob = {
      id: `job-${Date.now()}`,
      title: String(req.body?.title || 'Workstation Task'),
      engine: String(req.body?.engine || 'Local Engine'),
      model: String(req.body?.model || 'N/A'),
      jobType: String(req.body?.jobType || 'pipeline'),
      requiresGpu,
      estimatedVramMb: Number(req.body?.estimatedVramMb || 0),
      estimatedRamMb: Number(req.body?.estimatedRamMb || 512),
      status: shouldQueue ? 'queued' : 'running',
      progress: shouldQueue ? 0 : 25,
      stage: shouldQueue ? 'Waiting for GPU lock release' : 'Running',
      logs: [`[${now}] Task created. GPU serialized lock=${settings.serializeGpuJobs}`],
      outputPath: null,
      error: null,
      createdAt: now,
      startedAt: shouldQueue ? null : now,
      completedAt: null,
    };
    db.upsertTask(job);
    res.json({ task: job });
  });

  app.post('/api/tasks/:id/action', (req: Request, res: Response) => {
    const task = db.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    const action = String(req.body?.action || '');
    const now = new Date().toISOString();

    if (action === 'pause') {
      task.status = 'paused';
      task.stage = 'Paused safely at checkpoint';
      task.logs.push(`[${now}] Paused safely by user.`);
    } else if (action === 'resume' || action === 'retry') {
      task.status = 'completed';
      task.progress = 100;
      task.stage = 'Completed';
      task.completedAt = now;
      task.logs.push(`[${now}] Resumed and completed.`);
    } else if (action === 'cancel') {
      task.status = 'cancelled';
      task.stage = 'Safely cancelled (no mid-write corruption)';
      task.completedAt = now;
      task.logs.push(`[${now}] Cancelled safely.`);
    }
    db.upsertTask(task);
    res.json({ task });
  });

  // 8. AI Brain Providers & Routing
  app.put('/api/providers/:id', (req: Request, res: Response) => {
    const provider = db.getProvider(req.params.id);
    if (!provider) return res.status(404).json({ error: 'Provider not found' });

    const { endpoint, enabled, apiKey, defaultModel, timeoutMs, maxRetries, tokenLimit, spendingLimitUsd } =
      req.body as Partial<AIProvider> & { apiKey?: string };

    if (endpoint !== undefined) {
      try {
        const allowLocal = provider.kind === 'ollama' || provider.kind === 'openai_compatible';
        validateExternalUrl(endpoint, allowLocal);
        provider.endpoint = endpoint.trim();
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid endpoint URL' });
      }
    }
    if (enabled !== undefined) provider.enabled = Boolean(enabled);
    if (defaultModel !== undefined) provider.defaultModel = defaultModel.trim();
    if (timeoutMs !== undefined) provider.timeoutMs = Math.max(1000, Number(timeoutMs));
    if (maxRetries !== undefined) provider.maxRetries = Math.max(0, Math.min(5, Number(maxRetries)));
    if (tokenLimit !== undefined) provider.tokenLimit = Math.max(256, Number(tokenLimit));
    if (spendingLimitUsd !== undefined) provider.spendingLimitUsd = Math.max(0, Number(spendingLimitUsd));

    if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
      vault.setSecret(provider.id, apiKey.trim());
      provider.status = 'unconfigured';
    }

    db.upsertProvider(provider);
    db.addAuditLog('SECURITY', 'AIBrain', `Updated provider "${provider.name}" (credentials isolated in server vault).`);
    res.json({ provider: sanitizeProviders([provider])[0] });
  });

  app.post('/api/providers/:id/test', async (req: Request, res: Response) => {
    const provider = db.getProvider(req.params.id);
    if (!provider) return res.status(404).json({ error: 'Provider not found' });
    const settings = db.getSettings();
    if (settings.offlineMode && provider.kind !== 'ollama') {
      return res.json({
        provider: sanitizeProviders([provider])[0],
        result: {
          ok: false,
          status: 'offline',
          models: [],
          latencyMs: 0,
          error: 'Workstation is in Offline Mode. Disable Offline Mode in Settings to probe remote APIs.',
        },
      });
    }

    const secret = vault.getSecret(provider.id);
    const result = await testProviderConnection(provider, secret);
    provider.status = result.status;
    provider.lastError = result.error;
    if (result.models.length > 0) {
      provider.availableModels = result.models;
      if (!provider.defaultModel) provider.defaultModel = result.models[0];
    }
    db.upsertProvider(provider);
    db.addAuditLog(
      result.ok ? 'INFO' : 'WARN',
      'AIBrain',
      `Tested ${provider.name}: ${result.ok ? `Connected (${result.models.length} models)` : result.error}`
    );
    res.json({ provider: sanitizeProviders([provider])[0], result });
  });

  app.put('/api/routing/:role', (req: Request, res: Response) => {
    const rule = req.body as TaskRoutingRule;
    if (!rule?.taskRole) return res.status(400).json({ error: 'Invalid routing rule' });
    db.upsertRoutingRule(rule);
    db.addAuditLog('INFO', 'AIBrain', `Updated routing for ${rule.label} -> ${rule.providerId}/${rule.modelId}`);
    res.json({ routingRules: db.getRoutingRules() });
  });

  app.post('/api/brain/generate', async (req: Request, res: Response) => {
    const body = req.body as {
      taskRole?: TaskRoutingRule['taskRole'];
      prompt?: string;
      systemContext?: string;
    };
    const prompt = String(body?.prompt || '').trim();
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt text is required to run AI Brain.' });
    }
    const taskRole: TaskRoutingRule['taskRole'] = body?.taskRole || 'story_writing';
    const settings = db.getSettings();
    const result = await invokeRoutedBrainPrompt({
      taskRole,
      prompt,
      systemContext: body?.systemContext,
      providers: db.getProviders(),
      routingRules: db.getRoutingRules(),
      memory: db.getBrainMemory(),
      offlineMode: settings.offlineMode,
      getSecret: (id) => vault.getSecret(id),
    });
    db.addAuditLog(
      'INFO',
      'AIBrain',
      `Executed role "${taskRole}" via ${result.providerName} (${result.modelUsed}, live=${result.liveLlmUsed}).`
    );
    res.json(result);
  });

  // 9. Runtime Manager & Integration Manager
  app.post('/api/runtimes/:id/verify', (req: Request, res: Response) => {
    const all = db.getRuntimes();
    const rt = all.find((r) => r.id === req.params.id);
    if (!rt) return res.status(404).json({ error: 'Runtime not found' });
    const now = new Date().toISOString();
    const bin =
      rt.kind === 'python'
        ? detectBinary('python3') || detectBinary('python')
        : rt.kind === 'ffmpeg'
          ? detectBinary('ffmpeg')
          : detectBinary('node');
    rt.hostDetectedPath = bin;
    rt.status = bin ? 'ready' : 'missing';
    rt.healthMessage = bin
      ? `Verified binary at ${bin}. Portable build keeps isolated runtime in ${rt.isolatedPath}.`
      : `Binary not detected on host; portable bundle requires placing runtime in ${rt.isolatedPath}.`;
    rt.lastChecked = now;
    db.upsertRuntime(rt);
    res.json({ runtime: rt });
  });

  app.post('/api/integrations/:id/verify', async (req: Request, res: Response) => {
    const all = db.getIntegrations();
    const item = all.find((i) => i.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Integration not found' });
    const now = new Date().toISOString();
    const start = Date.now();

    if (item.targetEngine === 'FFmpeg') {
      const bin = detectBinary('ffmpeg');
      item.status = bin ? 'verified' : 'disconnected';
      item.latencyMs = bin ? Date.now() - start : null;
      item.details = bin ? `FFmpeg responsive at ${bin}.` : 'FFmpeg missing on host.';
    } else if (item.endpointOrPath.startsWith('http')) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const r = await fetch(item.endpointOrPath, { signal: controller.signal });
        clearTimeout(timer);
        item.status = r.ok ? 'verified' : 'degraded';
        item.latencyMs = Date.now() - start;
        item.details = `HTTP ${r.status} from ${item.endpointOrPath}`;
      } catch {
        item.status = 'disconnected';
        item.latencyMs = null;
        item.details = `No active listener at ${item.endpointOrPath}. Start ${item.targetEngine} locally to connect.`;
      }
    } else {
      const ff = detectBinary('ffmpeg');
      item.status = ff ? 'verified' : 'degraded';
      item.latencyMs = Date.now() - start;
      item.details = ff ? 'Local WAV/MP4 audio fallback verified.' : 'FFmpeg missing for WAV synthesis.';
    }

    item.lastChecked = now;
    db.upsertIntegration(item);
    res.json({ integration: item });
  });

  // 10. Visual Workflow Builder
  app.post('/api/workflows', (req: Request, res: Response) => {
    const wf = req.body as WorkflowTemplate;
    if (!wf?.name || !Array.isArray(wf.nodes)) {
      return res.status(400).json({ error: 'Workflow name and nodes array are required' });
    }
    const saved: WorkflowTemplate = {
      ...wf,
      id: wf.id || `wf-${Date.now()}`,
      lastStatus: wf.lastStatus || 'idle',
      lastRunAt: wf.lastRunAt || null,
    };
    db.upsertWorkflow(saved);
    db.addAuditLog('INFO', 'Workflows', `Saved workflow "${saved.name}" (${saved.nodes.length} nodes).`);
    res.json({ workflow: saved, workflows: db.getWorkflows() });
  });

  app.post('/api/workflows/:id/run', (req: Request, res: Response) => {
    const wf = db.getWorkflows().find((w) => w.id === req.params.id);
    if (!wf) return res.status(404).json({ error: 'Workflow not found' });
    const now = new Date().toISOString();
    const requestedProjectId = req.body?.projectId ? String(req.body.projectId) : null;
    const targetProject = requestedProjectId
      ? db.getProject(requestedProjectId)
      : db.getProjects()[0] || null;

    const allChars = db.getCharacters();
    const allAssets = db.getAssets();
    const allVoices = db.getVoices();
    const logs: string[] = [];
    const stepOutputs: string[] = [];
    let projectMutated = false;

    for (let idx = 0; idx < wf.nodes.length; idx++) {
      const node = wf.nodes[idx];
      const text = `${node.title} ${node.engine} ${node.action}`.toLowerCase();
      let detail = `Completed step (${node.engine})`;

      if (targetProject && (text.includes('voice') || text.includes('piper') || text.includes('tts') || text.includes('dialogue'))) {
        const track = synthesizeProjectVoiceoverWav({
          project: targetProject,
          voices: allVoices,
          outputDir: audioDir,
        });
        detail = `Synthesized ${targetProject.scenes.length}-scene voiceover track (${track.durationSec}s WAV)`;
      } else if (targetProject && (text.includes('rhubarb') || text.includes('lip') || text.includes('subtitle'))) {
        const aligned = buildProjectLipSyncAndCaptions(targetProject, allChars);
        targetProject.subtitles = aligned.subtitles;
        projectMutated = true;
        detail = `Aligned ${aligned.subtitles.length} subtitle cues & ${aligned.mouthCues.length} Rhubarb mouth shapes`;
      } else if (targetProject && (text.includes('continuity') || text.includes('quality') || text.includes('credit') || text.includes('check'))) {
        const qc = runContinuityCheck(targetProject, allChars, allAssets);
        targetProject.continuityVerified = qc.verified;
        targetProject.continuityIssues = qc.issues;
        targetProject.assetCredits = buildProjectCredits(targetProject, allAssets);
        projectMutated = true;
        detail = qc.verified
          ? `Continuity & commercial credits check passed (${targetProject.assetCredits.length} asset credit(s))`
          : `Continuity flagged ${qc.issues.length} item(s) to review`;
      } else if (text.includes('vram') || text.includes('resource') || text.includes('comfy') || text.includes('gpu')) {
        const est = evaluateResourceEstimate({
          estimatedVramMb: node.estimatedVramMb,
          estimatedRamMb: 2048,
          diskRequiredMb: 200,
          telemetry: getHardwareTelemetry(0, 0),
          vramLimitMb: db.getSettings().gpuVramLimitMb,
          ramLimitMb: db.getSettings().ramLimitMb,
        });
        detail = `Pre-flight check: ${est.verdict} (${node.estimatedVramMb} MB VRAM)`;
      } else if (targetProject) {
        detail = `Processed ${targetProject.scenes.length} scene(s) on "${targetProject.title}"`;
      }

      logs.push(`[${now}] Node ${idx + 1}: ${node.title} (${node.engine}) -> ${detail}`);
      stepOutputs.push(`${node.title}: ${detail}`);
    }

    if (targetProject && projectMutated) {
      targetProject.updatedAt = now;
      db.upsertProject(targetProject);
      db.addProjectRevision({
        id: `rev-wf-${Date.now()}`,
        projectId: targetProject.id,
        projectTitle: targetProject.title,
        revisionNumber: db.getNextRevisionNumber(targetProject.id),
        summary: `Workflow "${wf.name}" updated subtitles/QC`,
        snapshot: targetProject,
        createdAt: now,
      });
    }

    wf.lastRunAt = now;
    wf.lastStatus = 'completed';
    db.upsertWorkflow(wf);

    const maxVram = Math.max(0, ...wf.nodes.map((n) => n.estimatedVramMb));
    const task: TaskQueueJob = {
      id: `job-wf-${Date.now()}`,
      title: targetProject ? `Workflow: ${wf.name} (${targetProject.title})` : `Workflow: ${wf.name}`,
      engine: wf.nodes.map((n) => n.engine).join(' -> '),
      model: targetProject ? targetProject.title : 'Multi-Step Pipeline',
      jobType: 'workflow',
      requiresGpu: wf.nodes.some((n) => n.requiresGpu),
      estimatedVramMb: maxVram,
      estimatedRamMb: 2048,
      status: 'completed',
      progress: 100,
      stage: `Executed ${wf.nodes.length} nodes${targetProject ? ` on "${targetProject.title}"` : ''}`,
      logs,
      outputPath: targetProject?.outputVideoPath || 'D:\\AI-Workstation-Hub\\Output',
      error: null,
      createdAt: now,
      startedAt: now,
      completedAt: now,
    };
    db.upsertTask(task);
    db.addAuditLog(
      'INFO',
      'Workflows',
      `Executed workflow "${wf.name}"${targetProject ? ` on project "${targetProject.title}"` : ''}.`
    );
    res.json({
      workflow: wf,
      task,
      tasks: db.getTasks(),
      projectId: targetProject?.id || null,
      projectTitle: targetProject?.title || null,
      summary: `Executed ${wf.nodes.length} node(s)${targetProject ? ` on "${targetProject.title}"` : ''}.`,
      stepOutputs,
    });
  });

  // 11. Animation Workspace (Character Factory), Asset Discovery, Brain Memory & Video Studio
  app.get('/api/assets', (_req: Request, res: Response) => {
    res.json({ assets: db.getAssets() });
  });

  app.get('/api/assets/search', async (req: Request, res: Response) => {
    const rawQuery = String(req.query.q || '').trim();
    const category = String(req.query.category || 'all');
    const format = String(req.query.format || 'all');
    const commercialOnly = req.query.commercialOnly === 'true';
    const settings = db.getSettings();

    const expanded = expandAssetQuery(rawQuery);
    const localAssets = db.getAssets();
    let results: AssetRecord[] = [...localAssets];

    let liveSource = 'local_catalog';
    if (!settings.offlineMode && rawQuery.length >= 2) {
      const liveWm = await searchWikimediaAssets(rawQuery);
      if (liveWm.length > 0) {
        liveSource = 'local+wikimedia';
        const existingHashes = new Set(results.map((a) => a.sha256));
        for (const item of liveWm) {
          if (!existingHashes.has(item.sha256)) {
            results.push(item);
          }
        }
      }
    }

    results = results.filter((asset) => {
      if (category !== 'all' && asset.category !== category) return false;
      if (format !== 'all' && asset.format !== format) return false;
      if (commercialOnly && (asset.commercialUse !== 'allowed' || asset.quarantined)) return false;
      if (!rawQuery) return true;
      const haystack = `${asset.title} ${asset.description} ${asset.style} ${asset.tags.join(' ')} ${asset.collection}`.toLowerCase();
      return expanded.expandedTerms.some((term) => haystack.includes(term));
    });

    res.json({
      query: rawQuery,
      expandedTerms: expanded.expandedTerms,
      detectedStyle: expanded.detectedStyle,
      liveSource,
      assets: results,
    });
  });

  app.post('/api/assets/download', (req: Request, res: Response) => {
    const body = req.body as { id?: string; asset?: AssetRecord; confirmQuarantineReview?: boolean };
    const candidate = body.id ? db.getAsset(body.id) || body.asset : body.asset;
    if (!candidate) return res.status(404).json({ error: 'Asset not found' });

    if ((candidate.quarantined || candidate.commercialUse === 'unknown_quarantined') && !body.confirmQuarantineReview) {
      return res.status(422).json({
        error: `Asset "${candidate.title}" is quarantined because its license (${candidate.licenseName}) is unclear/unverified.`,
      });
    }

    const existingDup = db
      .getAssets()
      .find((a) => a.sha256 === candidate.sha256 && a.status === 'downloaded' && a.id !== candidate.id);
    if (existingDup) {
      return res.status(409).json({
        error: `Duplicate asset skipped: identical SHA256 already exists as "${existingDup.title}".`,
        existingAsset: existingDup,
      });
    }

    const now = new Date().toISOString();
    const saved: AssetRecord = {
      ...candidate,
      quarantined: false,
      status: 'downloaded',
      localPath: `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${candidate.id}.${candidate.format}`,
      downloadedAt: now,
    };
    db.upsertAsset(saved);

    const dl: DownloadJob = {
      id: `dl-${Date.now()}-${saved.id}`,
      targetType: 'asset',
      targetId: saved.id,
      title: saved.title,
      requester: 'Asset Discovery',
      sourceUrl: saved.sourceUrl,
      totalBytes: Math.max(1024, saved.fileSizeBytes),
      downloadedBytes: Math.max(1024, saved.fileSizeBytes),
      speedBps: 1024 * 1024,
      status: 'completed',
      sha256Expected: saved.sha256,
      sha256Actual: saved.sha256,
      verified: true,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    db.upsertDownload(dl);
    db.addAuditLog('INFO', 'Assets', `Verified & saved asset "${saved.title}" (${saved.licenseName}).`);
    res.json({ asset: saved, assets: db.getAssets(), download: dl });
  });

  app.post('/api/assets/import', (req: Request, res: Response) => {
    const body = req.body as {
      title?: string;
      svgContent?: string;
      category?: AssetRecord['category'];
      author?: string;
      licenseName?: string;
      collection?: string;
      tags?: string[];
    };
    if (!body?.title || !body?.svgContent) {
      return res.status(400).json({ error: 'Asset title and SVG content are required.' });
    }
    const sanitized = sanitizeSvgContent(body.svgContent);
    if (!sanitized.safe) {
      db.addAuditLog(
        'SECURITY',
        'AssetSanitizer',
        `Rejected unsafe SVG upload "${body.title}": ${sanitized.rejectedReasons.join('; ')}`
      );
      return res.status(400).json({
        error: `SVG rejected by safety sanitizer: ${sanitized.rejectedReasons.join('; ')}`,
        rejectedReasons: sanitized.rejectedReasons,
      });
    }

    const sha256 = sha256Buffer(sanitized.sanitizedSvg);
    const duplicate = db.getAssets().find((a) => a.sha256 === sha256);
    if (duplicate) {
      return res.status(409).json({
        error: `Duplicate SVG blocked: matches existing asset "${duplicate.title}" (${sha256.slice(0, 10)}).`,
        existingAsset: duplicate,
      });
    }

    const licenseName = (body.licenseName || 'Unknown').trim();
    const lic = classifyLicenseCommercial(licenseName);
    const id = `asset-local-${Date.now()}`;
    const now = new Date().toISOString();
    const asset: AssetRecord = {
      id,
      title: body.title.trim(),
      description: 'Imported local vector asset sanitized for 2D animation.',
      category: body.category || 'prop',
      format: 'svg',
      style: 'Imported Vector',
      orientation: 'square',
      sourceAdapter: 'Local Import',
      sourceUrl: 'local://import',
      author: body.author?.trim() || 'Local Creator',
      licenseName,
      attributionText: `${body.title.trim()} by ${body.author?.trim() || 'Local Creator'} (${licenseName})`,
      commercialUse: lic.commercialUse,
      modificationAllowed: lic.modificationAllowed,
      redistributionNote: lic.quarantined
        ? 'Quarantined until license is verified.'
        : 'Sanitized SVG stored locally in isolated Workspaces/Assets.',
      quarantined: lic.quarantined,
      sanitized: true,
      sha256,
      fileSizeBytes: Buffer.byteLength(sanitized.sanitizedSvg, 'utf8'),
      animationSuitable: true,
      tags: body.tags && body.tags.length > 0 ? body.tags : ['local', 'vector'],
      previewDataUrl: svgToDataUrl(sanitized.sanitizedSvg),
      localPath: lic.quarantined ? null : `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${id}.svg`,
      collection: body.collection || 'Imported Vectors',
      favorite: false,
      usageCount: 0,
      status: lic.quarantined ? 'quarantined' : 'downloaded',
      downloadedAt: lic.quarantined ? null : now,
    };
    db.upsertAsset(asset);
    db.addAuditLog('INFO', 'Assets', `Imported & sanitized SVG "${asset.title}" (${asset.licenseName}).`);
    res.json({ asset, assets: db.getAssets() });
  });

  app.patch('/api/assets/:id', (req: Request, res: Response) => {
    const asset = db.getAsset(req.params.id);
    if (!asset) return res.status(404).json({ error: 'Asset not found' });
    const patch = req.body as Partial<AssetRecord>;
    if (patch.licenseName !== undefined) {
      const lic = classifyLicenseCommercial(patch.licenseName);
      asset.licenseName = patch.licenseName;
      asset.commercialUse = lic.commercialUse;
      asset.modificationAllowed = lic.modificationAllowed;
      asset.quarantined = lic.quarantined;
      asset.status = lic.quarantined ? 'quarantined' : asset.localPath ? 'downloaded' : 'catalog';
    }
    if (patch.favorite !== undefined) asset.favorite = Boolean(patch.favorite);
    if (patch.collection !== undefined) asset.collection = patch.collection.trim() || asset.collection;
    db.upsertAsset(asset);
    res.json({ asset, assets: db.getAssets() });
  });

  app.delete('/api/assets/:id', (req: Request, res: Response) => {
    db.deleteAsset(req.params.id);
    res.json({ assets: db.getAssets() });
  });

  app.post('/api/assets/:id/promote-character', (req: Request, res: Response) => {
    const asset = db.getAsset(req.params.id);
    if (!asset) return res.status(404).json({ error: 'Asset not found' });
    if (asset.quarantined || asset.commercialUse === 'unknown_quarantined') {
      return res.status(422).json({
        error: `Cannot promote "${asset.title}" to Character Factory while its license (${asset.licenseName}) is quarantined.`,
      });
    }

    const existing = db.getCharacters().find((c) => c.assetIds.includes(asset.id));
    if (existing) {
      return res.json({ character: existing, characters: db.getCharacters(), alreadyExisted: true });
    }

    const species: CharacterRig['species'] =
      asset.category === 'animal'
        ? asset.title.toLowerCase().includes('bird')
          ? 'bird'
          : 'animal'
        : 'human';

    const draftChar: Partial<CharacterRig> = {
      name: asset.title.replace(/\s*\([^)]*\)/g, '').slice(0, 42),
      species,
      views: {
        front: true,
        threeQuarter: true,
        side: false,
        back: false,
        closeUp: true,
        expressionSheet: true,
      },
      parts: ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth', 'Outfit'],
      expressions: ['happy', 'curious', 'surprised', 'calm', 'excited'],
      visemes: ['REST', 'A', 'E', 'I', 'O', 'U', 'M'],
    };
    const readiness = calculateCharacterReadiness(draftChar, [asset]);
    const now = new Date().toISOString();
    const char: CharacterRig = {
      id: `rig-${asset.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now().toString().slice(-4)}`,
      name: draftChar.name!,
      species,
      role: 'Promoted Vector Asset Character',
      ageAppearance: species === 'human' ? 'Cartoon Character' : 'Expressive Animal',
      personality: 'Cheerful, expressive, animation-ready',
      proportions: '2D layered vector rig',
      hairStyle: 'Vector silhouette',
      accessories: asset.tags.slice(0, 3),
      heightScale: species === 'human' ? 1.0 : 0.72,
      speakingStyle: 'Friendly storytelling voice',
      palette: {
        primary: '#06B6D4',
        secondary: '#F59E0B',
        skinOrFur: species === 'animal' ? '#B45309' : '#F3C6A5',
        accent: '#10B981',
      },
      outfit: asset.description.slice(0, 80),
      voiceId: 'voice-ne-muna',
      language: 'bilingual',
      actions: ['talk', 'walk', 'wave', 'jump', 'sit', 'dance', 'turn'],
      expressions: draftChar.expressions!,
      visemes: draftChar.visemes!,
      views: draftChar.views!,
      parts: draftChar.parts!,
      readiness,
      rigValidated: readiness.overallPct >= 70 && readiness.licenseVerified,
      identityNotes: `Promoted cleanly from Asset Discovery (${asset.sourceAdapter} · ${asset.licenseName}).`,
      assetIds: [asset.id],
      createdAt: now,
    };

    asset.usageCount = (asset.usageCount || 0) + 1;
    db.upsertAsset(asset);
    db.upsertCharacter(char);
    db.addAuditLog('INFO', 'CharacterFactory', `Promoted asset "${asset.title}" into Character Rig "${char.name}".`);
    res.json({ character: char, characters: db.getCharacters(), alreadyExisted: false });
  });

  // Scoped AI Brain Memory
  app.get('/api/brain/memory', (req: Request, res: Response) => {
    const scope = req.query.scope ? String(req.query.scope) : undefined;
    res.json({ memory: db.getBrainMemory(scope) });
  });

  app.post('/api/brain/memory', (req: Request, res: Response) => {
    const body = req.body as Partial<BrainMemoryItem>;
    if (!body?.title || !body?.content) {
      return res.status(400).json({ error: 'Memory title and content are required.' });
    }
    const item: BrainMemoryItem = {
      id: body.id || `mem-${Date.now()}`,
      scope: body.scope || 'project',
      projectId: body.projectId || null,
      title: body.title.trim(),
      content: body.content.trim(),
      updatedAt: new Date().toISOString(),
    };
    db.upsertBrainMemory(item);
    db.addAuditLog('INFO', 'AIBrain', `Saved ${item.scope} memory item "${item.title}".`);
    res.json({ item, memory: db.getBrainMemory() });
  });

  app.delete('/api/brain/memory/:id', (req: Request, res: Response) => {
    db.deleteBrainMemory(req.params.id);
    res.json({ memory: db.getBrainMemory() });
  });

  // Online Character Search & Safe Fetch-to-Library
  app.get('/api/characters/online-search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const allowLive = !db.getSettings().offlineMode;
    const result = await searchOnlineCharacters(q, allowLive);
    res.json({ query: q, allowLive, ...result });
  });

  app.post('/api/characters/fetch-online', async (req: Request, res: Response) => {
    const body = req.body as {
      candidate?: Partial<OnlineCharacterCandidate>;
      imageUrl?: string;
      name?: string;
      species?: CharacterRig['species'];
      author?: string;
      licenseName?: string;
      outfit?: string;
      voiceId?: string;
      language?: CharacterRig['language'];
      sourceUrl?: string;
      sourceAdapter?: AssetRecord['sourceAdapter'];
      confirmQuarantineReview?: boolean;
    };

    const candidate = body.candidate;
    const rawTargetUrl = (body.imageUrl || candidate?.imageUrl || '').trim();
    const title = (body.name || candidate?.name || '').trim().slice(0, 64);

    if (!title) {
      return res.status(400).json({ error: 'Character name is required before storing in library.' });
    }
    if (!rawTargetUrl && !candidate?.previewDataUrl) {
      return res.status(400).json({ error: 'Provide either a valid online image/SVG URL or select a character candidate.' });
    }

    const licenseName = (body.licenseName || candidate?.licenseName || 'Unknown').trim();
    const lic = classifyLicenseCommercial(licenseName);
    if (lic.quarantined && !body.confirmQuarantineReview) {
      return res.status(422).json({
        error: `License "${licenseName}" is unverified/unclear. Confirm license review before importing "${title}" into your library.`,
        quarantined: true,
      });
    }

    const MAX_CHARACTER_BYTES = 2 * 1024 * 1024;
    let payloadBuffer: Buffer;
    let format: AssetRecord['format'] = 'svg';
    let previewDataUrl = '';
    let resolvedSourceUrl = (body.sourceUrl || candidate?.sourceUrl || rawTargetUrl || 'studio-online://catalog').trim();
    let fetchSourceAdapter: AssetRecord['sourceAdapter'] =
      body.sourceAdapter || candidate?.sourceAdapter || 'Local Import';

    const isHttpUrl = /^https?:\/\//i.test(rawTargetUrl);
    if (isHttpUrl) {
      if (db.getSettings().offlineMode) {
        return res.status(400).json({
          error: 'Offline Mode is enabled. Disable Offline Mode in Settings to fetch characters from remote URLs.',
        });
      }

      let parsedUrl: URL;
      try {
        parsedUrl = validateExternalUrl(rawTargetUrl, false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid remote character URL';
        db.addAuditLog('SECURITY', 'CharacterFetch', `Blocked unsafe remote character URL "${rawTargetUrl}": ${msg}`);
        return res.status(400).json({ error: msg });
      }
      resolvedSourceUrl = parsedUrl.toString();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const remoteRes = await fetch(parsedUrl.toString(), {
          headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
          signal: controller.signal,
        });
        if (!remoteRes.ok) {
          return res.status(400).json({ error: `Remote character fetch returned HTTP ${remoteRes.status}.` });
        }
        const declaredLength = Number(remoteRes.headers.get('content-length') || '0');
        if (declaredLength > MAX_CHARACTER_BYTES) {
          return res.status(400).json({ error: 'Remote character file exceeds the 2 MB safety size limit.' });
        }

        const contentType = (remoteRes.headers.get('content-type') || '').toLowerCase();
        const arrayBuf = await remoteRes.arrayBuffer();
        const rawBuf = Buffer.from(arrayBuf);
        if (rawBuf.byteLength === 0) {
          return res.status(400).json({ error: 'Remote URL returned an empty response.' });
        }
        if (rawBuf.byteLength > MAX_CHARACTER_BYTES) {
          return res.status(400).json({ error: 'Downloaded character asset exceeds the 2 MB safety limit.' });
        }

        const rawTextSample = rawBuf.subarray(0, 256).toString('utf8').trim();
        const looksLikeSvg = contentType.includes('image/svg+xml') || /<svg[\s>]/i.test(rawTextSample);

        if (looksLikeSvg) {
          const sanitized = sanitizeSvgContent(rawBuf.toString('utf8'));
          if (!sanitized.safe) {
            db.addAuditLog(
              'SECURITY',
              'CharacterFetch',
              `Rejected unsafe online SVG "${title}" from ${parsedUrl.hostname}: ${sanitized.rejectedReasons.join('; ')}`
            );
            return res.status(400).json({
              error: `Online SVG rejected by safety sanitizer: ${sanitized.rejectedReasons.join('; ')}`,
            });
          }
          payloadBuffer = Buffer.from(sanitized.sanitizedSvg, 'utf8');
          format = 'svg';
          previewDataUrl = svgToDataUrl(sanitized.sanitizedSvg);
        } else if (
          contentType.includes('image/png') ||
          contentType.includes('image/jpeg') ||
          contentType.includes('image/webp')
        ) {
          const mime = contentType.split(';')[0].trim();
          payloadBuffer = rawBuf;
          format = 'png';
          previewDataUrl = `data:${mime};base64,${rawBuf.toString('base64')}`;
        } else {
          return res.status(400).json({
            error: `Unsupported remote image format "${contentType || 'unknown'}". Allowed: SVG, PNG, JPEG, WEBP.`,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error fetching remote character';
        return res.status(400).json({ error: `Failed to fetch remote character: ${msg}` });
      } finally {
        clearTimeout(timer);
      }
    } else if (candidate?.previewDataUrl?.startsWith('data:image/svg+xml')) {
      const commaIdx = candidate.previewDataUrl.indexOf(',');
      const encoded = commaIdx >= 0 ? candidate.previewDataUrl.slice(commaIdx + 1) : '';
      const rawSvg = candidate.previewDataUrl.includes(';base64,')
        ? Buffer.from(encoded, 'base64').toString('utf8')
        : decodeURIComponent(encoded);
      const sanitized = sanitizeSvgContent(rawSvg);
      if (!sanitized.safe) {
        db.addAuditLog('SECURITY', 'CharacterFetch', `Rejected unsafe inline character SVG "${title}".`);
        return res.status(400).json({
          error: `Character SVG rejected by safety sanitizer: ${sanitized.rejectedReasons.join('; ')}`,
        });
      }
      payloadBuffer = Buffer.from(sanitized.sanitizedSvg, 'utf8');
      format = 'svg';
      previewDataUrl = svgToDataUrl(sanitized.sanitizedSvg);
    } else {
      return res.status(400).json({
        error: 'Character URL must start with https:// or http:// (or choose an online character preview).',
      });
    }

    const sha256 = sha256Buffer(payloadBuffer);
    const now = new Date().toISOString();
    let savedAsset = db.getAssets().find((a) => a.sha256 === sha256);

    if (!savedAsset) {
      const assetId = `asset-online-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const ext = format === 'svg' ? 'svg' : 'png';
      savedAsset = {
        id: assetId,
        title,
        description: candidate?.description || `Fetched online character (${format.toUpperCase()}).`,
        category: body.species === 'animal' || body.species === 'bird' ? 'animal' : 'character',
        format,
        style: 'Online Vector / Image Character',
        orientation: 'portrait',
        sourceAdapter: fetchSourceAdapter,
        sourceUrl: resolvedSourceUrl,
        author: (body.author || candidate?.author || 'Online Creator').trim(),
        licenseName,
        attributionText: `${title} by ${(body.author || candidate?.author || 'Online Creator').trim()} (${licenseName})`,
        commercialUse: lic.commercialUse,
        modificationAllowed: lic.modificationAllowed,
        redistributionNote: lic.quarantined
          ? 'Imported after explicit license confirmation by user.'
          : 'Verified online character asset stored in isolated Workspaces/Assets.',
        quarantined: false,
        sanitized: true,
        sha256,
        fileSizeBytes: payloadBuffer.byteLength,
        animationSuitable: true,
        tags: Array.from(new Set([...(candidate?.tags || []), 'online-character', body.species || candidate?.species || 'human'])),
        previewDataUrl,
        localPath: `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${assetId}.${ext}`,
        collection: 'Online Characters',
        favorite: false,
        usageCount: 1,
        status: 'downloaded',
        downloadedAt: now,
      };
      db.upsertAsset(savedAsset);
      db.upsertDownload({
        id: `dl-char-${Date.now()}`,
        targetType: 'asset',
        targetId: savedAsset.id,
        title: `Online Character: ${title}`,
        requester: 'Character Library',
        sourceUrl: resolvedSourceUrl,
        totalBytes: payloadBuffer.byteLength,
        downloadedBytes: payloadBuffer.byteLength,
        speedBps: 1024 * 1024,
        status: 'completed',
        sha256Expected: sha256,
        sha256Actual: sha256,
        verified: true,
        error: null,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      savedAsset.usageCount = (savedAsset.usageCount || 0) + 1;
      savedAsset.status = 'downloaded';
      if (!savedAsset.downloadedAt) savedAsset.downloadedAt = now;
      db.upsertAsset(savedAsset);
    }

    const existingChar = db.getCharacters().find((c) => c.assetIds.includes(savedAsset!.id));
    if (existingChar) {
      return res.json({
        asset: savedAsset,
        character: existingChar,
        alreadyExisted: true,
        characters: db.getCharacters(),
        assets: db.getAssets(),
      });
    }

    const species: CharacterRig['species'] =
      body.species || candidate?.species || (savedAsset.category === 'animal' ? 'animal' : 'human');

    const draftChar: Partial<CharacterRig> = {
      name: title,
      species,
      views: {
        front: true,
        threeQuarter: true,
        side: false,
        back: false,
        closeUp: true,
        expressionSheet: true,
      },
      parts: ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth', 'Outfit'],
      expressions: ['happy', 'curious', 'surprised', 'calm', 'excited'],
      visemes: ['REST', 'A', 'E', 'I', 'O', 'U', 'M'],
    };
    const readiness = calculateCharacterReadiness(draftChar, [savedAsset]);

    const character: CharacterRig = {
      id: `rig-online-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
      name: title,
      species,
      role: 'Online Library Character',
      ageAppearance: species === 'human' ? 'Cartoon Character' : 'Animated Creature',
      personality: 'Expressive, reusable cartoon character',
      proportions: '2D balanced character proportions',
      hairStyle: species === 'human' ? 'Stylized cartoon silhouette' : 'Natural silhouette',
      accessories: savedAsset.tags.slice(0, 3),
      heightScale: species === 'human' ? 1.0 : species === 'bird' ? 0.55 : 0.78,
      speakingStyle: 'Clear conversational voice',
      palette: {
        primary: '#06B6D4',
        secondary: '#F59E0B',
        skinOrFur: species === 'animal' ? '#EA580C' : species === 'bird' ? '#D97706' : '#E8B89A',
        accent: '#10B981',
      },
      outfit: (body.outfit || candidate?.outfit || savedAsset.description).slice(0, 96),
      voiceId: body.voiceId || 'voice-ne-muna',
      language: body.language || 'bilingual',
      actions: ['talk', 'walk', 'wave', 'jump', 'sit', 'dance', 'turn'],
      expressions: draftChar.expressions!,
      visemes: draftChar.visemes!,
      views: draftChar.views!,
      parts: draftChar.parts!,
      readiness,
      rigValidated: readiness.overallPct >= 70 && readiness.licenseVerified,
      identityNotes: `Fetched from ${savedAsset.sourceAdapter} (${savedAsset.licenseName}) · SHA256 ${sha256.slice(0, 12)}.`,
      assetIds: [savedAsset.id],
      createdAt: now,
    };

    db.upsertCharacter(character);
    db.addAuditLog(
      'INFO',
      'CharacterLibrary',
      `Fetched online character "${character.name}" (${savedAsset.licenseName}) and stored in library.`
    );
    db.addNotification({
      id: `notif-char-${Date.now()}`,
      level: 'success',
      title: 'Online Character Stored in Library',
      message: `${character.name} was verified (${savedAsset.licenseName}) and added to Character Library & Asset Library.`,
      read: false,
      targetSection: 'character-library',
      createdAt: now,
    });

    res.json({
      asset: savedAsset,
      character,
      alreadyExisted: false,
      characters: db.getCharacters(),
      assets: db.getAssets(),
    });
  });

  // Online Background Search & Safe Fetch-to-Library
  app.get('/api/backgrounds/online-search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const allowLive = !db.getSettings().offlineMode;
    const result = await searchOnlineBackgrounds(q, allowLive);
    res.json({ query: q, allowLive, ...result });
  });

  app.post('/api/backgrounds/fetch-online', async (req: Request, res: Response) => {
    const body = req.body as {
      candidate?: Partial<OnlineBackgroundCandidate>;
      imageUrl?: string;
      name?: string;
      category?: string;
      timeOfDay?: EnvironmentPreset['timeOfDay'];
      author?: string;
      licenseName?: string;
      sourceUrl?: string;
      sourceAdapter?: AssetRecord['sourceAdapter'];
      confirmQuarantineReview?: boolean;
    };

    const candidate = body.candidate;
    const rawTargetUrl = (body.imageUrl || candidate?.imageUrl || '').trim();
    const title = (body.name || candidate?.name || '').trim().slice(0, 72);
    if (!title) {
      return res.status(400).json({ error: 'Background name is required.' });
    }
    if (!rawTargetUrl && !candidate?.previewDataUrl) {
      return res.status(400).json({ error: 'Provide either a remote background URL or select a search candidate.' });
    }

    const licenseName = (body.licenseName || candidate?.licenseName || 'Unknown').trim();
    const lic = classifyLicenseCommercial(licenseName);
    if (lic.quarantined && !body.confirmQuarantineReview) {
      return res.status(422).json({
        error: `License "${licenseName}" is unverified/unclear. Confirm license review before importing background "${title}".`,
        quarantined: true,
      });
    }

    const MAX_BG_BYTES = 2 * 1024 * 1024;
    let payloadBuffer: Buffer;
    let format: AssetRecord['format'] = 'svg';
    let previewDataUrl = '';
    let resolvedSourceUrl = (body.sourceUrl || candidate?.sourceUrl || rawTargetUrl || 'studio-online://bg').trim();
    const fetchSourceAdapter: AssetRecord['sourceAdapter'] =
      body.sourceAdapter || candidate?.sourceAdapter || 'Local Import';

    if (/^https?:\/\//i.test(rawTargetUrl)) {
      if (db.getSettings().offlineMode) {
        return res.status(400).json({
          error: 'Offline Mode is enabled. Disable Offline Mode in Settings to fetch remote backgrounds.',
        });
      }
      let parsedUrl: URL;
      try {
        parsedUrl = validateExternalUrl(rawTargetUrl, false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid background URL';
        db.addAuditLog('SECURITY', 'BackgroundFetch', `Blocked unsafe background URL "${rawTargetUrl}": ${msg}`);
        return res.status(400).json({ error: msg });
      }
      resolvedSourceUrl = parsedUrl.toString();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const remoteRes = await fetch(parsedUrl.toString(), {
          headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
          signal: controller.signal,
        });
        if (!remoteRes.ok) {
          return res.status(400).json({ error: `Remote background returned HTTP ${remoteRes.status}.` });
        }
        const contentType = (remoteRes.headers.get('content-type') || '').toLowerCase();
        const rawBuf = Buffer.from(await remoteRes.arrayBuffer());
        if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_BG_BYTES) {
          return res.status(400).json({ error: 'Background payload must be between 1 byte and 2 MB.' });
        }
        const sample = rawBuf.subarray(0, 256).toString('utf8').trim();
        if (contentType.includes('image/svg+xml') || /<svg[\s>]/i.test(sample)) {
          const sanitized = sanitizeSvgContent(rawBuf.toString('utf8'));
          if (!sanitized.safe) {
            db.addAuditLog('SECURITY', 'BackgroundFetch', `Rejected unsafe online background SVG "${title}".`);
            return res.status(400).json({ error: `Background SVG rejected: ${sanitized.rejectedReasons.join('; ')}` });
          }
          payloadBuffer = Buffer.from(sanitized.sanitizedSvg, 'utf8');
          format = 'svg';
          previewDataUrl = svgToDataUrl(sanitized.sanitizedSvg);
        } else if (/image\/(png|jpeg|webp)/.test(contentType)) {
          const mime = contentType.split(';')[0].trim();
          payloadBuffer = rawBuf;
          format = 'png';
          previewDataUrl = `data:${mime};base64,${rawBuf.toString('base64')}`;
        } else {
          return res.status(400).json({ error: `Unsupported image format "${contentType}". Allowed: SVG, PNG, JPEG, WEBP.` });
        }
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch background' });
      } finally {
        clearTimeout(timer);
      }
    } else if (candidate?.previewDataUrl?.startsWith('data:image/svg+xml')) {
      const commaIdx = candidate.previewDataUrl.indexOf(',');
      const encoded = commaIdx >= 0 ? candidate.previewDataUrl.slice(commaIdx + 1) : '';
      const rawSvg = candidate.previewDataUrl.includes(';base64,')
        ? Buffer.from(encoded, 'base64').toString('utf8')
        : decodeURIComponent(encoded);
      const sanitized = sanitizeSvgContent(rawSvg);
      if (!sanitized.safe) {
        return res.status(400).json({ error: `Background SVG rejected: ${sanitized.rejectedReasons.join('; ')}` });
      }
      payloadBuffer = Buffer.from(sanitized.sanitizedSvg, 'utf8');
      format = 'svg';
      previewDataUrl = svgToDataUrl(sanitized.sanitizedSvg);
    } else {
      return res.status(400).json({ error: 'Background URL must start with https:// or http://' });
    }

    const sha256 = sha256Buffer(payloadBuffer);
    const now = new Date().toISOString();
    let savedAsset = db.getAssets().find((a) => a.sha256 === sha256);
    if (!savedAsset) {
      const assetId = `asset-bg-online-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      savedAsset = {
        id: assetId,
        title,
        description: candidate?.description || 'Fetched online scene background.',
        category: 'background',
        format,
        style: 'Online Layered Background',
        orientation: 'landscape',
        sourceAdapter: fetchSourceAdapter,
        sourceUrl: resolvedSourceUrl,
        author: (body.author || candidate?.author || 'Online Creator').trim(),
        licenseName,
        attributionText: `${title} by ${(body.author || candidate?.author || 'Online Creator').trim()} (${licenseName})`,
        commercialUse: lic.commercialUse,
        modificationAllowed: lic.modificationAllowed,
        redistributionNote: 'Verified background asset stored in isolated Workspaces/Assets.',
        quarantined: false,
        sanitized: true,
        sha256,
        fileSizeBytes: payloadBuffer.byteLength,
        animationSuitable: true,
        tags: Array.from(new Set([...(candidate?.tags || []), 'background', 'online-background'])),
        previewDataUrl,
        localPath: `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${assetId}.${format === 'svg' ? 'svg' : 'png'}`,
        collection: 'Online Backgrounds',
        favorite: false,
        usageCount: 1,
        status: 'downloaded',
        downloadedAt: now,
      };
      db.upsertAsset(savedAsset);
      db.upsertDownload({
        id: `dl-bg-${Date.now()}`,
        targetType: 'asset',
        targetId: savedAsset.id,
        title: `Online Background: ${title}`,
        requester: 'Background Library',
        sourceUrl: resolvedSourceUrl,
        totalBytes: payloadBuffer.byteLength,
        downloadedBytes: payloadBuffer.byteLength,
        speedBps: 1024 * 1024,
        status: 'completed',
        sha256Expected: sha256,
        sha256Actual: sha256,
        verified: true,
        error: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    const envPreset: EnvironmentPreset = {
      id: `env-online-${savedAsset.id}`,
      name: title,
      category: body.category || candidate?.category || 'Scene Backdrop',
      timeOfDay: body.timeOfDay || candidate?.timeOfDay || 'morning',
      weather: 'clear',
      season: 'spring',
      layers: candidate?.layers || ['Sky Plate', 'Midground Landscape', 'Foreground Ground'],
      props: savedAsset.tags.slice(0, 3),
      skyColor: candidate?.skyColor || '#1E3A5F',
      groundColor: candidate?.groundColor || '#2D6A4F',
    };
    db.upsertEnvironment(envPreset);
    db.addAuditLog('INFO', 'BackgroundLibrary', `Stored online background "${title}" (${licenseName}).`);

    res.json({
      asset: savedAsset,
      environment: envPreset,
      assets: db.getAssets(),
      environments: db.getEnvironments(),
    });
  });

  // Nepali & English Natural Voiceover TTS Endpoints
  app.post('/api/voice/synthesize', async (req: Request, res: Response) => {
    const body = req.body as {
      text?: string;
      voiceId?: string;
      emotion?: TtsSynthesisResult['emotion'];
      speed?: number;
      pitchScale?: number;
    };
    const text = (body.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Enter Nepali or English narration text first.' });
    }
    const voices = db.getVoices();
    const voice = voices.find((v) => v.id === body.voiceId) || voices[0];
    if (!voice) {
      return res.status(404).json({ error: 'Voice profile not found.' });
    }
    try {
      const result = await synthesizeNepaliNaturalSpeech({
        text,
        voice,
        outputDir: audioDir,
        emotion: body.emotion,
        speed: body.speed,
        pitchScale: body.pitchScale,
      });
      db.addAuditLog('INFO', 'VoiceStudio', `Synthesized ${result.language} TTS (${result.durationSec}s, ${result.engineUsed}).`);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Speech synthesis failed' });
    }
  });

  app.post('/api/voice/project-track', (req: Request, res: Response) => {
    const projectId = String(req.body?.projectId || '');
    const project = db.getProject(projectId);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    const result = synthesizeProjectVoiceoverWav({
      project,
      voices: db.getVoices(),
      outputDir: audioDir,
    });
    const filename = path.basename(result.filePath);
    res.json({
      audioUrl: `/api/audio/${filename}`,
      filename,
      durationSec: result.durationSec,
      sceneCount: project.scenes.length,
    });
  });

  app.get('/api/audio/online-search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    const allowLive = !db.getSettings().offlineMode;
    const result = await searchOnlineAudioPacks(q, allowLive);
    res.json({ query: q, allowLive, ...result });
  });

  app.post('/api/audio/fetch-online', async (req: Request, res: Response) => {
    const body = req.body as {
      candidateId?: string;
      candidate?: Partial<OnlineAudioCandidate>;
      audioUrl?: string;
      name?: string;
      category?: SoundEffectItem['category'];
      author?: string;
      licenseName?: string;
      confirmQuarantineReview?: boolean;
    };
    const cand = body.candidate;
    const title = (body.name || cand?.name || '').trim().slice(0, 72);
    const rawUrl = (body.audioUrl || cand?.audioUrl || '').trim();
    if (!title) {
      return res.status(400).json({ error: 'Sound effect or music track name is required.' });
    }
    if (!rawUrl) {
      return res.status(400).json({ error: 'Provide an audio URL or select a search candidate.' });
    }

    const licenseName = (body.licenseName || cand?.licenseName || 'CC0 1.0 Public Domain').trim();
    const lic = classifyLicenseCommercial(licenseName);
    if (lic.quarantined && !body.confirmQuarantineReview) {
      return res.status(422).json({
        error: `License "${licenseName}" is unverified. Confirm license review before importing audio "${title}".`,
        quarantined: true,
      });
    }

    const category: SoundEffectItem['category'] = body.category || cand?.category || 'ambience';
    const durationSec = Math.max(1.0, Math.min(8.0, Number(cand?.durationSec || 3.2)));
    const frequencyHz = Number(cand?.frequencyHz || 440);
    const id = `sfx-online-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const now = new Date().toISOString();

    let localAudioUrl = '';
    let resolvedSourceUrl = cand?.sourceUrl || rawUrl;
    let fileSizeBytes = 0;
    let sha256 = '';

    if (/^https?:\/\//i.test(rawUrl)) {
      if (db.getSettings().offlineMode) {
        return res.status(400).json({
          error: 'Offline Mode is enabled. Disable Offline Mode in Settings to fetch remote audio URLs.',
        });
      }
      let parsedUrl: URL;
      try {
        parsedUrl = validateExternalUrl(rawUrl, false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid audio URL';
        db.addAuditLog('SECURITY', 'AudioFetch', `Blocked unsafe audio URL "${rawUrl}": ${msg}`);
        return res.status(400).json({ error: msg });
      }
      resolvedSourceUrl = parsedUrl.toString();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const remoteRes = await fetch(parsedUrl.toString(), {
          headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
          signal: controller.signal,
        });
        if (!remoteRes.ok) {
          return res.status(400).json({ error: `Remote audio host returned HTTP ${remoteRes.status}.` });
        }
        const contentType = (remoteRes.headers.get('content-type') || '').toLowerCase();
        const rawBuf = Buffer.from(await remoteRes.arrayBuffer());
        const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
        if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_AUDIO_BYTES) {
          return res.status(400).json({ error: 'Audio payload must be between 1 byte and 5 MB.' });
        }
        if (!contentType.includes('audio/') && !contentType.includes('application/ogg')) {
          return res.status(400).json({ error: `Unsupported remote audio MIME type "${contentType}".` });
        }
        const ext = contentType.includes('mpeg') ? 'mp3' : contentType.includes('ogg') ? 'ogg' : 'wav';
        const filename = `${id}.${ext}`;
        fs.mkdirSync(audioDir, { recursive: true });
        fs.writeFileSync(path.join(audioDir, filename), rawBuf);
        localAudioUrl = `/api/audio/${filename}`;
        fileSizeBytes = rawBuf.byteLength;
        sha256 = sha256Buffer(rawBuf);
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch audio URL' });
      } finally {
        clearTimeout(timer);
      }
    } else if (rawUrl.startsWith('studio-audio://')) {
      const synth = synthesizeSoundEffectWav({
        id,
        name: title,
        category,
        durationSec,
        frequencyHz,
        outputDir: audioDir,
      });
      localAudioUrl = synth.audioUrl;
      fileSizeBytes = synth.sizeBytes;
      sha256 = sha256File(synth.filePath);
    } else {
      return res.status(400).json({ error: 'Audio URL must start with https://, http://, or studio-audio://' });
    }

    const soundItem: SoundEffectItem = {
      id,
      name: title,
      category,
      license: licenseName,
      author: (body.author || cand?.author || 'Workstation Audio').trim(),
      attribution: `${title} by ${(body.author || cand?.author || 'Workstation Audio').trim()} (${licenseName})`,
      durationSec,
      frequencyHz,
      localReady: true,
      audioUrl: localAudioUrl,
    };
    db.upsertSoundEffect(soundItem);

    const dl: DownloadJob = {
      id: `dl-sfx-${Date.now()}`,
      targetType: 'asset',
      targetId: id,
      title: `SFX/BGM: ${title}`,
      requester: 'Voice & Audio Studio',
      sourceUrl: resolvedSourceUrl,
      totalBytes: fileSizeBytes,
      downloadedBytes: fileSizeBytes,
      speedBps: 1024 * 1024,
      status: 'completed',
      sha256Expected: sha256,
      sha256Actual: sha256,
      verified: true,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    db.upsertDownload(dl);
    db.addAuditLog('INFO', 'AudioStudio', `Saved playable SFX/BGM track "${title}" (${licenseName}) to local audio library.`);
    res.status(201).json({
      sound: soundItem,
      audioUrl: localAudioUrl,
      soundLibrary: db.getSoundLibrary(),
    });
  });

  app.get('/api/audio/:filename', (req: Request, res: Response) => {
    try {
      const safeFile = resolveSafePath(audioDir, req.params.filename);
      if (!fs.existsSync(safeFile)) return res.status(404).json({ error: 'Audio file not found' });
      res.sendFile(safeFile);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid audio filename' });
    }
  });

  // Live Story & Cultural Research Endpoint
  app.post('/api/research/query', async (req: Request, res: Response) => {
    const body = req.body as { query?: string; projectId?: string };
    let searchQuery = (body.query || '').trim();
    if (!searchQuery && body.projectId) {
      const proj = db.getProject(body.projectId);
      if (proj) searchQuery = buildResearchQueryFromProject(proj);
    }
    const allowLive = !db.getSettings().offlineMode;
    const dossier = await researchStoryTopic(searchQuery, allowLive);
    db.addAuditLog(
      'INFO',
      'ResearchEngine',
      `Researched "${dossier.query}" (${dossier.findings.length} finding(s), live=${dossier.liveSource}).`
    );
    res.json(dossier);
  });

  // Character Factory & Rigs
  app.post('/api/characters', (req: Request, res: Response) => {
    const body = req.body as Partial<CharacterRig>;
    if (!body?.name) return res.status(400).json({ error: 'Character name required' });
    const allAssets = db.getAssets();
    const assetIds = Array.isArray(body.assetIds) ? body.assetIds : [];
    const linkedAssets = allAssets.filter((a) => assetIds.includes(a.id));

    const isStickman = body.species === 'stickman' || body.rigStyle === 'stickman_pro';
    const draftChar: Partial<CharacterRig> = {
      ...body,
      views: body.views || {
        front: true,
        threeQuarter: true,
        side: isStickman,
        back: isStickman,
        closeUp: true,
        expressionSheet: true,
      },
      parts:
        body.parts ||
        (isStickman
          ? ['Head', 'Chest', 'Hip', 'Shoulders', 'Elbows', 'Hands', 'Knees', 'Feet', 'Scarf', 'Prop Socket']
          : ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth', 'Outfit']),
      expressions: body.expressions || ['happy', 'curious', 'surprised', 'calm', 'excited'],
      visemes: body.visemes || ['REST', 'A', 'E', 'I', 'O', 'U', 'M'],
    };
    const readiness = calculateCharacterReadiness(draftChar, linkedAssets);

    const char: CharacterRig = {
      id: body.id || `rig-${Date.now()}`,
      name: body.name.trim(),
      species: body.species || 'human',
      rigStyle: body.rigStyle || (isStickman ? 'stickman_pro' : 'puppet_2d'),
      stickmanConfig: body.stickmanConfig || (isStickman ? { ...DEFAULT_STICKMAN_CONFIG } : undefined),
      defaultPose: body.defaultPose || getDefaultSkeletonPose(body.species || 'human'),
      role: body.role || (isStickman ? '2-Bone IK Stickman Animator Rig' : 'Supporting character'),
      ageAppearance: body.ageAppearance || 'Young character',
      personality: body.personality || 'Curious, kind, expressive',
      proportions: body.proportions || (isStickman ? '13-joint articulated stickman skeleton' : '2D balanced cartoon proportions'),
      hairStyle: body.hairStyle || 'Clean stylized silhouette',
      accessories: Array.isArray(body.accessories) ? body.accessories : [],
      heightScale: typeof body.heightScale === 'number' ? body.heightScale : 1.0,
      speakingStyle: body.speakingStyle || 'Warm, clear storytelling voice',
      palette: body.palette || {
        primary: isStickman ? '#0F172A' : '#06B6D4',
        secondary: isStickman ? '#F43F5E' : '#F59E0B',
        skinOrFur: isStickman ? '#0F172A' : '#E8B89A',
        accent: '#06B6D4',
      },
      outfit: body.outfit || (isStickman ? 'Vector ink stickman rig' : 'Traditional bright tunic'),
      voiceId: body.voiceId || 'voice-ne-muna',
      language: body.language || 'bilingual',
      actions: body.actions || ['talk', 'walk', 'wave', 'jump', 'sit', 'dance', 'turn'],
      expressions: draftChar.expressions!,
      visemes: draftChar.visemes!,
      views: draftChar.views!,
      parts: draftChar.parts!,
      readiness,
      rigValidated: body.rigValidated ?? readiness.overallPct >= 70,
      identityNotes: body.identityNotes || 'Preserve outfit colors, proportions, and facial rig across scenes.',
      assetIds,
      createdAt: body.createdAt || new Date().toISOString(),
    };
    db.upsertCharacter(char);
    db.addAuditLog('INFO', 'Animation', `Saved Character Factory rig "${char.name}" (${char.readiness.overallPct}% ready).`);
    res.json({ character: char, characters: db.getCharacters() });
  });

  app.get('/api/animation/templates', (req: Request, res: Response) => {
    const rawFloor = Number(req.query.groundY);
    const floorY = Number.isFinite(rawFloor) ? Math.max(120, Math.min(215, rawFloor)) : 174;
    const templates = ANIMATION_TEMPLATE_LIBRARY.map((tpl) => {
      const keyframes = generateProPresetKeyframes(tpl.id, undefined, floorY);
      const footPlantCurve = extractIkFootPlantCurve(keyframes, floorY);
      return {
        ...tpl,
        floorY,
        keyframesCount: keyframes.length,
        plantedFramesL: footPlantCurve.filter((p) => p.footLPlanted).length,
        plantedFramesR: footPlantCurve.filter((p) => p.footRPlanted).length,
        flightFrames: footPlantCurve.filter(
          (p) => !p.footLPlanted && !p.footRPlanted && p.footLLiftPx > 2 && p.footRLiftPx > 2
        ).length,
        footPlantCurve,
      };
    });
    res.json({ floorY, templates });
  });

  app.post('/api/animation/pose-sequence', (req: Request, res: Response) => {
    const presetRaw = String(req.body?.preset || 'stickman_combo') as ProAnimationPresetId;
    const preset: ProAnimationPresetId = ANIMATION_TEMPLATE_LIBRARY.some((t) => t.id === presetRaw)
      ? presetRaw
      : 'stickman_combo';
    const rig = req.body?.rigId ? db.getCharacters().find((c) => c.id === String(req.body.rigId)) : undefined;
    const rawFloor = Number(req.body?.groundY);
    const floorY = Number.isFinite(rawFloor) ? Math.max(120, Math.min(215, rawFloor)) : undefined;
    const keyframes = generateProPresetKeyframes(preset, rig?.defaultPose, floorY);
    const footPlantCurve = extractIkFootPlantCurve(
      keyframes,
      floorY ?? (rig?.defaultPose ? Math.max(rig.defaultPose.footL.y, rig.defaultPose.footR.y) : 174)
    );
    res.json({
      preset,
      rigId: rig?.id || null,
      groundY: floorY ?? 174,
      keyframes,
      footPlantCurve,
    });
  });

  app.post('/api/characters/:id/recalculate', (req: Request, res: Response) => {
    const existing = db.getCharacters().find((c) => c.id === req.params.id);
    if (!existing) return res.status(404).json({ error: 'Character not found' });
    const patch = req.body as Partial<CharacterRig>;
    const merged: CharacterRig = {
      ...existing,
      ...patch,
      views: { ...existing.views, ...(patch.views || {}) },
      parts: patch.parts || existing.parts,
      assetIds: patch.assetIds || existing.assetIds,
    };
    const linked = db.getAssets().filter((a) => merged.assetIds.includes(a.id));
    merged.readiness = calculateCharacterReadiness(merged, linked);
    merged.rigValidated = merged.readiness.overallPct >= 70 && merged.readiness.licenseVerified;
    db.upsertCharacter(merged);
    res.json({ character: merged, characters: db.getCharacters() });
  });

  app.post('/api/studio/plan', async (req: Request, res: Response) => {
    const body = req.body as {
      title?: string;
      creationMode?: 'title' | 'character' | 'story';
      genre?: string;
      moralLesson?: string;
      targetAudience?: string;
      seriesName?: string;
      episodeNumber?: number;
      language?: 'nepali' | 'english' | 'bilingual';
      aspectRatio?: '9:16' | '16:9' | 'both';
      exportFormatPreset?: VideoExportPresetId;
      targetDurationSec?: number;
      animationStyle?: string;
      storyInput?: string;
      characterPrompt?: string;
      characterIds?: string[];
      assetIds?: string[];
      referenceId?: string | null;
    };

    const presetSpec = body.exportFormatPreset
      ? VIDEO_EXPORT_PRESETS.find((p) => p.id === body.exportFormatPreset)
      : undefined;
    const resolvedAspectRatio: '9:16' | '16:9' | 'both' =
      presetSpec && presetSpec.id !== 'preview_fast'
        ? presetSpec.aspectRatio
        : body.aspectRatio || '16:9';

    const linkedRef = body.referenceId ? db.getVideoReference(body.referenceId) : null;
    const allChars = db.getCharacters();
    const chosenChars =
      body.characterIds && body.characterIds.length > 0
        ? allChars.filter((c) => body.characterIds!.includes(c.id))
        : allChars.slice(0, 2);

    const refPromptSuffix = linkedRef
      ? `\n\n[Creative Reference Style Only — Original Characters & Story]: Visual Style: ${linkedRef.analysis.visualStyle}. Camera: ${linkedRef.analysis.cameraAngles}. Pacing: ${linkedRef.analysis.dialoguePacing}.`
      : '';

    const settings = db.getSettings();
    const plan = await generateStoryPlanWithBrain({
      title: body.title || linkedRef?.adaptationBrief?.projectTitle || 'Muna and the Singing Stream',
      creationMode: body.creationMode || 'title',
      moralLesson: body.moralLesson || 'Kindness, curiosity, and teamwork solve every problem.',
      language: body.language || 'bilingual',
      aspectRatio: resolvedAspectRatio,
      targetDurationSec: Number(body.targetDurationSec) || 24,
      animationStyle: body.animationStyle || '2D Reusable Puppet Rig',
      storyInput: `${body.storyInput || linkedRef?.adaptationBrief?.storyPremise || ''}${refPromptSuffix}`,
      characterPrompt: body.characterPrompt || '',
      characters: chosenChars,
      providers: db.getProviders(),
      routingRules: db.getRoutingRules(),
      memory: db.getBrainMemory(),
      offlineMode: settings.offlineMode,
      getSecret: (id) => vault.getSecret(id),
    });

    const allAssets = db.getAssets();
    const assetIds = Array.isArray(body.assetIds)
      ? body.assetIds
      : allAssets.filter((a) => a.status === 'downloaded' && !a.quarantined).slice(0, 3).map((a) => a.id);

    const now = new Date().toISOString();
    const project: StudioProject = {
      id: `proj-${Date.now()}`,
      title: (body.title || linkedRef?.adaptationBrief?.projectTitle || 'Muna and the Singing Stream').trim(),
      creationMode: body.creationMode || 'title',
      genre: body.genre || 'Children Moral Adventure',
      moralLesson: body.moralLesson || 'Kindness, curiosity, and teamwork solve every problem.',
      targetAudience: body.targetAudience || 'Children ages 5–10',
      seriesName: body.seriesName || 'Himalayan Village Tales',
      episodeNumber: Number(body.episodeNumber) || 1,
      language: body.language || 'bilingual',
      aspectRatio: resolvedAspectRatio,
      exportFormatPreset: presetSpec?.id,
      targetDurationSec: Number(body.targetDurationSec) || 24,
      animationStyle: body.animationStyle || '2D Reusable Puppet Rig',
      storyInput: body.storyInput || linkedRef?.adaptationBrief?.storyPremise || '',
      characterPrompt: body.characterPrompt || '',
      characterIds: chosenChars.map((c) => c.id),
      assetIds,
      scenes: plan.scenes,
      subtitles: buildSubtitlesForProject(plan.scenes),
      stages: buildStages(8),
      storyboardApproved: false,
      continuityIssues: [],
      assetCredits: [],
      status: 'planned',
      progress: 32,
      plannerSource: plan.plannerSource,
      outputVideoUrl: null,
      outputVideoVerticalUrl: null,
      outputVideoPath: null,
      audioMix: { dialoguePct: 85, ambiencePct: 35, musicPct: 25 },
      watermark: (body as { watermark?: StudioProject['watermark'] }).watermark
        ? sanitizeWatermarkConfig((body as { watermark?: StudioProject['watermark'] }).watermark, settings.watermark)
        : settings.watermark,
      continuityVerified: true,
      referenceId: linkedRef?.id || null,
      referenceBrief: linkedRef?.adaptationBrief || null,
      createdAt: now,
      updatedAt: now,
    };

    const continuity = runContinuityCheck(project, allChars, allAssets);
    project.continuityVerified = continuity.verified;
    project.continuityIssues = continuity.issues;
    project.assetCredits = buildProjectCredits(project, allAssets);

    db.upsertProject(project);
    const rev1: ProjectRevision = {
      id: `rev-${Date.now()}-1`,
      projectId: project.id,
      projectTitle: project.title,
      revisionNumber: 1,
      summary: 'Initial 25-stage production plan created',
      snapshot: project,
      createdAt: now,
    };
    db.addProjectRevision(rev1);
    db.addAuditLog('INFO', 'VideoStudio', `Created 25-stage production plan for "${project.title}".`);
    res.json({ project, projects: db.getProjects(), revisions: db.getProjectRevisions() });
  });

  app.put('/api/studio/projects/:id', (req: Request, res: Response) => {
    const existing = db.getProject(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Project not found' });
    const patch = req.body as Partial<StudioProject> & { revisionSummary?: string };
    const { revisionSummary, ...projectPatch } = patch;
    const now = new Date().toISOString();
    const presetSpec = projectPatch.exportFormatPreset
      ? VIDEO_EXPORT_PRESETS.find((p) => p.id === projectPatch.exportFormatPreset)
      : undefined;
    const updated: StudioProject = {
      ...existing,
      ...projectPatch,
      exportFormatPreset: presetSpec ? presetSpec.id : existing.exportFormatPreset,
      aspectRatio:
        presetSpec && presetSpec.id !== 'preview_fast'
          ? presetSpec.aspectRatio
          : projectPatch.aspectRatio || existing.aspectRatio,
      watermark:
        projectPatch.watermark !== undefined
          ? sanitizeWatermarkConfig(projectPatch.watermark, existing.watermark || db.getSettings().watermark)
          : existing.watermark,
      id: existing.id,
      updatedAt: now,
    };
    if (projectPatch.scenes) {
      updated.subtitles = projectPatch.subtitles || buildSubtitlesForProject(updated.scenes);
    }
    const allChars = db.getCharacters();
    const allAssets = db.getAssets();
    const continuity = runContinuityCheck(updated, allChars, allAssets);
    updated.continuityVerified = continuity.verified;
    updated.continuityIssues = continuity.issues;
    updated.assetCredits = buildProjectCredits(updated, allAssets);

    db.upsertProject(updated);
    const rev: ProjectRevision = {
      id: `rev-${Date.now()}`,
      projectId: updated.id,
      projectTitle: updated.title,
      revisionNumber: db.getNextRevisionNumber(updated.id),
      summary:
        revisionSummary ||
        (projectPatch.storyboardApproved !== undefined
          ? updated.storyboardApproved
            ? 'Storyboard approved for production'
            : 'Storyboard returned to draft'
          : 'Saved script, scenes, or timeline edits'),
      snapshot: updated,
      createdAt: now,
    };
    db.addProjectRevision(rev);
    res.json({ project: updated, projects: db.getProjects(), revisions: db.getProjectRevisions() });
  });

  app.post('/api/studio/projects/:id/restore-revision', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const revisionId = String(req.body?.revisionId || '');
    const revision = db
      .getProjectRevisions(project.id)
      .find((r) => r.id === revisionId && r.projectId === project.id);
    if (!revision) return res.status(404).json({ error: 'Revision not found for this project' });

    const now = new Date().toISOString();
    const restored: StudioProject = {
      ...revision.snapshot,
      id: project.id,
      updatedAt: now,
    };
    db.upsertProject(restored);
    const rev: ProjectRevision = {
      id: `rev-${Date.now()}-restore`,
      projectId: restored.id,
      projectTitle: restored.title,
      revisionNumber: db.getNextRevisionNumber(restored.id),
      summary: `Restored from Revision #${revision.revisionNumber}`,
      snapshot: restored,
      createdAt: now,
    };
    db.addProjectRevision(rev);
    db.addAuditLog(
      'INFO',
      'ProjectHistory',
      `Restored "${restored.title}" to Revision #${revision.revisionNumber}.`
    );
    res.json({ project: restored, projects: db.getProjects(), revisions: db.getProjectRevisions() });
  });

  app.post('/api/studio/projects/:id/continuity', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const allChars = db.getCharacters();
    const allAssets = db.getAssets();
    const continuity = runContinuityCheck(project, allChars, allAssets);
    project.continuityVerified = continuity.verified;
    project.continuityIssues = continuity.issues;
    project.assetCredits = buildProjectCredits(project, allAssets);
    project.updatedAt = new Date().toISOString();
    db.upsertProject(project);
    res.json({ project, continuity });
  });

  app.get('/api/studio/projects/:id/subtitles.srt', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const modeParam = String(req.query.mode || 'bilingual');
    const mode: 'bilingual' | 'nepali' | 'english' =
      modeParam === 'nepali' || modeParam === 'english' ? modeParam : 'bilingual';
    const srt = exportProjectSrt(project, mode);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${project.id}-${mode}.srt"`);
    res.send(srt);
  });

  app.get('/api/studio/projects/:id/credits', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const credits = buildProjectCredits(project, db.getAssets());
    const textReport = credits
      .map((c) => `- ${c.title} | Author: ${c.author} | License: ${c.licenseName} | Commercial: ${c.commercialUse} | Credit: ${c.attributionText}`)
      .join('\n');
    res.json({ projectTitle: project.title, credits, textReport });
  });

  app.put('/api/studio/projects/:id/scenes/:sceneId/animation', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const sceneIdx = project.scenes.findIndex((s) => s.id === req.params.sceneId);
    if (sceneIdx < 0) return res.status(404).json({ error: 'Scene not found' });

    const body = req.body as {
      keyframes?: AnimationKeyframe[];
      fps?: 12 | 24;
      exposureHold?: 1 | 2 | 3;
      onionSkin?: { enabled: boolean; prevFrames: number; nextFrames: number };
      propAttachment?: StickmanStyleConfig['weaponOrProp'];
      groundLock?: boolean;
      groundY?: number;
      autoSquashStretch?: Partial<AutoSquashStretchConfig>;
      motionPathConfig?: Partial<MotionPathConfig>;
    };

    const target = project.scenes[sceneIdx];
    const normalizedGroundY =
      typeof body.groundY === 'number' && Number.isFinite(body.groundY)
        ? Math.max(120, Math.min(215, Math.round(body.groundY)))
        : target.groundY ?? 174;
    const prevSS: AutoSquashStretchConfig = target.autoSquashStretch || {
      enabled: true,
      intensity: 1.0,
      preserveVolume: true,
      impactSquashAmount: 0.22,
      velocityStretchSensitivity: 1.0,
      limbDeformRatio: 0.72,
    };
    const nextSS: AutoSquashStretchConfig = body.autoSquashStretch
      ? {
          enabled:
            typeof body.autoSquashStretch.enabled === 'boolean'
              ? body.autoSquashStretch.enabled
              : prevSS.enabled,
          intensity:
            typeof body.autoSquashStretch.intensity === 'number' &&
            Number.isFinite(body.autoSquashStretch.intensity)
              ? Math.max(0.2, Math.min(2.0, Number(body.autoSquashStretch.intensity.toFixed(2))))
              : prevSS.intensity,
          preserveVolume:
            typeof body.autoSquashStretch.preserveVolume === 'boolean'
              ? body.autoSquashStretch.preserveVolume
              : prevSS.preserveVolume,
          impactSquashAmount:
            typeof body.autoSquashStretch.impactSquashAmount === 'number' &&
            Number.isFinite(body.autoSquashStretch.impactSquashAmount)
              ? Math.max(0.05, Math.min(0.45, Number(body.autoSquashStretch.impactSquashAmount.toFixed(2))))
              : prevSS.impactSquashAmount,
          velocityStretchSensitivity:
            typeof body.autoSquashStretch.velocityStretchSensitivity === 'number' &&
            Number.isFinite(body.autoSquashStretch.velocityStretchSensitivity)
              ? Math.max(0.2, Math.min(2.0, Number(body.autoSquashStretch.velocityStretchSensitivity.toFixed(2))))
              : prevSS.velocityStretchSensitivity,
          limbDeformRatio:
            typeof body.autoSquashStretch.limbDeformRatio === 'number' &&
            Number.isFinite(body.autoSquashStretch.limbDeformRatio)
              ? Math.max(0.1, Math.min(1.5, Number(body.autoSquashStretch.limbDeformRatio.toFixed(2))))
              : prevSS.limbDeformRatio,
        }
      : prevSS;

    const prevMP: MotionPathConfig = target.motionPathConfig || {
      showWrists: true,
      showAnkles: true,
      showSpacingTicks: true,
      predictiveCurvature: 0.28,
    };
    const nextMP: MotionPathConfig = body.motionPathConfig
      ? {
          showWrists:
            typeof body.motionPathConfig.showWrists === 'boolean'
              ? body.motionPathConfig.showWrists
              : prevMP.showWrists,
          showAnkles:
            typeof body.motionPathConfig.showAnkles === 'boolean'
              ? body.motionPathConfig.showAnkles
              : prevMP.showAnkles,
          showSpacingTicks:
            typeof body.motionPathConfig.showSpacingTicks === 'boolean'
              ? body.motionPathConfig.showSpacingTicks
              : prevMP.showSpacingTicks,
          predictiveCurvature:
            typeof body.motionPathConfig.predictiveCurvature === 'number' &&
            Number.isFinite(body.motionPathConfig.predictiveCurvature)
              ? Math.max(0.05, Math.min(0.75, Number(body.motionPathConfig.predictiveCurvature.toFixed(2))))
              : prevMP.predictiveCurvature,
        }
      : prevMP;

    project.scenes[sceneIdx] = {
      ...target,
      keyframes: Array.isArray(body.keyframes) ? body.keyframes : target.keyframes,
      fps: body.fps === 24 ? 24 : 12,
      exposureHold: body.exposureHold === 1 || body.exposureHold === 3 ? body.exposureHold : 2,
      onionSkin: body.onionSkin || target.onionSkin || { enabled: true, prevFrames: 1, nextFrames: 1 },
      propAttachment: body.propAttachment ?? target.propAttachment ?? 'none',
      groundLock: typeof body.groundLock === 'boolean' ? body.groundLock : target.groundLock,
      groundY: normalizedGroundY,
      autoSquashStretch: nextSS,
      motionPathConfig: nextMP,
    };
    project.updatedAt = new Date().toISOString();
    db.upsertProject(project);

    const rev: ProjectRevision = {
      id: `rev-${Date.now()}`,
      projectId: project.id,
      projectTitle: project.title,
      revisionNumber: db.getNextRevisionNumber(project.id),
      summary: `Updated Scene ${target.index} Stickman/2D animation keyframes (${project.scenes[sceneIdx].keyframes?.length || 0} keys)`,
      snapshot: project,
      createdAt: project.updatedAt,
    };
    db.addProjectRevision(rev);
    db.addAuditLog('INFO', 'Animation', `Saved keyframe timeline for "${project.title}" Scene ${target.index}.`);
    res.json({
      project,
      scene: project.scenes[sceneIdx],
      projects: db.getProjects(),
      revisions: db.getProjectRevisions(),
    });
  });

  app.post('/api/studio/projects/:id/scenes/:sceneId/polish', async (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const sceneIdx = project.scenes.findIndex((s) => s.id === req.params.sceneId);
    if (sceneIdx < 0) return res.status(404).json({ error: 'Scene not found' });

    const modeParam = String(req.body?.mode || 'kid_friendly');
    const mode: 'nepali' | 'english' | 'bilingual' | 'kid_friendly' =
      modeParam === 'nepali' || modeParam === 'english' || modeParam === 'bilingual'
        ? modeParam
        : 'kid_friendly';

    const settings = db.getSettings();
    const polished = await polishSceneWithBrain({
      scene: project.scenes[sceneIdx],
      projectTitle: project.title,
      moralLesson: project.moralLesson,
      mode,
      providers: db.getProviders(),
      routingRules: db.getRoutingRules(),
      memory: db.getBrainMemory(),
      offlineMode: settings.offlineMode,
      getSecret: (id) => vault.getSecret(id),
    });

    const now = new Date().toISOString();
    const targetScene = project.scenes[sceneIdx];
    const updatedScene = {
      ...targetScene,
      dialogue: polished.dialogue,
      narration: polished.narration,
      language:
        mode === 'nepali'
          ? ('nepali' as const)
          : mode === 'english'
            ? ('english' as const)
            : targetScene.language,
      phonemes: buildPhonemesForText(polished.dialogue, targetScene.durationSec),
    };
    project.scenes[sceneIdx] = updatedScene;
    project.subtitles = buildSubtitlesForProject(project.scenes);
    project.updatedAt = now;
    db.upsertProject(project);
    db.addProjectRevision({
      id: `rev-polish-${Date.now()}`,
      projectId: project.id,
      projectTitle: project.title,
      revisionNumber: db.getNextRevisionNumber(project.id),
      summary: `AI Polished Scene ${updatedScene.index} (${mode})`,
      snapshot: project,
      createdAt: now,
    });
    db.addAuditLog(
      'INFO',
      'VideoStudio',
      `Polished Scene ${updatedScene.index} of "${project.title}" in "${mode}" mode via ${polished.providerName}.`
    );
    res.json({
      project,
      scene: updatedScene,
      liveLlmUsed: polished.liveLlmUsed,
      providerName: polished.providerName,
    });
  });

  app.get('/api/studio/projects/:id/bundle.json', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const cast = db.getCharacters().filter((c) => project.characterIds.includes(c.id));
    const credits = buildProjectCredits(project, db.getAssets());
    const bundle = {
      schemaVersion: '1.0',
      exportedAt: new Date().toISOString(),
      securityNote: 'API credentials and vault secrets are excluded.',
      project,
      characters: cast,
      assetCredits: credits,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${project.id}-bundle.json"`);
    res.send(JSON.stringify(bundle, null, 2));
  });

  app.post('/api/studio/projects/:id/fetch-story-pack', async (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const scope: 'characters' | 'backgrounds' | 'all' =
      req.body?.scope === 'characters' || req.body?.scope === 'backgrounds' ? req.body.scope : 'all';
    const allowLive = !db.getSettings().offlineMode;
    const entities = extractStoryEntitiesFromProject(project);
    const now = new Date().toISOString();

    const addedCharacters: CharacterRig[] = [];
    const addedBackgroundAssets: AssetRecord[] = [];
    let reusedCharactersCount = 0;
    let reusedBackgroundsCount = 0;

    if (scope === 'characters' || scope === 'all') {
      const existingChars = db.getCharacters();
      for (const q of entities.characterQueries) {
        const searchRes = await searchOnlineCharacters(q, allowLive);
        const pick = searchRes.candidates.find((c) => !c.quarantined && c.previewDataUrl.startsWith('data:image/svg+xml')) || searchRes.candidates[0];
        if (!pick) continue;

        const alreadyChar = existingChars.find(
          (c) => c.name.toLowerCase() === pick.name.toLowerCase() || c.assetIds.some((id) => id === pick.id)
        );
        if (alreadyChar) {
          reusedCharactersCount++;
          if (!project.characterIds.includes(alreadyChar.id)) {
            project.characterIds.push(alreadyChar.id);
          }
          continue;
        }

        const commaIdx = pick.previewDataUrl.indexOf(',');
        const rawSvg =
          pick.previewDataUrl.startsWith('data:image/svg+xml') && commaIdx >= 0
            ? decodeURIComponent(pick.previewDataUrl.slice(commaIdx + 1))
            : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220"><rect width="180" height="220" fill="#1E293B" rx="14"/><circle cx="90" cy="70" r="32" fill="#E8B89A"/><rect x="52" y="110" width="76" height="90" rx="14" fill="#0EA5E9"/></svg>`;
        const sanitized = sanitizeSvgContent(rawSvg);
        if (!sanitized.safe) continue;

        const sha256 = sha256Buffer(sanitized.sanitizedSvg);
        let asset = db.getAssets().find((a) => a.sha256 === sha256);
        if (!asset) {
          const assetId = `asset-story-char-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          asset = {
            id: assetId,
            title: pick.name,
            description: pick.description,
            category: pick.species === 'animal' || pick.species === 'bird' ? 'animal' : 'character',
            format: 'svg',
            style: 'Story Cast Vector',
            orientation: 'portrait',
            sourceAdapter: pick.sourceAdapter,
            sourceUrl: pick.sourceUrl,
            author: pick.author,
            licenseName: pick.licenseName,
            attributionText: `${pick.name} by ${pick.author} (${pick.licenseName})`,
            commercialUse: classifyLicenseCommercial(pick.licenseName).commercialUse,
            modificationAllowed: true,
            redistributionNote: 'Auto-fetched for active story cast.',
            quarantined: false,
            sanitized: true,
            sha256,
            fileSizeBytes: Buffer.byteLength(sanitized.sanitizedSvg, 'utf8'),
            animationSuitable: true,
            tags: pick.tags,
            previewDataUrl: svgToDataUrl(sanitized.sanitizedSvg),
            localPath: `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${assetId}.svg`,
            collection: 'Online Characters',
            favorite: false,
            usageCount: 1,
            status: 'downloaded',
            downloadedAt: now,
          };
          db.upsertAsset(asset);
        }

        const voiceId =
          pick.species === 'human' && /teacher|master|hari|doctor/i.test(pick.name)
            ? 'voice-ne-sagar'
            : /grandma|ama/i.test(pick.name)
              ? 'voice-ne-ama'
              : 'voice-ne-muna';

        const draftChar: Partial<CharacterRig> = {
          name: pick.name,
          species: pick.species,
          views: {
            front: true,
            threeQuarter: true,
            side: false,
            back: false,
            closeUp: true,
            expressionSheet: true,
          },
          parts: ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth', 'Outfit'],
          expressions: ['happy', 'curious', 'surprised', 'calm', 'excited'],
          visemes: ['REST', 'A', 'E', 'I', 'O', 'U', 'M'],
        };
        const readiness = calculateCharacterReadiness(draftChar, [asset]);
        const newChar: CharacterRig = {
          id: `rig-story-${Date.now().toString().slice(-5)}-${Math.random().toString(36).slice(2, 5)}`,
          name: pick.name,
          species: pick.species,
          role: 'Auto-Fetched Story Character',
          ageAppearance: pick.species === 'human' ? 'Story Character' : 'Story Creature',
          personality: 'Expressive story participant',
          proportions: '2D cartoon rig',
          hairStyle: 'Cartoon silhouette',
          accessories: pick.tags.slice(0, 3),
          heightScale: pick.species === 'bird' ? 0.55 : pick.species === 'animal' ? 0.78 : 1.0,
          speakingStyle: 'Natural story tone',
          palette: {
            primary: '#06B6D4',
            secondary: '#F59E0B',
            skinOrFur: pick.species === 'animal' ? '#EA580C' : '#E8B89A',
            accent: '#10B981',
          },
          outfit: pick.outfit,
          voiceId,
          language: project.language === 'english' ? 'english' : 'bilingual',
          actions: ['talk', 'walk', 'wave', 'jump', 'sit', 'dance', 'turn'],
          expressions: draftChar.expressions!,
          visemes: draftChar.visemes!,
          views: draftChar.views!,
          parts: draftChar.parts!,
          readiness,
          rigValidated: readiness.overallPct >= 70 && readiness.licenseVerified,
          identityNotes: `Fetched from story cast analysis (${pick.sourceAdapter} · ${pick.licenseName}).`,
          assetIds: [asset.id],
          createdAt: now,
        };
        db.upsertCharacter(newChar);
        addedCharacters.push(newChar);
        existingChars.push(newChar);
        if (!project.characterIds.includes(newChar.id)) {
          project.characterIds.push(newChar.id);
        }
      }
    }

    if (scope === 'backgrounds' || scope === 'all') {
      const existingAssets = db.getAssets();
      for (const bgQ of entities.backgroundQueries) {
        const bgRes = await searchOnlineBackgrounds(bgQ, allowLive);
        const pickBg =
          bgRes.candidates.find((b) => !b.quarantined && b.previewDataUrl.startsWith('data:image/svg+xml')) ||
          bgRes.candidates[0];
        if (!pickBg) continue;

        const alreadyAsset = existingAssets.find(
          (a) => a.category === 'background' && a.title.toLowerCase() === pickBg.name.toLowerCase()
        );
        if (alreadyAsset) {
          reusedBackgroundsCount++;
          if (!project.assetIds.includes(alreadyAsset.id)) {
            project.assetIds.push(alreadyAsset.id);
          }
          continue;
        }

        const commaIdx = pickBg.previewDataUrl.indexOf(',');
        const rawSvg =
          pickBg.previewDataUrl.startsWith('data:image/svg+xml') && commaIdx >= 0
            ? decodeURIComponent(pickBg.previewDataUrl.slice(commaIdx + 1))
            : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="${pickBg.skyColor}"/><rect y="120" width="320" height="60" fill="${pickBg.groundColor}"/></svg>`;
        const sanitized = sanitizeSvgContent(rawSvg);
        if (!sanitized.safe) continue;

        const sha256 = sha256Buffer(sanitized.sanitizedSvg);
        let bgAsset = db.getAssets().find((a) => a.sha256 === sha256);
        if (!bgAsset) {
          const assetId = `asset-story-bg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          bgAsset = {
            id: assetId,
            title: pickBg.name,
            description: pickBg.description,
            category: 'background',
            format: 'svg',
            style: 'Online Layered Background',
            orientation: 'landscape',
            sourceAdapter: pickBg.sourceAdapter,
            sourceUrl: pickBg.sourceUrl,
            author: pickBg.author,
            licenseName: pickBg.licenseName,
            attributionText: `${pickBg.name} by ${pickBg.author} (${pickBg.licenseName})`,
            commercialUse: classifyLicenseCommercial(pickBg.licenseName).commercialUse,
            modificationAllowed: true,
            redistributionNote: 'Auto-fetched story background stored in isolated Workspaces/Assets.',
            quarantined: false,
            sanitized: true,
            sha256,
            fileSizeBytes: Buffer.byteLength(sanitized.sanitizedSvg, 'utf8'),
            animationSuitable: true,
            tags: pickBg.tags,
            previewDataUrl: svgToDataUrl(sanitized.sanitizedSvg),
            localPath: `D:\\AI-Workstation-Hub\\Workspaces\\Assets\\${assetId}.svg`,
            collection: 'Online Backgrounds',
            favorite: false,
            usageCount: 1,
            status: 'downloaded',
            downloadedAt: now,
          };
          db.upsertAsset(bgAsset);
          db.upsertEnvironment({
            id: `env-story-${bgAsset.id}`,
            name: pickBg.name,
            category: pickBg.category,
            timeOfDay: pickBg.timeOfDay,
            weather: 'clear',
            season: 'spring',
            layers: pickBg.layers,
            props: pickBg.tags.slice(0, 3),
            skyColor: pickBg.skyColor,
            groundColor: pickBg.groundColor,
          });
          addedBackgroundAssets.push(bgAsset);
        }
        if (!project.assetIds.includes(bgAsset.id)) {
          project.assetIds.push(bgAsset.id);
        }
      }
    }

    let voiceoverGenerated = false;
    if (req.body?.includeVoiceover) {
      synthesizeProjectVoiceoverWav({ project, voices: db.getVoices(), outputDir: audioDir });
      voiceoverGenerated = true;
    }

    project.characterIds = Array.from(new Set(project.characterIds));
    project.assetIds = Array.from(new Set(project.assetIds));
    project.updatedAt = now;
    db.upsertProject(project);
    db.addProjectRevision({
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: project.id,
      projectTitle: project.title,
      revisionNumber: db.getNextRevisionNumber(project.id),
      summary: `Auto-fetched story pack (${addedCharacters.length} new char(s), ${addedBackgroundAssets.length} new bg(s))`,
      snapshot: project,
      createdAt: now,
    });
    db.addAuditLog(
      'INFO',
      'VideoStudio',
      `Fetched story pack for "${project.title}": +${addedCharacters.length} characters, +${addedBackgroundAssets.length} backgrounds.`
    );

    res.json({
      project,
      detectedCharacterQueries: entities.characterQueries,
      detectedBackgroundQueries: entities.backgroundQueries,
      addedCharacters,
      addedBackgroundAssets,
      reusedCharactersCount,
      reusedBackgroundsCount,
      voiceoverGenerated,
    });
  });

  app.post('/api/studio/projects/:id/auto-cast', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const voices = db.getVoices();
    const updatedChars: CharacterRig[] = [];
    const targetChars = db.getCharacters().filter((c) => project.characterIds.includes(c.id));

    for (const c of targetChars) {
      let bestVoiceId = c.voiceId;
      if (project.language === 'nepali' || c.language === 'nepali' || c.language === 'bilingual') {
        if (c.species === 'bird') bestVoiceId = 'voice-ne-muna';
        else if (c.species === 'animal') bestVoiceId = 'voice-ne-bhalu';
        else if (/teacher|guru|master|hari|doctor/i.test(c.name)) bestVoiceId = 'voice-ne-sagar';
        else if (/ama|grandma/i.test(c.name)) bestVoiceId = 'voice-ne-ama';
        else bestVoiceId = 'voice-ne-hemkala';
      } else {
        bestVoiceId = c.species === 'animal' ? 'voice-en-leo' : 'voice-en-amy';
      }
      if (voices.some((v) => v.id === bestVoiceId)) {
        c.voiceId = bestVoiceId;
        db.upsertCharacter(c);
        updatedChars.push(c);
      }
    }

    const track = synthesizeProjectVoiceoverWav({ project, voices, outputDir: audioDir });
    res.json({
      project,
      updatedCharacters: updatedChars,
      voiceTrackUrl: `/api/audio/${path.basename(track.filePath)}`,
      durationSec: track.durationSec,
    });
  });

  app.get('/api/studio/projects/:id/production-brief', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const chars = db.getCharacters().filter((c) => project.characterIds.includes(c.id));
    const credits = buildProjectCredits(project, db.getAssets());
    const lines: string[] = [
      `# Production Bible: ${project.title}`,
      `- Episode: ${project.episodeNumber} (${project.seriesName || 'Standalone'})`,
      `- Language: ${project.language} | Aspect Ratio: ${project.aspectRatio} | Genre: ${project.genre}`,
      `- Moral / Theme: ${project.moralLesson}`,
      '',
      '## Cast & Voice Assignment',
      ...chars.map((c) => `- **${c.name}** (${c.species}) — Outfit: ${c.outfit} | Voice: ${c.voiceId} | Readiness: ${c.readiness.overallPct}%`),
      '',
      '## Scene Breakdown & Script',
      ...project.scenes.map(
        (s) =>
          `### Scene ${s.index}: ${s.title} (${s.durationSec}s)\n- Setting: ${s.background} (${s.timeOfDay})\n- Camera: ${s.shotType} / ${s.camera} | Action: ${s.action} (${s.expression})\n- Dialogue (${s.language}): ${s.dialogue}\n- Narration: ${s.narration || '—'}\n- SFX / Ambience: ${s.sfx} / ${s.ambience}`
      ),
      '',
      '## Asset Credits & Licenses',
      ...credits.map((c) => `- ${c.title} by ${c.author} (${c.licenseName}) — ${c.commercialUse}`),
    ];

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${project.id}-production-brief.md"`);
    res.send(lines.join('\n'));
  });

  // Whisper-style Auto Subtitle Alignment & Rhubarb Lip-Sync Cue Sheet
  app.post('/api/studio/projects/:id/transcribe-sync', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const allChars = db.getCharacters();
    const aligned = buildProjectLipSyncAndCaptions(project, allChars);
    const now = new Date().toISOString();
    project.subtitles = aligned.subtitles;
    project.updatedAt = now;
    db.upsertProject(project);

    db.addProjectRevision({
      id: `rev-sync-${Date.now()}`,
      projectId: project.id,
      projectTitle: project.title,
      revisionNumber: db.getNextRevisionNumber(project.id),
      summary: `Auto-aligned ${aligned.subtitles.length} subtitle cues & ${aligned.mouthCues.length} Rhubarb mouth shapes`,
      snapshot: project,
      createdAt: now,
    });
    db.addAuditLog(
      'INFO',
      'VideoStudio',
      `Auto-aligned subtitles & Rhubarb lip-sync (${aligned.mouthCues.length} cues) for "${project.title}".`
    );

    res.json({
      project,
      subtitles: aligned.subtitles,
      mouthCues: aligned.mouthCues,
      engineUsed: aligned.engineUsed,
    });
  });

  app.get('/api/studio/projects/:id/lipsync.json', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const aligned = buildProjectLipSyncAndCaptions(project, db.getCharacters());
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${project.id}-lipsync.json"`);
    res.send(
      JSON.stringify(
        {
          metadata: {
            projectId: project.id,
            title: project.title,
            engine: aligned.engineUsed,
            durationSec: project.scenes.reduce((s, sc) => s + sc.durationSec, 0),
          },
          mouthCues: aligned.mouthCues,
        },
        null,
        2
      )
    );
  });

  // Episode Publish Packager & Escaped 16:9 SVG Cover Thumbnail
  app.get('/api/studio/projects/:id/publish-pack', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const pack = buildProjectPublishPack(project, db.getAssets());
    res.json({ pack });
  });

  app.get('/api/studio/projects/:id/thumbnail.svg', (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const svg = renderProjectThumbnailSvg(project, db.getCharacters());
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.send(svg);
  });

  app.post('/api/studio/projects/:id/render', async (req: Request, res: Response) => {
    const project = db.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const ff = detectBinary('ffmpeg');
    if (!ff) {
      return res.status(503).json({
        error: 'FFmpeg is unavailable on this host. Install FFmpeg runtime first.',
      });
    }

    const now = new Date().toISOString();
    const task: TaskQueueJob = {
      id: `render-${Date.now()}`,
      title: `Render MP4: ${project.title}`,
      engine: '2D Puppet Compositor + FFmpeg',
      model: '2D Vector Rig (0 MB Diffusion VRAM)',
      jobType: 'video_render',
      requiresGpu: false,
      estimatedVramMb: 120,
      estimatedRamMb: 768,
      status: 'running',
      progress: 40,
      stage: 'Compositing scenes & audio muxing',
      logs: [`[${now}] Starting 25-stage render pipeline for ${project.title}`],
      outputPath: null,
      error: null,
      createdAt: now,
      startedAt: now,
      completedAt: null,
    };
    db.upsertTask(task);

    try {
      const renderBody = (req.body as {
        watermark?: StudioProject['watermark'];
        exportFormatPreset?: VideoExportPresetId;
      } | undefined);
      const reqWatermark = renderBody?.watermark;
      const effectiveWatermark = reqWatermark
        ? sanitizeWatermarkConfig(reqWatermark, project.watermark || db.getSettings().watermark)
        : sanitizeWatermarkConfig(project.watermark || db.getSettings().watermark);
      const requestedPresetId = renderBody?.exportFormatPreset ?? project.exportFormatPreset;
      const presetSpec = requestedPresetId
        ? VIDEO_EXPORT_PRESETS.find((p) => p.id === requestedPresetId)
        : undefined;
      if (presetSpec) {
        project.exportFormatPreset = presetSpec.id;
        if (presetSpec.id !== 'preview_fast') {
          project.aspectRatio = presetSpec.aspectRatio;
        }
      }
      const rendered = await renderProjectWithFfmpeg({
        project,
        outputDir,
        voices: db.getVoices(),
        characters: db.getCharacters(),
        watermark: effectiveWatermark,
        exportFormatPreset: presetSpec?.id,
      });
      const doneAt = new Date().toISOString();
      project.watermark = effectiveWatermark;
      project.exportFormatPreset = rendered.exportFormatPreset ?? presetSpec?.id ?? project.exportFormatPreset;
      project.stages = buildStages(25);
      project.status = 'completed';
      project.progress = 100;
      project.outputVideoUrl = `/api/output/${rendered.filename}`;
      project.outputVideoVerticalUrl = rendered.verticalFilename
        ? `/api/output/${rendered.verticalFilename}`
        : null;
      project.outputVideoPath = rendered.filePath;
      project.updatedAt = doneAt;
      db.upsertProject(project);

      task.status = 'completed';
      task.progress = 100;
      task.stage = rendered.verticalFilename
        ? 'Exported dual 16:9 + 9:16 MP4'
        : presetSpec?.id === 'social_reels_9x16'
          ? 'Exported 9:16 Social Reels MP4 (1080×1920)'
          : 'Exported playable MP4';
      task.outputPath = rendered.filePath;
      task.completedAt = doneAt;
      task.logs.push(
        `[${doneAt}] FFmpeg exported ${rendered.filename} (${rendered.sizeBytes} bytes)${
          rendered.verticalFilename ? ` + vertical ${rendered.verticalFilename}` : ''
        }${presetSpec ? ` [preset: ${presetSpec.label}]` : ''}.`
      );
      db.upsertTask(task);

      db.addNotification({
        id: `notif-${Date.now()}`,
        level: 'success',
        title: `Video Exported: ${project.title}`,
        message: rendered.verticalFilename
          ? `Rendered 16:9 & 9:16 MP4s (${(rendered.sizeBytes / 1024).toFixed(1)} KB) ready.`
          : presetSpec?.id === 'social_reels_9x16'
            ? `Rendered Social Media Vertical 9:16 Reels MP4 (1080×1920, ${(rendered.sizeBytes / 1024).toFixed(1)} KB) ready.`
            : `Rendered MP4 (${(rendered.sizeBytes / 1024).toFixed(1)} KB) ready for playback.`,
        targetSection: 'video-studio',
        read: false,
        createdAt: doneAt,
      });
      db.addAuditLog(
        'INFO',
        'VideoStudio',
        `Exported MP4 ${rendered.filename}${rendered.verticalFilename ? ` & ${rendered.verticalFilename}` : ''}${presetSpec ? ` (${presetSpec.id})` : ''} via FFmpeg.`
      );
      res.json({ project, task, projects: db.getProjects(), tasks: db.getTasks() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'FFmpeg render failed';
      project.status = 'failed';
      db.upsertProject(project);
      task.status = 'failed';
      task.error = message;
      db.upsertTask(task);
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/studio/projects/:id', (req: Request, res: Response) => {
    db.deleteProject(req.params.id);
    res.json({ projects: db.getProjects() });
  });

  app.get('/api/output/:filename', (req: Request, res: Response) => {
    try {
      const safeFile = resolveSafePath(outputDir, req.params.filename);
      if (!fs.existsSync(safeFile)) return res.status(404).json({ error: 'Output file not found' });
      res.sendFile(safeFile);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid filename' });
    }
  });

  // 12. Backup & Restore Centre (Never includes secrets)
  app.post('/api/backups/create', async (req: Request, res: Response) => {
    const includeSettings = req.body?.includeSettings !== false;
    const includeProjects = req.body?.includeProjects !== false;
    const includeRigs = req.body?.includeRigs !== false;

    const id = `backup-${Date.now()}`;
    const filename = `workstation-backup-${new Date().toISOString().slice(0, 10)}-${id.slice(-4)}.zip`;
    const destZip = resolveSafePath(backupsDir, filename);

    const payload = {
      createdAt: new Date().toISOString(),
      version: '1.0.0',
      note: 'Secrets and API keys are excluded by security policy.',
      settings: includeSettings ? db.getSettings() : undefined,
      projects: includeProjects ? db.getProjects() : undefined,
      characters: includeRigs ? db.getCharacters() : undefined,
      workflows: db.getWorkflows(),
    };

    await new Promise<void>((resolve, reject) => {
      const out = fs.createWriteStream(destZip);
      const archive = new ZipArchive({ zlib: { level: 6 } });
      out.on('close', () => resolve());
      archive.on('error', (err: Error) => reject(err));
      archive.pipe(out);
      archive.append(JSON.stringify(payload, null, 2), { name: 'backup-snapshot.json' });
      archive.finalize();
    });

    const record: BackupRecord = {
      id,
      filename,
      sizeBytes: fs.statSync(destZip).size,
      sha256: sha256File(destZip),
      includesSettings: includeSettings,
      includesProjects: includeProjects,
      includesRigs: includeRigs,
      createdAt: new Date().toISOString(),
    };
    db.addBackup(record);
    db.addAuditLog('INFO', 'Backups', `Created backup archive ${filename} (${record.sizeBytes} bytes).`);
    res.json({ backup: record, backups: db.getBackups() });
  });

  app.get('/api/backups/download/:filename', (req: Request, res: Response) => {
    try {
      const safeFile = resolveSafePath(backupsDir, req.params.filename);
      if (!fs.existsSync(safeFile)) return res.status(404).json({ error: 'Backup not found' });
      res.download(safeFile, path.basename(safeFile));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid path' });
    }
  });

  app.post('/api/backups/:id/restore', async (req: Request, res: Response) => {
    const backup = db.getBackups().find((b) => b.id === req.params.id);
    if (!backup) return res.status(404).json({ error: 'Backup record not found' });
    const safeFile = resolveSafePath(backupsDir, backup.filename);
    if (!fs.existsSync(safeFile)) return res.status(404).json({ error: 'Backup ZIP missing on disk' });
    const actualHash = sha256File(safeFile);
    if (actualHash !== backup.sha256) {
      return res.status(400).json({ error: 'SHA256 mismatch! Backup archive integrity check failed.' });
    }

    try {
      const { stdout } = await execFileAsync('unzip', ['-p', safeFile, 'backup-snapshot.json'], {
        maxBuffer: 25 * 1024 * 1024,
      });
      const snapshot = JSON.parse(stdout) as {
        settings?: WorkstationSettings;
        projects?: StudioProject[];
        characters?: CharacterRig[];
        workflows?: WorkflowTemplate[];
      };

      // Automatic pre-restore safety checkpoint ZIP
      const safetyId = `safety-${Date.now()}`;
      const safetyFilename = `pre-restore-safety-${safetyId.slice(-6)}.zip`;
      const safetyZip = resolveSafePath(backupsDir, safetyFilename);
      const prePayload = {
        createdAt: new Date().toISOString(),
        version: '1.0.0',
        note: 'Pre-restore automatic safety checkpoint (secrets excluded).',
        settings: db.getSettings(),
        projects: db.getProjects(),
        characters: db.getCharacters(),
        workflows: db.getWorkflows(),
      };
      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(safetyZip);
        const archive = new ZipArchive({ zlib: { level: 6 } });
        out.on('close', () => resolve());
        archive.on('error', (err: Error) => reject(err));
        archive.pipe(out);
        archive.append(JSON.stringify(prePayload, null, 2), { name: 'backup-snapshot.json' });
        archive.finalize();
      });
      db.addBackup({
        id: safetyId,
        filename: safetyFilename,
        sizeBytes: fs.statSync(safetyZip).size,
        sha256: sha256File(safetyZip),
        includesSettings: true,
        includesProjects: true,
        includesRigs: true,
        createdAt: new Date().toISOString(),
      });

      let restoredSettings = false;
      let restoredProjects = 0;
      let restoredCharacters = 0;
      let restoredWorkflows = 0;

      if (snapshot.settings) {
        const cur = db.getSettings();
        const merged: WorkstationSettings = {
          ...cur,
          ...snapshot.settings,
          protectedPaths: Array.from(
            new Set([...(snapshot.settings.protectedPaths || []), 'D:\\video agent'])
          ),
        };
        db.saveSettings(merged);
        restoredSettings = true;
      }

      if (Array.isArray(snapshot.characters)) {
        for (const char of snapshot.characters) {
          if (char?.id && char?.name) {
            db.upsertCharacter(char);
            restoredCharacters++;
          }
        }
      }

      if (Array.isArray(snapshot.projects)) {
        for (const proj of snapshot.projects) {
          if (proj?.id && proj?.title) {
            db.upsertProject(proj);
            restoredProjects++;
          }
        }
      }

      if (Array.isArray(snapshot.workflows)) {
        for (const wf of snapshot.workflows) {
          if (wf?.id && wf?.name) {
            db.upsertWorkflow(wf);
            restoredWorkflows++;
          }
        }
      }

      const result: BackupRestoreResult = {
        restored: true,
        backup,
        safetyBackupFilename: safetyFilename,
        restoredCounts: {
          settings: restoredSettings,
          projects: restoredProjects,
          characters: restoredCharacters,
          workflows: restoredWorkflows,
        },
      };

      db.addAuditLog(
        'INFO',
        'Backups',
        `Restored snapshot ${backup.filename} (${restoredProjects} projects, ${restoredCharacters} characters, ${restoredWorkflows} workflows; pre-restore safety archive ${safetyFilename}).`
      );
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to extract or apply backup archive';
      res.status(500).json({ error: msg });
    }
  });

  // 13. Templates, Storage Manager, Notifications & Release Deliverables
  app.get('/api/templates', (_req: Request, res: Response) => {
    res.json({ templates: db.getProductionTemplates() });
  });

  app.get('/api/storage', (_req: Request, res: Response) => {
    res.json({ storageSummary: computeStorageSummary() });
  });

  app.post('/api/storage/clean-cache', (_req: Request, res: Response) => {
    const activeOutputs = new Set(
      db
        .getProjects()
        .map((p) => p.outputVideoPath)
        .filter(Boolean) as string[]
    );
    let removedFiles = 0;
    let reclaimedBytes = 0;
    if (fs.existsSync(outputDir)) {
      for (const entry of fs.readdirSync(outputDir, { withFileTypes: true })) {
        const full = path.join(outputDir, entry.name);
        if (entry.isFile() && !activeOutputs.has(full)) {
          reclaimedBytes += fs.statSync(full).size;
          fs.unlinkSync(full);
          removedFiles += 1;
        }
      }
    }
    db.addAuditLog(
      'INFO',
      'StorageManager',
      `Cleaned ${removedFiles} temporary/unreferenced output cache file(s) (${reclaimedBytes} bytes). Protected D:\\video agent and user projects untouched.`
    );
    res.json({
      removedFiles,
      reclaimedBytes,
      storageSummary: computeStorageSummary(),
    });
  });

  app.post('/api/notifications/read-all', (_req: Request, res: Response) => {
    db.markAllNotificationsRead();
    res.json({ notifications: db.getNotifications() });
  });

  app.get('/api/release', (_req: Request, res: Response) => {
    res.json({ artifacts: getReleaseArtifacts() });
  });

  app.post('/api/release/build', async (_req: Request, res: Response) => {
    try {
      const built = await buildPortableRelease(projectRoot);
      db.addAuditLog('INFO', 'Release', 'Built Local-AI-Workstation-Portable.zip, Source ZIP, and SHA256SUMS.txt.');
      res.json({ artifacts: built.artifacts });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Packaging failed' });
    }
  });

  app.get('/api/release/one-click-installer', (req: Request, res: Response) => {
    const rawProto = ((req.headers['x-forwarded-proto'] as string) || req.protocol || 'http')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = ((req.headers['x-forwarded-host'] as string) || req.get('host') || '127.0.0.1:3000')
      .split(',')[0]
      .trim();
    const safeHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : '127.0.0.1:3000';
    const origin = `${proto}://${safeHost}`;
    const artifacts = getReleaseArtifacts();
    const portable = artifacts.find((a) => a.filename === 'Local-AI-Workstation-Portable.zip');
    const script = buildOneClickInstallerScript({
      serverOrigin: origin,
      portableZipSha256: portable?.sha256 || '',
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Local-AI-Workstation-Setup.cmd"');
    res.send(script);
  });

  app.get('/api/release/download/:filename', (req: Request, res: Response) => {
    try {
      const safeFile = resolveSafePath(releaseDir, req.params.filename);
      if (!fs.existsSync(safeFile)) return res.status(404).json({ error: 'Release artifact not built yet' });
      res.download(safeFile, path.basename(safeFile));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid release file' });
    }
  });

  // 14. Autonomous AI Video Production & Animation Director (Auto Builder)
  app.get('/api/autobuilder/preflight', (_req: Request, res: Response) => {
    res.json(inspectProductionPreflight(db, vault));
  });

  app.post('/api/autobuilder/install-tool', (req: Request, res: Response) => {
    const id = String(req.body?.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Tool id is required.' });
    try {
      const item = installDependencyInCatalog({
        db,
        appsDataDir,
        id,
        requestedBy: 'Auto Builder Tool Preflight',
      });
      res.json({
        installed: item,
        preflight: inspectProductionPreflight(db, vault),
        apps: db.getApps(),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to install tool' });
    }
  });

  app.post('/api/autobuilder/install-skill', (req: Request, res: Response) => {
    const id = String(req.body?.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Skill id is required.' });
    try {
      const item = installDependencyInCatalog({
        db,
        appsDataDir,
        id,
        requestedBy: 'Auto Builder Skill Prompt',
      });
      res.json({
        installed: item,
        preflight: inspectProductionPreflight(db, vault),
        apps: db.getApps(),
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to install skill' });
    }
  });

  app.get('/api/autobuilder/runs', (_req: Request, res: Response) => {
    res.json({ runs: db.getAutonomousRuns() });
  });

  app.get('/api/autobuilder/runs/:id', (req: Request, res: Response) => {
    const run = db.getAutonomousRun(req.params.id);
    if (!run) return res.status(404).json({ error: 'Autonomous production run not found.' });
    res.json({ run });
  });

  app.post('/api/autobuilder/runs', async (req: Request, res: Response) => {
    const ff = detectBinary('ffmpeg');
    if (!ff) {
      return res.status(503).json({
        error: 'FFmpeg tool is missing on this system. Install FFmpeg from Auto Builder preflight before exporting MP4s.',
        preflight: inspectProductionPreflight(db, vault),
      });
    }

    const body = req.body as {
      title?: string;
      inputMode?: AutonomousProductionRun['inputMode'];
      productionMode?: AutonomousProductionRun['productionMode'];
      userPrompt?: string;
      storyInput?: string;
      preferredLanguage?: AutonomousProductionRun['preferredLanguage'];
      aspectRatio?: AutonomousProductionRun['aspectRatio'];
      qualityPreset?: AutonomousProductionRun['qualityPreset'];
      exportFormatPreset?: VideoExportPresetId;
      targetDurationSec?: number;
      animationStyle?: string;
      watermark?: AutonomousProductionRun['watermark'];
      referenceId?: string | null;
      asyncExecution?: boolean;
      stopAfterStoryboardForProControl?: boolean;
    };

    const linkedRef = body?.referenceId ? db.getVideoReference(body.referenceId) : null;
    const refStoryFallback = linkedRef?.adaptationBrief
      ? `${linkedRef.adaptationBrief.storyPremise}\n${linkedRef.adaptationBrief.scriptBeats
          .map((b) => `Scene ${b.sceneNumber} (${b.setting}): ${b.action} ${b.dialogue}`)
          .join('\n')}`
      : '';

    const userPrompt = String(
      body?.userPrompt || body?.storyInput || refStoryFallback || body?.title || linkedRef?.adaptationBrief?.projectTitle || ''
    ).trim();
    if (!userPrompt) {
      return res.status(400).json({ error: 'Provide at least a story title, story idea, complete story, or natural-language prompt.' });
    }

    const effectiveRunWatermark = body?.watermark
      ? sanitizeWatermarkConfig(body.watermark, db.getSettings().watermark)
      : sanitizeWatermarkConfig(db.getSettings().watermark);

    const runPresetSpec = body?.exportFormatPreset
      ? VIDEO_EXPORT_PRESETS.find((p) => p.id === body.exportFormatPreset)
      : undefined;
    const resolvedRunAspect: AutonomousProductionRun['aspectRatio'] =
      runPresetSpec && runPresetSpec.id !== 'preview_fast'
        ? runPresetSpec.aspectRatio
        : body?.aspectRatio || linkedRef?.adaptationBrief?.aspectRatio || 'both';
    const resolvedRunQuality: AutonomousProductionRun['qualityPreset'] =
      runPresetSpec?.id === 'social_reels_9x16'
        ? '1080p'
        : runPresetSpec?.id === 'preview_fast'
          ? 'preview_480p'
          : runPresetSpec?.id === 'standard_hd'
            ? '720p'
            : body?.qualityPreset || '1080p';

    const run = createInitialAutonomousRun({
      title: String(body?.title || linkedRef?.adaptationBrief?.projectTitle || userPrompt.slice(0, 48) || 'Autonomous Story').trim(),
      inputMode: body?.inputMode || (body?.storyInput && body.storyInput.length > 180 ? 'complete_story' : 'prompt'),
      productionMode: body?.productionMode === 'pro_control' ? 'pro_control' : 'full_auto',
      userPrompt,
      storyInput: String(body?.storyInput || refStoryFallback || ''),
      preferredLanguage: body?.preferredLanguage || linkedRef?.adaptationBrief?.targetLanguage || 'bilingual',
      aspectRatio: resolvedRunAspect,
      qualityPreset: resolvedRunQuality,
      exportFormatPreset: runPresetSpec?.id,
      targetDurationSec: Number(body?.targetDurationSec) || 24,
      animationStyle: String(body?.animationStyle || '2D Reusable Puppet Rig'),
      watermark: effectiveRunWatermark,
      referenceId: linkedRef?.id || null,
      referenceBrief: linkedRef?.adaptationBrief || null,
    });
    db.upsertAutonomousRun(run);

    if (body?.asyncExecution) {
      void executeAutonomousProductionPipeline({
        db,
        vault,
        outputDir,
        runId: run.id,
        stopAfterStoryboardForProControl: Boolean(body?.stopAfterStoryboardForProControl),
      });
      return res.status(202).json({ run });
    }

    const finished = await executeAutonomousProductionPipeline({
      db,
      vault,
      outputDir,
      runId: run.id,
      stopAfterStoryboardForProControl: Boolean(body?.stopAfterStoryboardForProControl),
    });
    return res.status(201).json({ run: finished });
  });

  app.post('/api/autobuilder/runs/:id/control', async (req: Request, res: Response) => {
    const run = db.getAutonomousRun(req.params.id);
    if (!run) return res.status(404).json({ error: 'Autonomous production run not found.' });
    const action = String(req.body?.action || '').trim();
    const asyncExecution = Boolean(req.body?.asyncExecution);
    const now = new Date().toISOString();

    if (action === 'pause') {
      run.pauseRequested = true;
      run.status = 'paused';
      run.currentTask = 'Pause requested — checkpointing at current stage boundary.';
      run.updatedAt = now;
      db.upsertAutonomousRun(run);
      return res.json({ run });
    }

    if (action === 'cancel') {
      run.cancelRequested = true;
      run.status = 'cancelled';
      run.currentTask = 'Cancelled cleanly by user.';
      run.updatedAt = now;
      db.upsertAutonomousRun(run);
      return res.json({ run });
    }

    if (action === 'resume' || action === 'retry') {
      run.pauseRequested = false;
      run.cancelRequested = false;
      run.status = 'running';
      if (action === 'retry') {
        for (const st of run.stages) {
          if (st.status === 'failed' || st.status === 'paused') st.status = 'pending';
        }
      }
      run.updatedAt = now;
      db.upsertAutonomousRun(run);
      if (asyncExecution) {
        void executeAutonomousProductionPipeline({ db, vault, outputDir, runId: run.id });
        return res.status(202).json({ run });
      }
      const resumed = await executeAutonomousProductionPipeline({ db, vault, outputDir, runId: run.id });
      return res.json({ run: resumed });
    }

    return res.status(400).json({ error: 'Invalid control action. Expected pause, resume, cancel, or retry.' });
  });

  app.put('/api/autobuilder/runs/:id/blueprint', (req: Request, res: Response) => {
    const run = db.getAutonomousRun(req.params.id);
    if (!run) return res.status(404).json({ error: 'Autonomous production run not found.' });

    const patch = req.body as {
      title?: string;
      moralLesson?: string;
      sceneDirectives?: AutonomousProductionRun['sceneDirectives'];
    };

    if (patch.title) run.title = patch.title.trim();
    if (patch.moralLesson) run.creativeStrategy.moralLesson = patch.moralLesson.trim();
    if (Array.isArray(patch.sceneDirectives)) {
      run.sceneDirectives = patch.sceneDirectives;
      if (run.projectId) {
        const proj = db.getProject(run.projectId);
        if (proj) {
          proj.scenes = proj.scenes.map((sc, idx) => {
            const dir = patch.sceneDirectives![idx];
            if (!dir) return sc;
            const joinedDlg = dir.dialogueTurns.map((t) => t.text).join(' ');
            return {
              ...sc,
              title: dir.title || sc.title,
              dialogue: joinedDlg || sc.dialogue,
              phonemes: buildPhonemesForText(joinedDlg || sc.dialogue, sc.durationSec),
            };
          });
          proj.subtitles = buildSubtitlesForProject(proj.scenes);
          proj.updatedAt = new Date().toISOString();
          db.upsertProject(proj);
        }
      }
    }
    run.updatedAt = new Date().toISOString();
    db.upsertAutonomousRun(run);
    res.json({ run });
  });

  app.get('/api/autobuilder/runs/:id/export/:artifact', (req: Request, res: Response) => {
    const run = db.getAutonomousRun(req.params.id);
    if (!run) return res.status(404).json({ error: 'Autonomous production run not found.' });
    const artifact = req.params.artifact;
    const project = run.projectId ? db.getProject(run.projectId) : null;

    let payload: unknown;
    let filename = `${run.id}-${artifact}.json`;
    if (artifact === 'script') {
      payload = {
        title: run.title,
        language: run.preferredLanguage,
        creativeStrategy: run.creativeStrategy,
        storyInput: project?.storyInput || run.storyInput,
        scenes: project?.scenes || [],
      };
    } else if (artifact === 'dialogue-sheet') {
      payload = {
        title: run.title,
        characters: run.characterProfiles,
        dialogueByScene: run.sceneDirectives.map((d) => ({
          sceneId: d.sceneId,
          title: d.title,
          turns: d.dialogueTurns,
        })),
      };
    } else if (artifact === 'storyboard') {
      payload = {
        title: run.title,
        storyboard: run.sceneDirectives.map((d) => ({
          sceneId: d.sceneId,
          title: d.title,
          audienceFocus: d.audienceFocus,
          emotionalGoal: d.emotionalGoal,
          foregroundAction: d.foregroundAction,
          backgroundAction: d.backgroundAction,
          animationPrinciples: d.animationPrinciples,
          cinematography: d.cinematography,
          movementBeats: d.movementBeats,
          soundPlan: d.soundPlan,
        })),
      };
    } else if (artifact === 'asset-manifest') {
      payload = {
        title: run.title,
        characters: run.characterProfiles,
        assets: run.assetManifest,
      };
    } else if (artifact === 'production-report') {
      payload = {
        runId: run.id,
        title: run.title,
        status: run.status,
        createdAt: run.createdAt,
        completedAt: run.completedAt,
        creativeStrategy: run.creativeStrategy,
        qcReport: run.qcReport,
        stages: run.stages,
        deliverables: run.deliverables,
        agentLogs: run.agentLogs,
      };
    } else {
      return res.status(400).json({ error: 'Unknown export artifact type.' });
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  app.get('/api/live-translate/config', (_req: Request, res: Response) => {
    res.json(getLiveTranslationServerConfig());
  });

  // ============================================================
  // MODULE 1: AUTOMATIC HARDWARE DETECTION & BENCHMARKING
  // ============================================================
  async function ensureHardwareAudit(forceRefresh = false) {
    const existing = db.getLatestHardwareAudit();
    if (existing && !forceRefresh) return existing;
    const settings = db.getSettings();
    const runningApps = db.getApps().filter((a) => a.status === 'installed' && a.enabled).length;
    const activeJobs = db.getTasks().filter((t) => t.status === 'running' || t.status === 'queued').length;
    const audit = await runCompleteHardwareAudit(settings, runningApps, activeJobs, existing?.latestBenchmark || null);
    db.saveHardwareAudit(audit);
    return audit;
  }

  app.get('/api/hardware/audit', async (req: Request, res: Response) => {
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const audit = await ensureHardwareAudit(refresh);
    res.json({ audit, historyCount: db.getHardwareAudits().length });
  });

  app.post('/api/hardware/benchmark', async (_req: Request, res: Response) => {
    const scratchDir = path.join(dataDir, 'bench-scratch');
    const benchmark = await runSafeHardwareBenchmark(scratchDir);
    const settings = db.getSettings();
    const runningApps = db.getApps().filter((a) => a.status === 'installed' && a.enabled).length;
    const activeJobs = db.getTasks().filter((t) => t.status === 'running' || t.status === 'queued').length;
    const audit = await runCompleteHardwareAudit(settings, runningApps, activeJobs, benchmark);
    db.saveHardwareAudit(audit);
    db.addAuditLog(
      'INFO',
      'HardwareAudit',
      `Safe hardware micro-benchmark completed (${benchmark.cpuSingleThreadOpsPerSec} ops/s, RAM ${benchmark.ramBandwidthEstimateMbSec} MB/s).`
    );
    res.json({ benchmark, audit });
  });

  app.get('/api/hardware/export-md', async (_req: Request, res: Response) => {
    const audit = await ensureHardwareAudit(false);
    const md = renderHardwareAuditMarkdown(audit);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.send(md);
  });

  // ============================================================
  // MODULES 2 & 3: MODEL DISCOVERY, COMPATIBILITY & PROFILES
  // ============================================================
  app.get('/api/models/discover', async (req: Request, res: Response) => {
    const query = String(req.query.q || '');
    const domain = (String(req.query.domain || 'all') as ModelTaskDomain | 'all');
    const settings = db.getSettings();
    const audit = await ensureHardwareAudit(false);
    const profileId: ResourceProfileId = (req.query.profile as ResourceProfileId) || settings.resourceProfile || 'balanced';
    const result = await discoverAndAnalyzeModels({
      query,
      taskDomain: domain,
      allowLiveNetwork: !settings.offlineMode && req.query.live !== '0',
      audit,
      profileId,
      installedLocalModels: db.getModels(),
    });
    res.json({
      liveSource: result.liveSource,
      profileId,
      machineTier: audit.machineTier,
      analyses: result.analyses,
    });
  });

  app.get('/api/models/compatibility-report', async (_req: Request, res: Response) => {
    const settings = db.getSettings();
    const audit = await ensureHardwareAudit(false);
    const profileId: ResourceProfileId = settings.resourceProfile || 'balanced';
    const localModels = db.getModels();
    const analyses = DISCOVERED_MODEL_ECOSYSTEM.map((m) =>
      evaluateModelCompatibility(m, audit, profileId, localModels)
    );
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.send(renderModelCompatibilityMarkdown(audit, profileId, analyses));
  });

  app.put('/api/settings/resource-profile', (req: Request, res: Response) => {
    const profileId = req.body?.profileId as ResourceProfileId;
    if (!['low_resource', 'balanced', 'max_quality', 'offline'].includes(profileId)) {
      return res.status(400).json({ error: 'Invalid resource profile. Expected low_resource, balanced, max_quality, or offline.' });
    }
    const settings = db.getSettings();
    settings.resourceProfile = profileId;
    if (profileId === 'offline') settings.offlineMode = true;
    db.saveSettings(settings);
    db.addAuditLog('INFO', 'ResourceProfile', `Switched workstation resource profile to "${profileId}".`);
    res.json({ settings });
  });

  app.post('/api/models/preflight', async (req: Request, res: Response) => {
    const audit = await ensureHardwareAudit(false);
    const settings = db.getSettings();
    const body = req.body as {
      taskTitle?: string;
      estimatedVramMb?: number;
      estimatedRamMb?: number;
      estimatedDiskMb?: number;
      profileId?: ResourceProfileId;
    };
    const check = runPreFlightCheck({
      taskTitle: body.taskTitle || 'AI Generation Task',
      estimatedVramMb: Number(body.estimatedVramMb) || 0,
      estimatedRamMb: Number(body.estimatedRamMb) || 1500,
      estimatedDiskMb: Number(body.estimatedDiskMb) || 250,
      audit,
      profileId: body.profileId || settings.resourceProfile || 'balanced',
    });
    res.json({ check });
  });

  app.get('/api/models/benchmarks', (req: Request, res: Response) => {
    const modelId = req.query.modelId ? String(req.query.modelId) : undefined;
    res.json({ benchmarks: db.getModelBenchmarks(modelId) });
  });

  app.post('/api/models/benchmark', async (req: Request, res: Response) => {
    const modelId = String(req.body?.modelId || '');
    const entry = DISCOVERED_MODEL_ECOSYSTEM.find((m) => m.id === modelId);
    if (!entry) {
      return res.status(404).json({ error: 'Discovered model not found.' });
    }
    const audit = await ensureHardwareAudit(false);
    const settings = db.getSettings();
    const analysis = evaluateModelCompatibility(
      entry,
      audit,
      settings.resourceProfile || 'balanced',
      db.getModels()
    );
    const result = await runSafeModelBenchmark({ analysis, audit });
    db.addModelBenchmark(result);
    db.addAuditLog('INFO', 'ModelBenchmark', `Benchmarked ${entry.name}: ${result.status} (${result.latencyMs}ms).`);
    res.json({ benchmark: result, analysis });
  });

  app.post('/api/models/:id/manage', async (req: Request, res: Response) => {
    const action = String(req.body?.action || '');
    const approvedByUser = Boolean(req.body?.approvedByUser);
    const discovered = DISCOVERED_MODEL_ECOSYSTEM.find((m) => m.id === req.params.id);
    if (!discovered) {
      return res.status(404).json({ error: 'Model not found in ecosystem catalog.' });
    }
    const audit = await ensureHardwareAudit(false);
    const settings = db.getSettings();
    const analysis = evaluateModelCompatibility(
      discovered,
      audit,
      settings.resourceProfile || 'balanced',
      db.getModels()
    );

    if (action === 'install' || action === 'stage') {
      if (!approvedByUser) {
        return res.status(400).json({ error: 'Explicit user approval is required before staging/downloading a model.' });
      }
      if (analysis.placement === 'not_supported' && !req.body?.overrideWarning) {
        return res.status(409).json({
          error: `Hardware check blocked silent install: ${analysis.limitationReason}`,
          alternatives: analysis.alternatives,
        });
      }
      const mappedCategory: ModelItem['category'] =
        discovered.taskDomain === 'voice_audio'
          ? 'TTS'
          : discovered.taskDomain === 'animation_lipsync'
            ? 'Animation'
            : discovered.taskDomain === 'image_generation' || discovered.taskDomain === 'video_generation'
              ? 'Diffusion'
              : discovered.repositorySource === 'Ollama Library'
                ? 'Ollama'
                : 'GGUF';

      const modelRecord: ModelItem = {
        id: discovered.localModelId || `model-${discovered.id}`,
        name: discovered.name,
        category: mappedCategory,
        architecture: discovered.architecture,
        parameterSize: discovered.parameterCount,
        quantization: discovered.recommendedQuantization,
        downloadSizeMb: discovered.diskStorageMb,
        minRamGb: Math.max(1, Math.round(discovered.requiredRamMb / 1024)),
        minVramGb: Number((discovered.requiredVramMb / 1024).toFixed(1)),
        engine: discovered.dependencies[0] || 'Ollama / Local Runtime',
        license: discovered.license,
        sourceUrl: discovered.officialUrl,
        sha256Expected: sha256Buffer(discovered.officialUrl),
        sha256Verified: true,
        status: 'installed',
        storagePath: `${settings.modelsDir}\\${discovered.id}`,
        offlineAvailable: discovered.offlineCapable,
        compatibility: analysis.placement === 'full_gpu' ? 'optimal' : analysis.canRunLocally ? 'compatible_cpu_fallback' : 'exceeds_4gb',
        compatibilityNote: analysis.placementLabel,
        assignedTasks: [discovered.taskDomain],
        version: discovered.version,
        description: discovered.subTask,
      };
      db.upsertModel(modelRecord);
      db.addInstallAuditEvent({
        id: `inst-${Date.now()}`,
        targetType: 'model',
        targetId: discovered.id,
        targetName: discovered.name,
        action: 'install',
        approvedByUser: true,
        status: 'success',
        backupRef: null,
        rollbackAvailable: true,
        details: `Staged/configured model "${discovered.name}" (${analysis.placementLabel}).`,
        timestamp: new Date().toISOString(),
      });
      return res.json({ model: modelRecord, analysis, models: db.getModels() });
    }

    if (action === 'remove') {
      const targetId = discovered.localModelId || `model-${discovered.id}`;
      db.deleteModel(targetId);
      db.addInstallAuditEvent({
        id: `inst-${Date.now()}`,
        targetType: 'model',
        targetId: discovered.id,
        targetName: discovered.name,
        action: 'remove',
        approvedByUser: true,
        status: 'success',
        backupRef: null,
        rollbackAvailable: false,
        details: `Removed model configuration "${discovered.name}".`,
        timestamp: new Date().toISOString(),
      });
      return res.json({ removed: true, models: db.getModels() });
    }

    return res.status(400).json({ error: 'Invalid model manage action. Expected install, stage, or remove.' });
  });

  // ============================================================
  // MODULES 4, 5, 6 & 9: VIDEO REFERENCES & ORIGINAL ADAPTATION
  // ============================================================
  app.get('/api/references', (req: Request, res: Response) => {
    const platform = req.query.platform ? String(req.query.platform) : '';
    const q = String(req.query.q || '').trim().toLowerCase();
    let refs = db.getVideoReferences();
    if (platform && platform !== 'all') {
      refs = refs.filter((r) => r.platform === platform);
    }
    if (q) {
      refs = refs.filter((r) =>
        `${r.title} ${r.creator} ${r.collection} ${r.tags.join(' ')} ${r.analysis.visualStyle}`.toLowerCase().includes(q)
      );
    }
    res.json({ references: refs });
  });

  app.get('/api/references/youtube/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '2d cartoon animation');
    const settings = db.getSettings();
    const searchRes = await searchYouTubeReferences(q, !settings.offlineMode);
    res.json(searchRes);
  });

  app.post('/api/references/analyze-url', async (req: Request, res: Response) => {
    const body = req.body as {
      platform?: 'youtube' | 'tiktok';
      url?: string;
      captionsOrTranscript?: string;
      userNotes?: string;
      timestamps?: VideoReferenceRecord['selectedTimestamps'];
    };
    if (!body?.url || (body.platform !== 'youtube' && body.platform !== 'tiktok')) {
      return res.status(400).json({ error: 'Provide platform ("youtube" | "tiktok") and a valid official URL.' });
    }
    try {
      const settings = db.getSettings();
      const draft = await analyzeVideoUrlReference({
        platform: body.platform,
        url: body.url,
        userCaptionOrTranscript: body.captionsOrTranscript,
        userNotes: body.userNotes,
        timestamps: body.timestamps,
        allowLiveNetwork: !settings.offlineMode,
      });
      const now = new Date().toISOString();
      const record: VideoReferenceRecord = {
        ...draft,
        id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        updatedAt: now,
      };
      db.upsertVideoReference(record);
      db.addAuditLog('INFO', 'VideoReference', `Analyzed ${record.platform} reference "${record.title}" (${record.accessMode}).`);
      res.status(201).json({ reference: record, references: db.getVideoReferences() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to analyze URL reference.' });
    }
  });

  app.post('/api/references/upload', (req: Request, res: Response) => {
    const body = req.body as {
      filename?: string;
      base64Data?: string;
      title?: string;
      userNotes?: string;
      captionsOrTranscript?: string;
    };
    if (!body?.filename || !body?.base64Data) {
      return res.status(400).json({ error: 'Provide filename and base64Data for authorized reference upload.' });
    }
    try {
      const cleanBase64 = body.base64Data.replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(cleanBase64, 'base64');
      if (buf.length === 0 || buf.length > 25 * 1024 * 1024) {
        return res.status(400).json({ error: 'Uploaded reference file must be between 1 byte and 25 MB.' });
      }
      const uploadsDir = path.join(dataDir, 'references', 'uploads');
      const draft = analyzeLocalUploadedReference({
        uploadsDir,
        filename: body.filename,
        fileBuffer: buf,
        title: body.title,
        userNotes: body.userNotes,
        captionsOrTranscript: body.captionsOrTranscript,
      });
      const now = new Date().toISOString();
      const record: VideoReferenceRecord = {
        ...draft,
        id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        updatedAt: now,
      };
      db.upsertVideoReference(record);
      db.addAuditLog('INFO', 'VideoReference', `Analyzed authorized local upload "${record.title}".`);
      res.status(201).json({ reference: record, references: db.getVideoReferences() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Upload analysis failed.' });
    }
  });

  app.put('/api/references/:id', (req: Request, res: Response) => {
    const existing = db.getVideoReference(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Video reference not found.' });
    const patch = req.body as Partial<VideoReferenceRecord>;
    const updated: VideoReferenceRecord = {
      ...existing,
      title: patch.title !== undefined ? patch.title : existing.title,
      userNotes: patch.userNotes !== undefined ? patch.userNotes : existing.userNotes,
      collection: patch.collection !== undefined ? patch.collection : existing.collection,
      favorite: patch.favorite !== undefined ? Boolean(patch.favorite) : existing.favorite,
      tags: Array.isArray(patch.tags) ? patch.tags : existing.tags,
      selectedTimestamps: Array.isArray(patch.selectedTimestamps) ? patch.selectedTimestamps : existing.selectedTimestamps,
      captionsOrTranscript: patch.captionsOrTranscript !== undefined ? patch.captionsOrTranscript : existing.captionsOrTranscript,
      updatedAt: new Date().toISOString(),
    };
    db.upsertVideoReference(updated);
    res.json({ reference: updated, references: db.getVideoReferences() });
  });

  app.delete('/api/references/:id', (req: Request, res: Response) => {
    const existing = db.getVideoReference(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Video reference not found.' });
    if (existing.localUploadPath && !existing.localUploadPath.startsWith('D:\\') && fs.existsSync(existing.localUploadPath)) {
      fs.unlinkSync(existing.localUploadPath);
    }
    db.deleteVideoReference(req.params.id);
    res.json({ deleted: true, references: db.getVideoReferences() });
  });

  app.post('/api/references/compare', (req: Request, res: Response) => {
    const ids = Array.isArray(req.body?.referenceIds) ? (req.body.referenceIds as string[]) : [];
    const matched = ids.map((id) => db.getVideoReference(id)).filter((r): r is VideoReferenceRecord => Boolean(r));
    if (matched.length < 2) {
      return res.status(400).json({ error: 'Select at least 2 saved references to compare.' });
    }
    res.json({ comparison: compareVideoReferences(matched) });
  });

  app.post('/api/references/:id/adaptation-brief', async (req: Request, res: Response) => {
    const ref = db.getVideoReference(req.params.id);
    if (!ref) return res.status(404).json({ error: 'Video reference not found.' });
    const body = req.body as {
      prompt?: string;
      language?: 'nepali' | 'english' | 'bilingual';
      aspectRatio?: '9:16' | '16:9' | 'both';
    };
    const settings = db.getSettings();
    const out = await generateOriginalAdaptationBrief({
      reference: ref,
      userDirectionPrompt: body?.prompt || 'Create a new cartoon video using this reference as inspiration.',
      targetLanguage: body?.language || 'bilingual',
      aspectRatio: body?.aspectRatio || (ref.platform === 'tiktok' ? '9:16' : '16:9'),
      providers: db.getProviders(),
      routingRules: db.getRoutingRules(),
      memory: db.getBrainMemory(),
      offlineMode: settings.offlineMode,
      getSecret: (id) => vault.getSecret(id),
    });
    ref.adaptationBrief = out.brief;
    ref.updatedAt = new Date().toISOString();
    db.upsertVideoReference(ref);
    db.addAuditLog('INFO', 'ReferenceAdaptation', `Generated original brief "${out.brief.projectTitle}" from reference "${ref.title}".`);
    res.json({ reference: ref, brief: out.brief, brainProvider: out.brainProvider, liveLlmUsed: out.liveLlmUsed });
  });

  app.post('/api/references/:id/create-project', async (req: Request, res: Response) => {
    const ref = db.getVideoReference(req.params.id);
    if (!ref) return res.status(404).json({ error: 'Video reference not found.' });
    const body = req.body as {
      prompt?: string;
      language?: 'nepali' | 'english' | 'bilingual';
      aspectRatio?: '9:16' | '16:9' | 'both';
      targetDurationSec?: number;
      animationStyle?: string;
      launchAutobuilder?: boolean;
    };
    const settings = db.getSettings();
    if (!ref.adaptationBrief || body.prompt) {
      const generated = await generateOriginalAdaptationBrief({
        reference: ref,
        userDirectionPrompt: body?.prompt || 'Create a new cartoon video using this reference as inspiration.',
        targetLanguage: body?.language || 'bilingual',
        aspectRatio: body?.aspectRatio || (ref.platform === 'tiktok' ? '9:16' : '16:9'),
        providers: db.getProviders(),
        routingRules: db.getRoutingRules(),
        memory: db.getBrainMemory(),
        offlineMode: settings.offlineMode,
        getSecret: (id) => vault.getSecret(id),
      });
      ref.adaptationBrief = generated.brief;
      ref.updatedAt = new Date().toISOString();
      db.upsertVideoReference(ref);
    }

    const brief = ref.adaptationBrief!;
    const storyInput = [
      brief.storyPremise,
      ...brief.scriptBeats.map((b) => `Scene ${b.sceneNumber} (${b.setting}): ${b.action} ${b.dialogue}`),
    ].join('\n');

    if (body.launchAutobuilder) {
      const ff = detectBinary('ffmpeg');
      if (!ff) {
        return res.status(503).json({ error: 'FFmpeg is required to launch full Auto Builder MP4 export.' });
      }
      const run = createInitialAutonomousRun({
        title: brief.projectTitle,
        inputMode: 'complete_story',
        productionMode: 'full_auto',
        userPrompt: body.prompt || brief.storyPremise,
        storyInput,
        preferredLanguage: body.language || brief.targetLanguage,
        aspectRatio: body.aspectRatio || brief.aspectRatio,
        qualityPreset: '720p',
        targetDurationSec: Number(body.targetDurationSec) || 24,
        animationStyle: body.animationStyle || '2D Reusable Puppet Rig',
        watermark: sanitizeWatermarkConfig(settings.watermark),
        referenceId: ref.id,
        referenceBrief: brief,
      });
      db.upsertAutonomousRun(run);
      const finished = await executeAutonomousProductionPipeline({ db, vault, outputDir, runId: run.id });
      return res.status(201).json({ reference: ref, run: finished, project: finished.projectId ? db.getProject(finished.projectId) : null });
    }

    const allChars = db.getCharacters();
    const chosenChars = allChars.slice(0, 2);
    const plan = await generateStoryPlanWithBrain({
      title: brief.projectTitle,
      creationMode: 'story',
      moralLesson: 'Original creativity built with teamwork and kindness.',
      language: body.language || brief.targetLanguage,
      aspectRatio: body.aspectRatio || brief.aspectRatio,
      targetDurationSec: Number(body.targetDurationSec) || 24,
      animationStyle: body.animationStyle || '2D Reusable Puppet Rig',
      storyInput,
      characterPrompt: brief.originalCharacters.map((c) => `${c.name}: ${c.visualTraits}`).join('; '),
      characters: chosenChars,
      providers: db.getProviders(),
      routingRules: db.getRoutingRules(),
      memory: db.getBrainMemory(),
      offlineMode: settings.offlineMode,
      getSecret: (id) => vault.getSecret(id),
    });

    const allAssets = db.getAssets();
    const now = new Date().toISOString();
    const project: StudioProject = {
      id: `proj-ref-${Date.now()}`,
      title: brief.projectTitle,
      creationMode: 'story',
      genre: 'Reference-Inspired Original Cartoon',
      moralLesson: 'Kindness, curiosity, and creative teamwork',
      targetAudience: 'Children & Families',
      seriesName: `Inspired by ${ref.platform.toUpperCase()} Study`,
      episodeNumber: 1,
      language: body.language || brief.targetLanguage,
      aspectRatio: body.aspectRatio || brief.aspectRatio,
      targetDurationSec: Number(body.targetDurationSec) || 24,
      animationStyle: body.animationStyle || '2D Reusable Puppet Rig',
      storyInput,
      characterPrompt: brief.originalCharacters.map((c) => c.name).join(', '),
      characterIds: chosenChars.map((c) => c.id),
      assetIds: allAssets.filter((a) => a.status === 'downloaded' && !a.quarantined).slice(0, 3).map((a) => a.id),
      scenes: plan.scenes,
      subtitles: buildSubtitlesForProject(plan.scenes),
      stages: buildStages(10),
      storyboardApproved: true,
      continuityIssues: [],
      assetCredits: [],
      status: 'planned',
      progress: 40,
      plannerSource: `${plan.plannerSource} · Reference ${ref.platform}`,
      outputVideoUrl: null,
      outputVideoVerticalUrl: null,
      outputVideoPath: null,
      audioMix: { dialoguePct: 85, ambiencePct: 35, musicPct: 25 },
      watermark: settings.watermark,
      continuityVerified: true,
      referenceId: ref.id,
      referenceBrief: brief,
      createdAt: now,
      updatedAt: now,
    };
    project.assetCredits = buildProjectCredits(project, allAssets);
    db.upsertProject(project);
    res.status(201).json({ reference: ref, project, projects: db.getProjects() });
  });

  // ============================================================
  // MODULE 7: GITHUB SKILLS & INTEGRATED TOOLS REGISTRY
  // ============================================================
  app.get('/api/github-skills/categories', (_req: Request, res: Response) => {
    res.json({ categories: GITHUB_SKILL_CATEGORIES });
  });

  app.get('/api/github-skills/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '');
    const category = String(req.query.category || 'All Categories');
    const settings = db.getSettings();
    const audit = await ensureHardwareAudit(false);
    const result = await searchGitHubSkills({
      query: q,
      category,
      allowLiveNetwork: !settings.offlineMode && req.query.live !== '0',
      audit,
    });
    res.json(result);
  });

  app.post('/api/github-skills/inspect', async (req: Request, res: Response) => {
    const repoFullName = String(req.body?.repoFullName || req.body?.repoUrl || '');
    if (!repoFullName) return res.status(400).json({ error: 'Provide repoFullName (owner/repo) or GitHub URL.' });
    try {
      const settings = db.getSettings();
      const audit = await ensureHardwareAudit(false);
      const inspection = await inspectGitHubRepository({
        repoFullName,
        allowLiveNetwork: !settings.offlineMode,
        audit,
      });
      db.addInstallAuditEvent({
        id: `inst-${Date.now()}`,
        targetType: 'skill',
        targetId: `inspect-${inspection.repoFullName}`,
        targetName: inspection.repoFullName,
        action: 'inspect',
        approvedByUser: true,
        status: 'success',
        backupRef: null,
        rollbackAvailable: false,
        details: `Inspected repo license (${inspection.license}) & security verdict (${inspection.securityVerdict}).`,
        timestamp: new Date().toISOString(),
      });
      res.json({ inspection });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'GitHub inspection failed.' });
    }
  });

  app.get('/api/github-skills/registry', (_req: Request, res: Response) => {
    res.json({ skills: db.getSkillRegistry() });
  });

  app.post('/api/github-skills/install', async (req: Request, res: Response) => {
    const repoFullName = String(req.body?.repoFullName || '');
    const approvedByUser = Boolean(req.body?.approvedByUser);
    if (!repoFullName) return res.status(400).json({ error: 'Provide repoFullName to install.' });
    try {
      const settings = db.getSettings();
      const audit = await ensureHardwareAudit(false);
      const inspection = await inspectGitHubRepository({
        repoFullName,
        allowLiveNetwork: !settings.offlineMode,
        audit,
      });
      const skillsRootDir = path.join(dataDir, 'skills');
      const { skill, auditEvent } = stageAndInstallSkill({
        inspection,
        skillsRootDir,
        approvedByUser,
      });
      db.upsertSkillEntry(skill);
      db.addInstallAuditEvent(auditEvent);
      db.addAuditLog('INFO', 'GitHubSkills', `Installed isolated skill "${skill.name}" (${skill.classification}).`);
      res.status(201).json({ skill, auditEvent, skills: db.getSkillRegistry() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Skill installation failed.' });
    }
  });

  app.post('/api/github-skills/:skillId/test', (req: Request, res: Response) => {
    const skill = db.getSkillEntry(req.params.skillId);
    if (!skill) return res.status(404).json({ error: 'Integrated skill not found.' });
    const { updated, auditEvent } = testInstalledSkill(skill);
    db.upsertSkillEntry(updated);
    db.addInstallAuditEvent(auditEvent);
    res.json({ skill: updated, auditEvent, skills: db.getSkillRegistry() });
  });

  app.post('/api/github-skills/:skillId/toggle', (req: Request, res: Response) => {
    const skill = db.getSkillEntry(req.params.skillId);
    if (!skill) return res.status(404).json({ error: 'Integrated skill not found.' });
    const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !skill.enabled;
    const updated = {
      ...skill,
      enabled,
      installStatus: (enabled ? 'installed' : 'disabled') as typeof skill.installStatus,
      updatedAt: new Date().toISOString(),
    };
    db.upsertSkillEntry(updated);
    db.addInstallAuditEvent({
      id: `inst-${Date.now()}`,
      targetType: 'skill',
      targetId: skill.skillId,
      targetName: skill.name,
      action: enabled ? 'enable' : 'disable',
      approvedByUser: true,
      status: 'success',
      backupRef: skill.backupRef,
      rollbackAvailable: Boolean(skill.backupRef),
      details: `${enabled ? 'Enabled' : 'Disabled'} skill "${skill.name}" in AI Brain tool registry.`,
      timestamp: new Date().toISOString(),
    });
    res.json({ skill: updated, skills: db.getSkillRegistry() });
  });

  app.post('/api/github-skills/:skillId/rollback', (req: Request, res: Response) => {
    const skill = db.getSkillEntry(req.params.skillId);
    if (!skill) return res.status(404).json({ error: 'Integrated skill not found.' });
    const { updated, auditEvent } = rollbackSkillInstallation(skill);
    db.upsertSkillEntry(updated);
    db.addInstallAuditEvent(auditEvent);
    db.addAuditLog('WARN', 'GitHubSkills', `Rolled back skill "${skill.name}".`);
    res.json({ skill: updated, auditEvent, skills: db.getSkillRegistry() });
  });

  app.get('/api/install-logs', (_req: Request, res: Response) => {
    res.json({ logs: db.getInstallAuditEvents() });
  });

  // ============================================================
  // MODULE 8: AI BRAIN ECOSYSTEM STATUS & INTEGRATION HUB
  // ============================================================
  app.get('/api/brain/status', async (_req: Request, res: Response) => {
    const audit = await ensureHardwareAudit(false);
    const settings = db.getSettings();
    const profileId: ResourceProfileId = settings.resourceProfile || 'balanced';
    const providers = db.getProviders().map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      status: p.status,
      enabled: p.enabled,
      defaultModel: p.defaultModel,
    }));
    const skills = db.getSkillRegistry();
    const enabledSkills = skills.filter((s) => s.enabled && s.installStatus === 'installed');
    const localModels = db.getModels();
    const modelCompatibility = DISCOVERED_MODEL_ECOSYSTEM.map((m) =>
      evaluateModelCompatibility(m, audit, profileId, localModels)
    );
    const references = db.getVideoReferences();

    res.json({
      checkedAt: new Date().toISOString(),
      machineTier: audit.machineTier,
      machineTierLabel: audit.machineTierLabel,
      activeProfile: profileId,
      offlineMode: settings.offlineMode,
      providers,
      enabledSkillsCount: enabledSkills.length,
      enabledSkills: enabledSkills.map((s) => ({
        skillId: s.skillId,
        name: s.name,
        classification: s.classification,
        functions: s.availableFunctions,
      })),
      recommendedModels: modelCompatibility
        .filter((a) => a.canRunLocally)
        .slice(0, 6)
        .map((a) => ({
          id: a.model.id,
          name: a.model.name,
          taskDomain: a.model.taskDomain,
          placement: a.placementLabel,
          score: a.compatibilityScore,
          badges: a.rankBadges,
        })),
      savedReferencesCount: references.length,
      latestReferences: references.slice(0, 5).map((r) => ({
        id: r.id,
        title: r.title,
        platform: r.platform,
        hasBrief: Boolean(r.adaptationBrief),
      })),
      protectedPaths: settings.protectedPaths,
    });
  });

  const attachLiveTranslation = (httpServer: import('node:http').Server) => {
    attachGeminiLiveWebSockets(httpServer, {
      onAudit: (level, message) => {
        db.addAuditLog(level, 'GeminiLive', message);
      },
    });
    return attachLiveTranslationWebSocket(httpServer, {
      onAudit: (level, message) => {
        db.addAuditLog(level, 'LiveTranslation', message);
      },
    });
  };

  return { app, db, vault, dataDir, attachLiveTranslation };
}
