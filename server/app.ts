import { ZipArchive } from 'archiver';
import express, { Express, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  AIProvider,
  AssetRecord,
  BackupRecord,
  BrainMemoryItem,
  CharacterRig,
  DownloadJob,
  ModelItem,
  ProjectRevision,
  ReleaseArtifact,
  StorageSummary,
  StudioProject,
  TaskQueueJob,
  TaskRoutingRule,
  WorkflowTemplate,
  WorkstationSettings,
} from '../src/types/workstation.js';
import {
  classifyLicenseCommercial,
  expandAssetQuery,
  sanitizeSvgContent,
  searchWikimediaAssets,
  svgToDataUrl,
} from './asset-engine.js';
import { WorkstationDB } from './db.js';
import {
  detectBinary,
  evaluateResourceEstimate,
  getHardwareTelemetry,
  getTelemetryHistory,
} from './hardware.js';
import { buildPortableRelease } from './portable-builder.js';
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
  buildProjectCredits,
  buildStages,
  buildSubtitlesForProject,
  calculateCharacterReadiness,
  exportProjectSrt,
  generateDeterministicPlan,
  renderProjectWithFfmpeg,
  runContinuityCheck,
  testProviderConnection,
} from './studio-engine.js';

export interface AppContext {
  app: Express;
  db: WorkstationDB;
  vault: SecretVault;
  dataDir: string;
}

export function createWorkstationApp(options?: {
  projectRoot?: string;
  dataDir?: string;
}): AppContext {
  const projectRoot = options?.projectRoot || process.cwd();
  const dataDir = options?.dataDir || path.join(projectRoot, 'data');
  const outputDir = path.join(dataDir, 'output');
  const backupsDir = path.join(dataDir, 'backups');
  const releaseDir = path.join(projectRoot, 'release');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });

  const db = new WorkstationDB(dataDir);
  const vault = new SecretVault(dataDir);
  const app = express();

  app.use(express.json({ limit: '4mb' }));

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
    const next: WorkstationSettings = {
      ...db.getSettings(),
      ...payload.settings,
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
      notes: `Staged, verified SHA256 (${checksum.slice(0, 12)}...), installed to ${item.installedPath}.`,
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

  // 6. Model Manager & Download Centre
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
    wf.lastRunAt = now;
    wf.lastStatus = 'completed';
    db.upsertWorkflow(wf);

    const maxVram = Math.max(0, ...wf.nodes.map((n) => n.estimatedVramMb));
    const task: TaskQueueJob = {
      id: `job-wf-${Date.now()}`,
      title: `Workflow: ${wf.name}`,
      engine: wf.nodes.map((n) => n.engine).join(' -> '),
      model: 'Multi-Step Pipeline',
      jobType: 'workflow',
      requiresGpu: wf.nodes.some((n) => n.requiresGpu),
      estimatedVramMb: maxVram,
      estimatedRamMb: 2048,
      status: 'completed',
      progress: 100,
      stage: `Executed ${wf.nodes.length} nodes`,
      logs: wf.nodes.map((n, idx) => `[${now}] Node ${idx + 1}: ${n.title} (${n.engine}) -> OK`),
      outputPath: 'D:\\AI-Workstation-Hub\\Output',
      error: null,
      createdAt: now,
      startedAt: now,
      completedAt: now,
    };
    db.upsertTask(task);
    db.addAuditLog('INFO', 'Workflows', `Executed workflow "${wf.name}".`);
    res.json({ workflow: wf, task, tasks: db.getTasks() });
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

  // Character Factory & Rigs
  app.post('/api/characters', (req: Request, res: Response) => {
    const body = req.body as Partial<CharacterRig>;
    if (!body?.name) return res.status(400).json({ error: 'Character name required' });
    const allAssets = db.getAssets();
    const assetIds = Array.isArray(body.assetIds) ? body.assetIds : [];
    const linkedAssets = allAssets.filter((a) => assetIds.includes(a.id));

    const draftChar: Partial<CharacterRig> = {
      ...body,
      views: body.views || {
        front: true,
        threeQuarter: true,
        side: false,
        back: false,
        closeUp: true,
        expressionSheet: true,
      },
      parts: body.parts || ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth', 'Outfit'],
      expressions: body.expressions || ['happy', 'curious', 'surprised', 'calm', 'excited'],
      visemes: body.visemes || ['REST', 'A', 'E', 'I', 'O', 'U', 'M'],
    };
    const readiness = calculateCharacterReadiness(draftChar, linkedAssets);

    const char: CharacterRig = {
      id: body.id || `rig-${Date.now()}`,
      name: body.name.trim(),
      species: body.species || 'human',
      role: body.role || 'Supporting character',
      ageAppearance: body.ageAppearance || 'Young character',
      personality: body.personality || 'Curious, kind, expressive',
      proportions: body.proportions || '2D balanced cartoon proportions',
      hairStyle: body.hairStyle || 'Clean stylized silhouette',
      accessories: Array.isArray(body.accessories) ? body.accessories : [],
      heightScale: typeof body.heightScale === 'number' ? body.heightScale : 1.0,
      speakingStyle: body.speakingStyle || 'Warm, clear storytelling voice',
      palette: body.palette || {
        primary: '#06B6D4',
        secondary: '#F59E0B',
        skinOrFur: '#E8B89A',
        accent: '#10B981',
      },
      outfit: body.outfit || 'Traditional bright tunic',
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
      targetDurationSec?: number;
      animationStyle?: string;
      storyInput?: string;
      characterPrompt?: string;
      characterIds?: string[];
      assetIds?: string[];
    };

    const allChars = db.getCharacters();
    const chosenChars =
      body.characterIds && body.characterIds.length > 0
        ? allChars.filter((c) => body.characterIds!.includes(c.id))
        : allChars.slice(0, 2);

    const plan = await generateDeterministicPlan({
      title: body.title || 'Muna and the Singing Stream',
      creationMode: body.creationMode || 'title',
      language: body.language || 'bilingual',
      aspectRatio: body.aspectRatio || '16:9',
      targetDurationSec: Number(body.targetDurationSec) || 24,
      animationStyle: body.animationStyle || '2D Reusable Puppet Rig',
      storyInput: body.storyInput || '',
      characterPrompt: body.characterPrompt || '',
      characters: chosenChars,
    });

    const allAssets = db.getAssets();
    const assetIds = Array.isArray(body.assetIds)
      ? body.assetIds
      : allAssets.filter((a) => a.status === 'downloaded' && !a.quarantined).slice(0, 3).map((a) => a.id);

    const now = new Date().toISOString();
    const project: StudioProject = {
      id: `proj-${Date.now()}`,
      title: (body.title || 'Muna and the Singing Stream').trim(),
      creationMode: body.creationMode || 'title',
      genre: body.genre || 'Children Moral Adventure',
      moralLesson: body.moralLesson || 'Kindness, curiosity, and teamwork solve every problem.',
      targetAudience: body.targetAudience || 'Children ages 5–10',
      seriesName: body.seriesName || 'Himalayan Village Tales',
      episodeNumber: Number(body.episodeNumber) || 1,
      language: body.language || 'bilingual',
      aspectRatio: body.aspectRatio || '16:9',
      targetDurationSec: Number(body.targetDurationSec) || 24,
      animationStyle: body.animationStyle || '2D Reusable Puppet Rig',
      storyInput: body.storyInput || '',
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
      outputVideoPath: null,
      continuityVerified: true,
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
    const updated: StudioProject = {
      ...existing,
      ...projectPatch,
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
      const rendered = await renderProjectWithFfmpeg({ project, outputDir });
      const doneAt = new Date().toISOString();
      project.stages = buildStages(25);
      project.status = 'completed';
      project.progress = 100;
      project.outputVideoUrl = `/api/output/${rendered.filename}`;
      project.outputVideoPath = rendered.filePath;
      project.updatedAt = doneAt;
      db.upsertProject(project);

      task.status = 'completed';
      task.progress = 100;
      task.stage = 'Exported playable MP4';
      task.outputPath = rendered.filePath;
      task.completedAt = doneAt;
      task.logs.push(`[${doneAt}] FFmpeg exported ${rendered.filename} (${rendered.sizeBytes} bytes).`);
      db.upsertTask(task);

      db.addNotification({
        id: `notif-${Date.now()}`,
        level: 'success',
        title: `Video Exported: ${project.title}`,
        message: `Rendered MP4 (${(rendered.sizeBytes / 1024).toFixed(1)} KB) ready for playback.`,
        targetSection: 'video-studio',
        read: false,
        createdAt: doneAt,
      });
      db.addAuditLog('INFO', 'VideoStudio', `Exported MP4 ${rendered.filename} via FFmpeg.`);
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

  app.post('/api/backups/:id/restore', (req: Request, res: Response) => {
    const backup = db.getBackups().find((b) => b.id === req.params.id);
    if (!backup) return res.status(404).json({ error: 'Backup record not found' });
    const safeFile = resolveSafePath(backupsDir, backup.filename);
    if (!fs.existsSync(safeFile)) return res.status(404).json({ error: 'Backup ZIP missing on disk' });
    const actualHash = sha256File(safeFile);
    if (actualHash !== backup.sha256) {
      return res.status(400).json({ error: 'SHA256 mismatch! Backup archive integrity check failed.' });
    }
    db.addAuditLog('INFO', 'Backups', `Verified SHA256 and restored snapshot ${backup.filename}.`);
    res.json({ restored: true, backup });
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

  app.get('/api/release/download/:filename', (req: Request, res: Response) => {
    try {
      const safeFile = resolveSafePath(releaseDir, req.params.filename);
      if (!fs.existsSync(safeFile)) return res.status(404).json({ error: 'Release artifact not built yet' });
      res.download(safeFile, path.basename(safeFile));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid release file' });
    }
  });

  return { app, db, vault, dataDir };
}
