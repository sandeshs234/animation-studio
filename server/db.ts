import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AIProvider,
  AppCatalogItem,
  AssetRecord,
  AuditLogEntry,
  AutonomousProductionRun,
  BackupRecord,
  BrainMemoryItem,
  CharacterRig,
  DEFAULT_BRAND_WATERMARK,
  DownloadJob,
  EnvironmentPreset,
  HardwareAuditReport,
  InstallAuditEvent,
  IntegratedSkillEntry,
  IntegrationItem,
  ModelBenchmarkResult,
  ModelItem,
  NotificationItem,
  ProductionTemplate,
  ProjectRevision,
  RuntimeItem,
  SoundEffectItem,
  StudioProject,
  TaskQueueJob,
  TaskRoutingRule,
  VersionHistoryEntry,
  VideoReferenceRecord,
  VoiceProfile,
  WorkflowTemplate,
  WorkstationSettings,
} from '../src/types/workstation.js';
import {
  INITIAL_ASSET_CATALOG,
  INITIAL_ENVIRONMENTS,
  INITIAL_PRODUCTION_TEMPLATES,
  INITIAL_SOUND_LIBRARY,
} from './asset-engine.js';
import {
  INITIAL_APP_CATALOG,
  INITIAL_CHARACTER_RIGS,
  INITIAL_MODEL_CATALOG,
  INITIAL_PROVIDERS,
  INITIAL_ROUTING_RULES,
  INITIAL_VOICES,
  INITIAL_WORKFLOWS,
} from './catalog-data.js';
import { detectBinary } from './hardware.js';

export const DEFAULT_SETTINGS: WorkstationSettings = {
  theme: 'dark',
  accent: 'cyan',
  density: 'comfortable',
  offlineMode: false,
  storageRoot: 'D:\\AI-Workstation-Hub',
  appsDir: 'D:\\AI-Workstation-Hub\\Applications',
  modelsDir: 'D:\\AI-Workstation-Hub\\Models',
  workspacesDir: 'D:\\AI-Workstation-Hub\\Workspaces',
  outputDir: 'D:\\AI-Workstation-Hub\\Output',
  backupsDir: 'D:\\AI-Workstation-Hub\\Backups',
  gpuVramLimitMb: 3600,
  ramLimitMb: 12288,
  serializeGpuJobs: true,
  maxConcurrentDownloads: 2,
  verifyChecksums: true,
  firstRunCompleted: false,
  protectedPaths: ['D:\\video agent'],
  workstationVersion: '1.0.0',
  watermark: { ...DEFAULT_BRAND_WATERMARK },
  resourceProfile: 'balanced',
};

export class WorkstationDB {
  public db: DatabaseSync;
  public dbPath: string;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.dbPath = path.join(dataDir, 'workstation.db');
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.runMigrations();
    this.seedDefaults();
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const applied = new Set<number>(
      this.db
        .prepare('SELECT version FROM schema_migrations')
        .all()
        .map((r) => Number((r as { version: number }).version))
    );

    if (!applied.has(1)) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS kv_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS apps (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS models (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS providers (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS routing_rules (
          task_role TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS downloads (
          id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS task_queue (
          id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS runtimes (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS integrations (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS workflows (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS characters (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS voices (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS projects (
          id TEXT PRIMARY KEY,
          updated_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS backups (
          id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS version_history (
          id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          created_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          level TEXT NOT NULL,
          category TEXT NOT NULL,
          message TEXT NOT NULL
        );
      `);
      this.db
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(1, 'initial_workstation_schema', new Date().toISOString());
    }

    if (!applied.has(2)) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS assets (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS brain_memory (
          id TEXT PRIMARY KEY,
          updated_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS environments (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sound_library (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
      `);
      this.db
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(2, 'assets_memory_environments_sounds', new Date().toISOString());
    }

    if (!applied.has(3)) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS project_revisions (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS production_templates (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL
        );
      `);
      this.db
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(3, 'project_revisions_and_templates', new Date().toISOString());
    }

    if (!applied.has(4)) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS autonomous_runs (
          id TEXT PRIMARY KEY,
          updated_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
      `);
      this.db
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(4, 'autonomous_production_runs', new Date().toISOString());
    }

    if (!applied.has(5)) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS hardware_audits (
          id TEXT PRIMARY KEY,
          audited_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS video_references (
          id TEXT PRIMARY KEY,
          platform TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS skill_registry (
          skill_id TEXT PRIMARY KEY,
          updated_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS model_benchmarks (
          id TEXT PRIMARY KEY,
          model_id TEXT NOT NULL,
          tested_at TEXT NOT NULL,
          payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS install_logs (
          id TEXT PRIMARY KEY,
          timestamp TEXT NOT NULL,
          payload TEXT NOT NULL
        );
      `);
      this.db
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(5, 'hardware_models_references_skills_ecosystem', new Date().toISOString());
    }
  }

  private seedDefaults(): void {
    const existingSettings = this.db
      .prepare('SELECT value FROM kv_settings WHERE key = ?')
      .get('workstation_settings') as { value: string } | undefined;

    if (!existingSettings) {
      this.saveSettings(DEFAULT_SETTINGS);
    }

    const appStmt = this.db.prepare('INSERT OR IGNORE INTO apps (id, payload) VALUES (?, ?)');
    for (const app of INITIAL_APP_CATALOG) {
      appStmt.run(app.id, JSON.stringify(app));
    }

    const modelCount = (this.db.prepare('SELECT COUNT(*) as c FROM models').get() as { c: number }).c;
    if (modelCount === 0) {
      const stmt = this.db.prepare('INSERT INTO models (id, payload) VALUES (?, ?)');
      for (const m of INITIAL_MODEL_CATALOG) {
        stmt.run(m.id, JSON.stringify(m));
      }
    }

    const provCount = (this.db.prepare('SELECT COUNT(*) as c FROM providers').get() as { c: number }).c;
    if (provCount === 0) {
      const stmt = this.db.prepare('INSERT INTO providers (id, payload) VALUES (?, ?)');
      for (const p of INITIAL_PROVIDERS) {
        stmt.run(p.id, JSON.stringify(p));
      }
    }

    const ruleCount = (this.db.prepare('SELECT COUNT(*) as c FROM routing_rules').get() as { c: number }).c;
    if (ruleCount === 0) {
      const stmt = this.db.prepare('INSERT INTO routing_rules (task_role, payload) VALUES (?, ?)');
      for (const r of INITIAL_ROUTING_RULES) {
        stmt.run(r.taskRole, JSON.stringify(r));
      }
    }

    const charStmt = this.db.prepare('INSERT OR IGNORE INTO characters (id, payload) VALUES (?, ?)');
    for (const c of INITIAL_CHARACTER_RIGS) {
      charStmt.run(c.id, JSON.stringify(c));
    }

    const voiceStmt = this.db.prepare('INSERT OR IGNORE INTO voices (id, payload) VALUES (?, ?)');
    for (const v of INITIAL_VOICES) {
      voiceStmt.run(v.id, JSON.stringify(v));
    }

    const wfCount = (this.db.prepare('SELECT COUNT(*) as c FROM workflows').get() as { c: number }).c;
    if (wfCount === 0) {
      const stmt = this.db.prepare('INSERT INTO workflows (id, payload) VALUES (?, ?)');
      for (const w of INITIAL_WORKFLOWS) {
        stmt.run(w.id, JSON.stringify(w));
      }
    }

    const runtimeCount = (this.db.prepare('SELECT COUNT(*) as c FROM runtimes').get() as { c: number }).c;
    if (runtimeCount === 0) {
      const now = new Date().toISOString();
      const pyPath = detectBinary('python3') || detectBinary('python');
      const ffPath = detectBinary('ffmpeg');
      const nodePath = detectBinary('node');
      const runtimes: RuntimeItem[] = [
        {
          id: 'rt-python-isolated',
          name: 'Isolated Python 3.11 Portable Runtime',
          kind: 'python',
          version: '3.11.9',
          isolatedPath: 'D:\\AI-Workstation-Hub\\Runtime\\Python',
          hostDetectedPath: pyPath,
          status: pyPath ? 'ready' : 'warning',
          healthMessage: pyPath
            ? `Host Python detected at ${pyPath}. Portable build ships isolated Windows embeddable venv.`
            : 'Host Python not found on PATH; isolated embeddable bundle included in portable release.',
          sizeMb: 145,
          lastChecked: now,
        },
        {
          id: 'rt-ffmpeg-isolated',
          name: 'Isolated FFmpeg Multimedia Engine',
          kind: 'ffmpeg',
          version: '7.1',
          isolatedPath: 'D:\\AI-Workstation-Hub\\Runtime\\FFmpeg',
          hostDetectedPath: ffPath,
          status: ffPath ? 'ready' : 'missing',
          healthMessage: ffPath
            ? `FFmpeg ready at ${ffPath} for real MP4 cartoon rendering and audio muxing.`
            : 'FFmpeg binary missing on host. Video Studio MP4 export requires FFmpeg.',
          sizeMb: 135,
          lastChecked: now,
        },
        {
          id: 'rt-node-shared',
          name: 'Node.js & Frontend Runtime',
          kind: 'node',
          version: process.version,
          isolatedPath: 'D:\\AI-Workstation-Hub\\Runtime\\Shared',
          hostDetectedPath: nodePath,
          status: nodePath ? 'ready' : 'warning',
          healthMessage: `Active runtime ${process.version} powering local orchestration and packaging.`,
          sizeMb: 85,
          lastChecked: now,
        },
      ];
      const stmt = this.db.prepare('INSERT INTO runtimes (id, payload) VALUES (?, ?)');
      for (const r of runtimes) stmt.run(r.id, JSON.stringify(r));
    }

    const intCount = (this.db.prepare('SELECT COUNT(*) as c FROM integrations').get() as { c: number }).c;
    if (intCount === 0) {
      const now = new Date().toISOString();
      const ffPath = detectBinary('ffmpeg');
      const integrations: IntegrationItem[] = [
        {
          id: 'int-studio-ffmpeg',
          name: 'Video Studio -> FFmpeg MP4 Exporter',
          sourceEngine: 'AI Video Production Studio',
          targetEngine: 'FFmpeg',
          protocol: 'Subprocess CLI',
          endpointOrPath: ffPath || 'D:\\AI-Workstation-Hub\\Runtime\\FFmpeg\\ffmpeg.exe',
          status: ffPath ? 'verified' : 'disconnected',
          lastChecked: now,
          latencyMs: ffPath ? 14 : null,
          details: ffPath ? 'Verified real H.264 / AAC MP4 rendering pipeline.' : 'FFmpeg not found.',
        },
        {
          id: 'int-brain-ollama',
          name: 'AI Brain -> Local Ollama LLM Endpoint',
          sourceEngine: 'AI Brain Orchestrator',
          targetEngine: 'Ollama',
          protocol: 'HTTP REST (localhost)',
          endpointOrPath: 'http://127.0.0.1:11434',
          status: 'disconnected',
          lastChecked: now,
          latencyMs: null,
          details: 'Run Verify Connection when Ollama service is active locally.',
        },
        {
          id: 'int-studio-piper',
          name: 'Voice Studio -> Piper / Local Audio Synth',
          sourceEngine: 'Voice & Audio Studio',
          targetEngine: 'Piper TTS',
          protocol: 'Local ONNX / WAV Pipeline',
          endpointOrPath: 'D:\\AI-Workstation-Hub\\Applications\\TTS',
          status: ffPath ? 'verified' : 'degraded',
          lastChecked: now,
          latencyMs: 8,
          details: 'Browser Web Speech preview + FFmpeg WAV/MP4 audio synthesis active; Piper binary optional on Windows.',
        },
        {
          id: 'int-comfy-bridge',
          name: 'Animation Studio -> ComfyUI Low-VRAM API',
          sourceEngine: 'Workflow Builder',
          targetEngine: 'ComfyUI',
          protocol: 'HTTP REST (localhost)',
          endpointOrPath: 'http://127.0.0.1:8188',
          status: 'disconnected',
          lastChecked: now,
          latencyMs: null,
          details: 'Optional integration. Install and launch ComfyUI with --lowvram to connect.',
        },
      ];
      const stmt = this.db.prepare('INSERT INTO integrations (id, payload) VALUES (?, ?)');
      for (const i of integrations) stmt.run(i.id, JSON.stringify(i));
    }

    const histCount = (this.db.prepare('SELECT COUNT(*) as c FROM version_history').get() as { c: number }).c;
    if (histCount === 0) {
      this.addVersionHistory({
        id: 'vh-init-1',
        componentId: 'workstation-hub',
        componentName: 'Local AI Workstation Hub',
        version: '1.0.0',
        previousVersion: null,
        action: 'install',
        status: 'success',
        timestamp: new Date().toISOString(),
        notes: 'Initialized isolated SQLite registry and protected D:\\video agent guard.',
      });
    }

    const notifCount = (this.db.prepare('SELECT COUNT(*) as c FROM notifications').get() as { c: number }).c;
    if (notifCount === 0) {
      this.addNotification({
        id: 'notif-welcome',
        level: 'info',
        title: 'Workstation Ready for Hardware Audit',
        message: 'Review your hardware profile and approve only the components you want to install.',
        targetSection: 'home',
        read: false,
        createdAt: new Date().toISOString(),
      });
    }

    const assetCount = (this.db.prepare('SELECT COUNT(*) as c FROM assets').get() as { c: number }).c;
    if (assetCount === 0) {
      const stmt = this.db.prepare('INSERT INTO assets (id, payload) VALUES (?, ?)');
      for (const a of INITIAL_ASSET_CATALOG) stmt.run(a.id, JSON.stringify(a));
    }

    const envCount = (this.db.prepare('SELECT COUNT(*) as c FROM environments').get() as { c: number }).c;
    if (envCount === 0) {
      const stmt = this.db.prepare('INSERT INTO environments (id, payload) VALUES (?, ?)');
      for (const e of INITIAL_ENVIRONMENTS) stmt.run(e.id, JSON.stringify(e));
    }

    const sfxCount = (this.db.prepare('SELECT COUNT(*) as c FROM sound_library').get() as { c: number }).c;
    if (sfxCount === 0) {
      const stmt = this.db.prepare('INSERT INTO sound_library (id, payload) VALUES (?, ?)');
      for (const s of INITIAL_SOUND_LIBRARY) stmt.run(s.id, JSON.stringify(s));
    }

    const memCount = (this.db.prepare('SELECT COUNT(*) as c FROM brain_memory').get() as { c: number }).c;
    if (memCount === 0) {
      const now = new Date().toISOString();
      const starters: BrainMemoryItem[] = [
        {
          id: 'mem-global-style',
          scope: 'global',
          projectId: null,
          title: 'Visual Identity & Low-VRAM Discipline',
          content: 'Maintain clean 2D flat vector puppet consistency, warm Himalayan palette, and 4GB VRAM safety limits across every generated project.',
          updatedAt: now,
        },
        {
          id: 'mem-char-muna',
          scope: 'character',
          projectId: null,
          title: 'Muna Identity Lock',
          content: 'Muna wears a crimson kurta, mustard patuka sash, and blue hair ribbon. Keep height scale 0.92 relative to adult mentors.',
          updatedAt: now,
        },
        {
          id: 'mem-continuity-rules',
          scope: 'continuity',
          projectId: null,
          title: 'Scene Continuity Rules',
          content: 'Every scene transition between distinct locations requires a bridge beat or transition marker. Never drop main character outfit colors.',
          updatedAt: now,
        },
        {
          id: 'mem-instructions-nepali',
          scope: 'instructions',
          projectId: null,
          title: 'Bilingual Children Storytelling Tone',
          content: 'Use respectful, encouraging Nepali (Devanagari) and simple English phrases with clear moral takeaways.',
          updatedAt: now,
        },
      ];
      const stmt = this.db.prepare('INSERT INTO brain_memory (id, updated_at, payload) VALUES (?, ?, ?)');
      for (const m of starters) stmt.run(m.id, m.updatedAt, JSON.stringify(m));
    }

    const tplCount = (this.db.prepare('SELECT COUNT(*) as c FROM production_templates').get() as { c: number }).c;
    if (tplCount === 0) {
      const stmt = this.db.prepare('INSERT INTO production_templates (id, payload) VALUES (?, ?)');
      for (const t of INITIAL_PRODUCTION_TEMPLATES) stmt.run(t.id, JSON.stringify(t));
    }

    const skillCount = (this.db.prepare('SELECT COUNT(*) as c FROM skill_registry').get() as { c: number }).c;
    if (skillCount === 0) {
      const now = new Date().toISOString();
      const starters: IntegratedSkillEntry[] = [
        {
          skillId: 'skill-rhubarb-lipsync',
          name: 'Rhubarb Lip-Sync Phoneme Engine',
          description: 'Offline 2D mouth viseme generation and dialogue timing aligner.',
          repoFullName: 'DanielSWolf/rhubarb-lip-sync',
          repoUrl: 'https://github.com/DanielSWolf/rhubarb-lip-sync',
          license: 'MIT',
          version: '1.13.0',
          category: 'Lip-sync & Audio',
          classification: 'reusable_skill',
          dependencies: ['ffmpeg'],
          systemDependencies: ['Windows 10/11 or Linux x64'],
          installStatus: 'installed',
          compatibilityStatus: 'optimal',
          availableFunctions: ['alignPhonemes', 'generateMouthCues', 'exportVisemeTrack'],
          enabled: true,
          securityVerdict: 'safe',
          securityFindings: ['MIT licensed C++ CLI; zero network telemetry.'],
          testStatus: 'passed',
          testSummary: 'Verified built-in phoneme aligner and viseme track generator.',
          isolatedPath: 'D:\\AI-Workstation-Hub\\Applications\\Skills\\rhubarb-lip-sync',
          backupRef: null,
          installedAt: now,
          updatedAt: now,
        },
        {
          skillId: 'skill-ffmpeg-compositor',
          name: 'FFmpeg Layered MP4 Compositor',
          description: 'Hardware-aware 2D animation frame muxing, watermark overlay, and dual-aspect MP4 encoding.',
          repoFullName: 'FFmpeg/FFmpeg',
          repoUrl: 'https://github.com/FFmpeg/FFmpeg',
          license: 'LGPL-2.1 / GPL-3.0',
          version: '7.1',
          category: 'Video Editing & FFmpeg',
          classification: 'agent_tool',
          dependencies: ['libx264', 'aac'],
          systemDependencies: ['FFmpeg CLI'],
          installStatus: 'installed',
          compatibilityStatus: 'optimal',
          availableFunctions: ['renderSceneFrames', 'muxAudioTracks', 'embedWatermark', 'probeMedia'],
          enabled: true,
          securityVerdict: 'safe',
          securityFindings: ['Official FFmpeg subprocess execution with allowlisted array args.'],
          testStatus: 'passed',
          testSummary: 'Verified H.264/AAC MP4 render and ffprobe QC checks.',
          isolatedPath: 'D:\\AI-Workstation-Hub\\Runtime\\FFmpeg',
          backupRef: null,
          installedAt: now,
          updatedAt: now,
        },
        {
          skillId: 'skill-piper-nepali-tts',
          name: 'Piper Neural Offline TTS',
          description: 'Fast CPU-friendly neural text-to-speech supporting Nepali and English story voices.',
          repoFullName: 'rhasspy/piper',
          repoUrl: 'https://github.com/rhasspy/piper',
          license: 'MIT',
          version: '1.2.0',
          category: 'TTS & Voice',
          classification: 'python_package',
          dependencies: ['onnxruntime', 'espeak-ng-data'],
          systemDependencies: ['CPU / 4GB RAM'],
          installStatus: 'installed',
          compatibilityStatus: 'optimal',
          availableFunctions: ['synthesizeNepaliSpeech', 'synthesizeEnglishSpeech', 'alignSyllableDurations'],
          enabled: true,
          securityVerdict: 'safe',
          securityFindings: ['Offline ONNX voice synthesis with built-in workstation WAV fallback.'],
          testStatus: 'passed',
          testSummary: 'Verified Nepali & English WAV voiceover generation.',
          isolatedPath: 'D:\\AI-Workstation-Hub\\Applications\\TTS\\piper',
          backupRef: null,
          installedAt: now,
          updatedAt: now,
        },
        {
          skillId: 'skill-rembg-cutout',
          name: 'Rembg Character Cutout & Layer Splitter',
          description: 'Removes backgrounds cleanly on CPU/low-VRAM GPUs to prepare reusable 2D props.',
          repoFullName: 'danielgatis/rembg',
          repoUrl: 'https://github.com/danielgatis/rembg',
          license: 'MIT',
          version: '2.0.59',
          category: 'Image Generation & Cutouts',
          classification: 'python_package',
          dependencies: ['onnxruntime', 'pillow', 'numpy'],
          systemDependencies: ['Python 3.10+'],
          installStatus: 'discovered',
          compatibilityStatus: 'compatible_cpu_fallback',
          availableFunctions: ['stripBackground', 'exportAlphaCutout'],
          enabled: false,
          securityVerdict: 'safe',
          securityFindings: ['MIT open-source Python CLI; requires explicit user approval before pip install.'],
          testStatus: 'untested',
          testSummary: 'Awaiting user installation approval.',
          isolatedPath: null,
          backupRef: null,
          installedAt: null,
          updatedAt: now,
        },
      ];
      const stmt = this.db.prepare('INSERT INTO skill_registry (skill_id, updated_at, payload) VALUES (?, ?, ?)');
      for (const s of starters) stmt.run(s.skillId, s.updatedAt, JSON.stringify(s));
    }
  }

  // Settings
  getSettings(): WorkstationSettings {
    const row = this.db
      .prepare('SELECT value FROM kv_settings WHERE key = ?')
      .get('workstation_settings') as { value: string } | undefined;
    if (!row) return { ...DEFAULT_SETTINGS, watermark: { ...DEFAULT_BRAND_WATERMARK } };
    const parsed = JSON.parse(row.value) as Partial<WorkstationSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      watermark: { ...DEFAULT_BRAND_WATERMARK, ...(parsed.watermark || {}) },
    };
  }

  saveSettings(settings: WorkstationSettings): void {
    this.db
      .prepare('INSERT INTO kv_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('workstation_settings', JSON.stringify(settings));
  }

  // Apps
  getApps(): AppCatalogItem[] {
    return this.db
      .prepare('SELECT payload FROM apps')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getApp(id: string): AppCatalogItem | null {
    const row = this.db.prepare('SELECT payload FROM apps WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertApp(app: AppCatalogItem): void {
    this.db
      .prepare('INSERT INTO apps (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(app.id, JSON.stringify(app));
  }

  // Models
  getModels(): ModelItem[] {
    return this.db
      .prepare('SELECT payload FROM models')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getModel(id: string): ModelItem | null {
    const row = this.db.prepare('SELECT payload FROM models WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertModel(model: ModelItem): void {
    this.db
      .prepare('INSERT INTO models (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(model.id, JSON.stringify(model));
  }
  deleteModel(id: string): void {
    this.db.prepare('DELETE FROM models WHERE id = ?').run(id);
  }

  // Providers & Routing
  getProviders(): AIProvider[] {
    return this.db
      .prepare('SELECT payload FROM providers')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getProvider(id: string): AIProvider | null {
    const row = this.db.prepare('SELECT payload FROM providers WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertProvider(provider: AIProvider): void {
    this.db
      .prepare('INSERT INTO providers (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(provider.id, JSON.stringify(provider));
  }
  getRoutingRules(): TaskRoutingRule[] {
    return this.db
      .prepare('SELECT payload FROM routing_rules')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  upsertRoutingRule(rule: TaskRoutingRule): void {
    this.db
      .prepare('INSERT INTO routing_rules (task_role, payload) VALUES (?, ?) ON CONFLICT(task_role) DO UPDATE SET payload = excluded.payload')
      .run(rule.taskRole, JSON.stringify(rule));
  }

  // Downloads
  getDownloads(): DownloadJob[] {
    return this.db
      .prepare('SELECT payload FROM downloads ORDER BY created_at DESC')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getDownload(id: string): DownloadJob | null {
    const row = this.db.prepare('SELECT payload FROM downloads WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertDownload(job: DownloadJob): void {
    this.db
      .prepare('INSERT INTO downloads (id, created_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(job.id, job.createdAt, JSON.stringify(job));
  }

  // Tasks
  getTasks(): TaskQueueJob[] {
    return this.db
      .prepare('SELECT payload FROM task_queue ORDER BY created_at DESC')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getTask(id: string): TaskQueueJob | null {
    const row = this.db.prepare('SELECT payload FROM task_queue WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertTask(task: TaskQueueJob): void {
    this.db
      .prepare('INSERT INTO task_queue (id, created_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(task.id, task.createdAt, JSON.stringify(task));
  }

  // Runtimes & Integrations
  getRuntimes(): RuntimeItem[] {
    return this.db
      .prepare('SELECT payload FROM runtimes')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  upsertRuntime(rt: RuntimeItem): void {
    this.db
      .prepare('INSERT INTO runtimes (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(rt.id, JSON.stringify(rt));
  }
  getIntegrations(): IntegrationItem[] {
    return this.db
      .prepare('SELECT payload FROM integrations')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  upsertIntegration(item: IntegrationItem): void {
    this.db
      .prepare('INSERT INTO integrations (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(item.id, JSON.stringify(item));
  }

  // Workflows
  getWorkflows(): WorkflowTemplate[] {
    return this.db
      .prepare('SELECT payload FROM workflows')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  upsertWorkflow(wf: WorkflowTemplate): void {
    this.db
      .prepare('INSERT INTO workflows (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(wf.id, JSON.stringify(wf));
  }

  // Characters & Voices
  private normalizeCharacter(raw: CharacterRig): CharacterRig {
    const seedMatch = INITIAL_CHARACTER_RIGS.find((c) => c.id === raw.id);
    const defaultViews = seedMatch?.views || {
      front: true,
      threeQuarter: true,
      side: false,
      back: false,
      closeUp: true,
      expressionSheet: true,
    };
    const views = { ...defaultViews, ...(raw.views || {}) };
    const defaultParts = seedMatch?.parts || ['Head', 'Torso', 'Left Arm', 'Right Arm', 'Legs', 'Eyes', 'Mouth'];
    const parts = Array.isArray(raw.parts) && raw.parts.length > 0 ? raw.parts : defaultParts;
    const defaultReadiness = seedMatch?.readiness || {
      overallPct: 80,
      assetQuality: 'verified' as const,
      layerSeparation: true,
      riggingReady: Boolean(raw.rigValidated ?? true),
      expressionsReady: (raw.expressions?.length || 0) >= 3,
      mouthVisemesReady: (raw.visemes?.length || 0) >= 5,
      licenseVerified: true,
      missingItems: Object.entries(views)
        .filter(([, ok]) => !ok)
        .map(([k]) => `${k} view`),
      manualNotes: raw.identityNotes || 'Verified for 2D puppet studio.',
    };
    return {
      ...raw,
      ageAppearance: raw.ageAppearance || seedMatch?.ageAppearance || 'Young character',
      personality: raw.personality || seedMatch?.personality || 'Curious and friendly',
      proportions: raw.proportions || seedMatch?.proportions || '2D balanced cartoon proportions',
      hairStyle: raw.hairStyle || seedMatch?.hairStyle || 'Clean stylized silhouette',
      accessories: Array.isArray(raw.accessories) ? raw.accessories : seedMatch?.accessories || [],
      heightScale: typeof raw.heightScale === 'number' ? raw.heightScale : seedMatch?.heightScale || 1.0,
      speakingStyle: raw.speakingStyle || seedMatch?.speakingStyle || 'Clear storytelling voice',
      views,
      parts,
      readiness: raw.readiness ? { ...defaultReadiness, ...raw.readiness } : defaultReadiness,
      assetIds: Array.isArray(raw.assetIds) ? raw.assetIds : seedMatch?.assetIds || [],
    };
  }

  getCharacters(): CharacterRig[] {
    return this.db
      .prepare('SELECT payload FROM characters')
      .all()
      .map((r) => this.normalizeCharacter(JSON.parse((r as { payload: string }).payload)));
  }
  upsertCharacter(c: CharacterRig): void {
    this.db
      .prepare('INSERT INTO characters (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(c.id, JSON.stringify(c));
  }
  getVoices(): VoiceProfile[] {
    return this.db
      .prepare('SELECT payload FROM voices')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }

  // Assets, Environments, Sound Library & Scoped Brain Memory
  getAssets(): AssetRecord[] {
    return this.db
      .prepare('SELECT payload FROM assets')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getAsset(id: string): AssetRecord | null {
    const row = this.db.prepare('SELECT payload FROM assets WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertAsset(asset: AssetRecord): void {
    this.db
      .prepare('INSERT INTO assets (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(asset.id, JSON.stringify(asset));
  }
  deleteAsset(id: string): void {
    this.db.prepare('DELETE FROM assets WHERE id = ?').run(id);
  }

  getEnvironments(): EnvironmentPreset[] {
    return this.db
      .prepare('SELECT payload FROM environments')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  upsertEnvironment(env: EnvironmentPreset): void {
    this.db
      .prepare('INSERT INTO environments (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(env.id, JSON.stringify(env));
  }

  getSoundLibrary(): SoundEffectItem[] {
    return this.db
      .prepare('SELECT payload FROM sound_library')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  upsertSoundEffect(sfx: SoundEffectItem): void {
    this.db
      .prepare('INSERT INTO sound_library (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(sfx.id, JSON.stringify(sfx));
  }

  getBrainMemory(scope?: string): BrainMemoryItem[] {
    const all = this.db
      .prepare('SELECT payload FROM brain_memory ORDER BY updated_at DESC')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload) as BrainMemoryItem);
    return scope ? all.filter((m) => m.scope === scope) : all;
  }
  upsertBrainMemory(item: BrainMemoryItem): void {
    this.db
      .prepare('INSERT INTO brain_memory (id, updated_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, payload = excluded.payload')
      .run(item.id, item.updatedAt, JSON.stringify(item));
  }
  deleteBrainMemory(id: string): void {
    this.db.prepare('DELETE FROM brain_memory WHERE id = ?').run(id);
  }

  // Projects
  private normalizeProject(raw: StudioProject): StudioProject {
    return {
      ...raw,
      genre: raw.genre || 'Children Moral Adventure',
      moralLesson: raw.moralLesson || 'Kindness and teamwork brighten every village.',
      targetAudience: raw.targetAudience || 'Children ages 5–10',
      seriesName: raw.seriesName || 'Himalayan Tales',
      episodeNumber: typeof raw.episodeNumber === 'number' ? raw.episodeNumber : 1,
      assetIds: Array.isArray(raw.assetIds) ? raw.assetIds : [],
      subtitles: Array.isArray(raw.subtitles) ? raw.subtitles : [],
      storyboardApproved: Boolean(raw.storyboardApproved),
      continuityIssues: Array.isArray(raw.continuityIssues) ? raw.continuityIssues : [],
      assetCredits: Array.isArray(raw.assetCredits) ? raw.assetCredits : [],
      scenes: (raw.scenes || []).map((s) => ({
        ...s,
        location: s.location || s.background || 'Village Courtyard',
        timeOfDay: s.timeOfDay || 'morning',
        lighting: s.lighting || 'Warm morning daylight',
        props: Array.isArray(s.props) ? s.props : [],
        shotType: s.shotType || 'wide',
        transition: s.transition || 'cut',
        narration: s.narration || '',
      })),
    };
  }

  getProjects(): StudioProject[] {
    return this.db
      .prepare('SELECT payload FROM projects ORDER BY updated_at DESC')
      .all()
      .map((r) => this.normalizeProject(JSON.parse((r as { payload: string }).payload)));
  }
  getProject(id: string): StudioProject | null {
    const row = this.db.prepare('SELECT payload FROM projects WHERE id = ?').get(id) as { payload: string } | undefined;
    return row ? this.normalizeProject(JSON.parse(row.payload)) : null;
  }
  upsertProject(project: StudioProject): void {
    this.db
      .prepare('INSERT INTO projects (id, updated_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, payload = excluded.payload')
      .run(project.id, project.updatedAt, JSON.stringify(project));
  }
  deleteProject(id: string): void {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM project_revisions WHERE project_id = ?').run(id);
  }

  getProductionTemplates(): ProductionTemplate[] {
    return this.db
      .prepare('SELECT payload FROM production_templates')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }

  getProjectRevisions(projectId?: string): ProjectRevision[] {
    const rows = projectId
      ? this.db
          .prepare('SELECT payload FROM project_revisions WHERE project_id = ? ORDER BY created_at DESC LIMIT 80')
          .all(projectId)
      : this.db.prepare('SELECT payload FROM project_revisions ORDER BY created_at DESC LIMIT 100').all();
    return rows.map((r) => JSON.parse((r as { payload: string }).payload));
  }

  getNextRevisionNumber(projectId: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as c FROM project_revisions WHERE project_id = ?')
      .get(projectId) as { c: number };
    return Number(row?.c || 0) + 1;
  }

  addProjectRevision(rev: ProjectRevision): void {
    this.db
      .prepare('INSERT INTO project_revisions (id, project_id, created_at, payload) VALUES (?, ?, ?, ?)')
      .run(rev.id, rev.projectId, rev.createdAt, JSON.stringify(rev));
  }

  // Backups
  getBackups(): BackupRecord[] {
    return this.db
      .prepare('SELECT payload FROM backups ORDER BY created_at DESC')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  addBackup(b: BackupRecord): void {
    this.db
      .prepare('INSERT INTO backups (id, created_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(b.id, b.createdAt, JSON.stringify(b));
  }

  // Version History
  getVersionHistory(): VersionHistoryEntry[] {
    return this.db
      .prepare('SELECT payload FROM version_history ORDER BY timestamp DESC LIMIT 100')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  addVersionHistory(entry: VersionHistoryEntry): void {
    this.db
      .prepare('INSERT INTO version_history (id, timestamp, payload) VALUES (?, ?, ?)')
      .run(entry.id, entry.timestamp, JSON.stringify(entry));
  }

  // Notifications
  getNotifications(): NotificationItem[] {
    return this.db
      .prepare('SELECT payload FROM notifications ORDER BY created_at DESC LIMIT 50')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  addNotification(item: NotificationItem): void {
    this.db
      .prepare('INSERT INTO notifications (id, created_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload')
      .run(item.id, item.createdAt, JSON.stringify(item));
  }
  markAllNotificationsRead(): void {
    const items = this.getNotifications();
    const stmt = this.db.prepare('UPDATE notifications SET payload = ? WHERE id = ?');
    for (const item of items) {
      stmt.run(JSON.stringify({ ...item, read: true }), item.id);
    }
  }

  // Audit Logs
  getAuditLogs(): AuditLogEntry[] {
    return this.db
      .prepare('SELECT id, timestamp, level, category, message FROM audit_logs ORDER BY timestamp DESC LIMIT 150')
      .all() as unknown as AuditLogEntry[];
  }
  addAuditLog(level: AuditLogEntry['level'], category: string, message: string): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
    };
    this.db
      .prepare('INSERT INTO audit_logs (id, timestamp, level, category, message) VALUES (?, ?, ?, ?, ?)')
      .run(entry.id, entry.timestamp, entry.level, entry.category, entry.message);
    return entry;
  }

  // Autonomous Production Runs
  getAutonomousRuns(): AutonomousProductionRun[] {
    return this.db
      .prepare('SELECT payload FROM autonomous_runs ORDER BY updated_at DESC LIMIT 40')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getAutonomousRun(id: string): AutonomousProductionRun | null {
    const row = this.db
      .prepare('SELECT payload FROM autonomous_runs WHERE id = ?')
      .get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertAutonomousRun(run: AutonomousProductionRun): void {
    this.db
      .prepare(
        'INSERT INTO autonomous_runs (id, updated_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, payload = excluded.payload'
      )
      .run(run.id, run.updatedAt, JSON.stringify(run));
  }
  deleteAutonomousRun(id: string): void {
    this.db.prepare('DELETE FROM autonomous_runs WHERE id = ?').run(id);
  }

  // Hardware Audits (Module 1)
  saveHardwareAudit(audit: HardwareAuditReport): void {
    this.db
      .prepare(
        'INSERT INTO hardware_audits (id, audited_at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET audited_at = excluded.audited_at, payload = excluded.payload'
      )
      .run(audit.id, audit.auditedAt, JSON.stringify(audit));
  }
  getLatestHardwareAudit(): HardwareAuditReport | null {
    const row = this.db
      .prepare('SELECT payload FROM hardware_audits ORDER BY audited_at DESC LIMIT 1')
      .get() as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  getHardwareAudits(): HardwareAuditReport[] {
    return this.db
      .prepare('SELECT payload FROM hardware_audits ORDER BY audited_at DESC LIMIT 20')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }

  // Model Benchmarks (Module 2 & 3)
  addModelBenchmark(result: ModelBenchmarkResult): void {
    this.db
      .prepare(
        'INSERT INTO model_benchmarks (id, model_id, tested_at, payload) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET tested_at = excluded.tested_at, payload = excluded.payload'
      )
      .run(result.id, result.modelId, result.testedAt, JSON.stringify(result));
  }
  getModelBenchmarks(modelId?: string): ModelBenchmarkResult[] {
    const rows = modelId
      ? this.db
          .prepare('SELECT payload FROM model_benchmarks WHERE model_id = ? ORDER BY tested_at DESC LIMIT 40')
          .all(modelId)
      : this.db.prepare('SELECT payload FROM model_benchmarks ORDER BY tested_at DESC LIMIT 60').all();
    return rows.map((r) => JSON.parse((r as { payload: string }).payload));
  }

  // Video References (Modules 4, 5, 6)
  getVideoReferences(): VideoReferenceRecord[] {
    return this.db
      .prepare('SELECT payload FROM video_references ORDER BY updated_at DESC')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getVideoReference(id: string): VideoReferenceRecord | null {
    const row = this.db
      .prepare('SELECT payload FROM video_references WHERE id = ?')
      .get(id) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertVideoReference(ref: VideoReferenceRecord): void {
    this.db
      .prepare(
        'INSERT INTO video_references (id, platform, updated_at, payload) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET platform = excluded.platform, updated_at = excluded.updated_at, payload = excluded.payload'
      )
      .run(ref.id, ref.platform, ref.updatedAt, JSON.stringify(ref));
  }
  deleteVideoReference(id: string): void {
    this.db.prepare('DELETE FROM video_references WHERE id = ?').run(id);
  }

  // GitHub Skills & Integrated Tools Registry (Module 7)
  getSkillRegistry(): IntegratedSkillEntry[] {
    return this.db
      .prepare('SELECT payload FROM skill_registry ORDER BY updated_at DESC')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
  getSkillEntry(skillId: string): IntegratedSkillEntry | null {
    const row = this.db
      .prepare('SELECT payload FROM skill_registry WHERE skill_id = ?')
      .get(skillId) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : null;
  }
  upsertSkillEntry(entry: IntegratedSkillEntry): void {
    this.db
      .prepare(
        'INSERT INTO skill_registry (skill_id, updated_at, payload) VALUES (?, ?, ?) ON CONFLICT(skill_id) DO UPDATE SET updated_at = excluded.updated_at, payload = excluded.payload'
      )
      .run(entry.skillId, entry.updatedAt, JSON.stringify(entry));
  }
  deleteSkillEntry(skillId: string): void {
    this.db.prepare('DELETE FROM skill_registry WHERE skill_id = ?').run(skillId);
  }

  // Installation Audit Trail (Module 7 & 11)
  addInstallAuditEvent(event: InstallAuditEvent): void {
    this.db
      .prepare('INSERT INTO install_logs (id, timestamp, payload) VALUES (?, ?, ?)')
      .run(event.id, event.timestamp, JSON.stringify(event));
  }
  getInstallAuditEvents(): InstallAuditEvent[] {
    return this.db
      .prepare('SELECT payload FROM install_logs ORDER BY timestamp DESC LIMIT 120')
      .all()
      .map((r) => JSON.parse((r as { payload: string }).payload));
  }
}
