export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentColor = 'cyan' | 'cobalt' | 'emerald' | 'amber';
export type DensityMode = 'comfortable' | 'compact';

export type NavSectionId =
  | 'home'
  | 'ai-brain'
  | 'applications'
  | 'models'
  | 'downloads'
  | 'task-queue'
  | 'resource-monitor'
  | 'runtimes'
  | 'integrations'
  | 'plugins-skills'
  | 'github-explorer'
  | 'video-studio'
  | 'story-editor'
  | 'storyboard-director'
  | 'character-factory'
  | 'character-library'
  | 'assets'
  | 'background-prop-library'
  | 'animation'
  | 'voice-audio'
  | 'video-editor'
  | 'subtitles'
  | 'quality-control'
  | 'projects'
  | 'workflows'
  | 'templates'
  | 'project-versions'
  | 'backups'
  | 'storage'
  | 'settings'
  | 'security'
  | 'updates'
  | 'notifications'
  | 'help';

export interface DriveInfo {
  mount: string;
  label: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
}

export interface HardwareTelemetry {
  timestamp: string;
  osPlatform: string;
  osRelease: string;
  hostname: string;
  architecture: string;
  cpuModel: string;
  cpuCores: number;
  cpuUtilizationPct: number | null;
  gpuModel: string;
  gpuUtilizationPct: number | null;
  gpuTempC: number | null;
  vramTotalMb: number | null;
  vramUsedMb: number | null;
  vramFreeMb: number | null;
  gpuTelemetryAvailable: boolean;
  gpuTelemetryNote: string;
  ramTotalMb: number;
  ramUsedMb: number;
  ramAvailableMb: number;
  drives: DriveInfo[];
  networkOnline: boolean;
  runningAppCount: number;
  activeJobCount: number;
  targetProfile: {
    name: string;
    gpu: string;
    vramMb: number;
    ramMb: number;
    protectedPath: string;
  };
}

export interface WorkstationSettings {
  theme: ThemeMode;
  accent: AccentColor;
  density: DensityMode;
  offlineMode: boolean;
  storageRoot: string;
  appsDir: string;
  modelsDir: string;
  workspacesDir: string;
  outputDir: string;
  backupsDir: string;
  gpuVramLimitMb: number;
  ramLimitMb: number;
  serializeGpuJobs: boolean;
  maxConcurrentDownloads: number;
  verifyChecksums: boolean;
  firstRunCompleted: boolean;
  protectedPaths: string[];
  workstationVersion: string;
}

export type AppCategory =
  | 'AI Image Generation'
  | 'AI Video Generation'
  | '2D Animation'
  | '3D Animation'
  | 'Character Rigging'
  | 'Lip-sync and Facial Animation'
  | 'Text-to-Speech'
  | 'Speech-to-Text'
  | 'Voice Processing'
  | 'Audio and Music'
  | 'Video Editing'
  | 'Background and Asset Creation'
  | 'Local LLMs'
  | 'AI Agents'
  | 'Developer Tools'
  | 'GitHub Repositories'
  | 'Plugins and Extensions'
  | 'Skills and Workflows';

export type InstallStatus =
  | 'not_installed'
  | 'staging'
  | 'installed'
  | 'update_available'
  | 'error';

export type HardwareCompatibility =
  | 'optimal'
  | 'compatible_cpu_fallback'
  | 'constrained_4gb'
  | 'exceeds_4gb';

export interface AppCatalogItem {
  id: string;
  name: string;
  category: AppCategory;
  shortDescription: string;
  longDescription: string;
  openSource: boolean;
  freeToUse: boolean;
  license: string;
  officialWebsite: string;
  githubRepo: string;
  latestVersion: string;
  installedVersion: string | null;
  previousVersion: string | null;
  status: InstallStatus;
  installMethod: string;
  downloadSizeMb: number;
  diskSizeMb: number;
  minRamGb: number;
  minVramGb: number;
  compatibility: HardwareCompatibility;
  compatibilityNote: string;
  verifiedFacts: string;
  offlineCapable: boolean;
  dependencies: string[];
  permissions: string[];
  securityNotes: string;
  knownLimitations: string;
  maintenanceStatus: 'active' | 'stable' | 'community';
  lastUpdated: string;
  installedPath: string | null;
  healthStatus: 'unknown' | 'healthy' | 'needs_repair';
  tags: string[];
  kind: 'application' | 'plugin' | 'skill' | 'github_repo';
  enabled: boolean;
  recommendedTier: 'minimal' | 'recommended' | 'optional';
}

export type ModelCategory =
  | 'GGUF'
  | 'Ollama'
  | 'Checkpoint'
  | 'Diffusion'
  | 'LoRA'
  | 'VAE'
  | 'TTS'
  | 'Speech Recognition'
  | 'Animation'
  | 'Embedding';

export interface ModelItem {
  id: string;
  name: string;
  category: ModelCategory;
  architecture: string;
  parameterSize: string;
  quantization: string;
  downloadSizeMb: number;
  minRamGb: number;
  minVramGb: number;
  engine: string;
  license: string;
  sourceUrl: string;
  sha256Expected: string;
  sha256Verified: boolean;
  status: 'catalog' | 'downloading' | 'paused' | 'installed' | 'imported' | 'error';
  storagePath: string;
  offlineAvailable: boolean;
  compatibility: HardwareCompatibility;
  compatibilityNote: string;
  assignedTasks: string[];
  version: string;
  description: string;
}

export type ProviderKind = 'ollama' | 'openrouter' | 'omniroute' | 'openai_compatible';

export interface AIProvider {
  id: string;
  name: string;
  kind: ProviderKind;
  endpoint: string;
  enabled: boolean;
  hasApiKey: boolean;
  maskedKey: string | null;
  status: 'unconfigured' | 'connected' | 'offline' | 'error';
  lastError: string | null;
  defaultModel: string;
  availableModels: string[];
  timeoutMs: number;
  maxRetries: number;
  tokenLimit: number;
  spendingLimitUsd: number;
  spentUsd: number;
  isPaidService: boolean;
}

export interface TaskRoutingRule {
  taskRole:
    | 'reasoning'
    | 'story_writing'
    | 'planning'
    | 'character_prompt'
    | 'coding'
    | 'tool_execution'
    | 'quality_check'
    | 'offline_fallback';
  label: string;
  providerId: string;
  modelId: string;
  fallbackProviderId: string;
  fallbackModelId: string;
}

export interface BrainMemoryItem {
  id: string;
  scope: 'global' | 'project' | 'character' | 'continuity' | 'instructions';
  projectId: string | null;
  title: string;
  content: string;
  updatedAt: string;
}

export type AssetCategory =
  | 'character'
  | 'animal'
  | 'background'
  | 'prop'
  | 'effect'
  | 'sound'
  | 'music'
  | 'sprite';

export type CommercialPermission = 'allowed' | 'restricted' | 'unknown_quarantined';

export interface AssetRecord {
  id: string;
  title: string;
  description: string;
  category: AssetCategory;
  format: 'svg' | 'png' | 'wav' | 'ogg' | 'json';
  style: string;
  orientation: 'portrait' | 'landscape' | 'square';
  sourceAdapter: 'Openclipart' | 'SVG Repo' | 'Kenney' | 'Wikimedia Commons' | 'Studio Vector Pack' | 'Local Import';
  sourceUrl: string;
  author: string;
  licenseName: string;
  attributionText: string;
  commercialUse: CommercialPermission;
  modificationAllowed: boolean;
  redistributionNote: string;
  quarantined: boolean;
  sanitized: boolean;
  sha256: string;
  fileSizeBytes: number;
  animationSuitable: boolean;
  tags: string[];
  previewDataUrl: string;
  localPath: string | null;
  collection: string;
  favorite: boolean;
  usageCount: number;
  status: 'catalog' | 'downloaded' | 'quarantined';
  downloadedAt: string | null;
}

export interface SoundEffectItem {
  id: string;
  name: string;
  category: 'footsteps' | 'birds' | 'animals' | 'wind' | 'water' | 'school' | 'laughter' | 'ambience' | 'household';
  license: string;
  author: string;
  attribution: string;
  durationSec: number;
  frequencyHz: number;
  localReady: boolean;
  audioUrl?: string;
}

export interface EnvironmentPreset {
  id: string;
  name: string;
  category: string;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  weather: 'clear' | 'breeze' | 'rain' | 'mist';
  season: 'spring' | 'monsoon' | 'autumn' | 'winter';
  layers: string[];
  props: string[];
  skyColor: string;
  groundColor: string;
}

export interface DownloadJob {
  id: string;
  targetType: 'application' | 'model' | 'plugin' | 'asset';
  targetId: string;
  title: string;
  requester: string;
  sourceUrl: string;
  totalBytes: number;
  downloadedBytes: number;
  speedBps: number;
  status: 'queued' | 'downloading' | 'paused' | 'verifying' | 'completed' | 'failed' | 'cancelled';
  sha256Expected: string;
  sha256Actual: string | null;
  verified: boolean;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskQueueJob {
  id: string;
  title: string;
  engine: string;
  model: string;
  jobType: string;
  requiresGpu: boolean;
  estimatedVramMb: number;
  estimatedRamMb: number;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  stage: string;
  logs: string[];
  outputPath: string | null;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface RuntimeItem {
  id: string;
  name: string;
  kind: 'python' | 'ffmpeg' | 'node' | 'shared_libs' | 'tauri_cli';
  version: string;
  isolatedPath: string;
  hostDetectedPath: string | null;
  status: 'ready' | 'missing' | 'warning';
  healthMessage: string;
  sizeMb: number;
  lastChecked: string;
}

export interface IntegrationItem {
  id: string;
  name: string;
  sourceEngine: string;
  targetEngine: string;
  protocol: string;
  endpointOrPath: string;
  status: 'verified' | 'degraded' | 'disconnected';
  lastChecked: string;
  latencyMs: number | null;
  details: string;
}

export interface WorkflowNode {
  id: string;
  title: string;
  engine: string;
  action: string;
  requiresGpu: boolean;
  estimatedVramMb: number;
  config: Record<string, string>;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  nodes: WorkflowNode[];
  lastRunAt: string | null;
  lastStatus: 'idle' | 'running' | 'completed' | 'failed';
}

export interface CharacterReadinessReport {
  overallPct: number;
  assetQuality: 'verified' | 'draft';
  layerSeparation: boolean;
  riggingReady: boolean;
  expressionsReady: boolean;
  mouthVisemesReady: boolean;
  licenseVerified: boolean;
  missingItems: string[];
  manualNotes: string;
}

export interface CharacterRig {
  id: string;
  name: string;
  species: 'human' | 'animal' | 'bird';
  role: string;
  ageAppearance: string;
  personality: string;
  proportions: string;
  hairStyle: string;
  accessories: string[];
  heightScale: number;
  speakingStyle: string;
  palette: {
    primary: string;
    secondary: string;
    skinOrFur: string;
    accent: string;
  };
  outfit: string;
  voiceId: string;
  language: 'nepali' | 'english' | 'bilingual';
  actions: string[];
  expressions: string[];
  visemes: string[];
  views: {
    front: boolean;
    threeQuarter: boolean;
    side: boolean;
    back: boolean;
    closeUp: boolean;
    expressionSheet: boolean;
  };
  parts: string[];
  readiness: CharacterReadinessReport;
  rigValidated: boolean;
  identityNotes: string;
  assetIds: string[];
  createdAt: string;
}

export interface SubtitleCue {
  id: string;
  sceneId: string;
  startSec: number;
  endSec: number;
  nepaliText: string;
  englishText: string;
  position: 'bottom' | 'top';
  fontSize: number;
}

export interface StudioScene {
  id: string;
  index: number;
  title: string;
  durationSec: number;
  background: string;
  location: string;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  lighting: string;
  props: string[];
  shotType: 'wide' | 'medium' | 'close_up' | 'extreme_close_up' | 'over_shoulder' | 'two_shot' | 'establishing' | 'reaction';
  transition: 'cut' | 'crossfade' | 'wipe';
  camera: 'wide' | 'medium' | 'close_up' | 'pan_left' | 'zoom_in';
  characterIds: string[];
  action: 'talk' | 'walk' | 'run' | 'jump' | 'wave' | 'sit' | 'dance' | 'turn';
  expression: 'happy' | 'curious' | 'surprised' | 'calm' | 'excited';
  dialogue: string;
  narration: string;
  language: 'nepali' | 'english';
  sfx: string;
  ambience: string;
  phonemes: { timeSec: number; viseme: 'REST' | 'A' | 'E' | 'I' | 'O' | 'U' | 'M' }[];
}

export interface ProductionStage {
  step: number;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'paused';
  engine: string;
}

export interface ProjectCreditEntry {
  assetId: string;
  title: string;
  author: string;
  licenseName: string;
  attributionText: string;
  sourceUrl: string;
  commercialUse: CommercialPermission;
}

export interface StudioProject {
  id: string;
  title: string;
  creationMode: 'title' | 'character' | 'story';
  genre: string;
  moralLesson: string;
  targetAudience: string;
  seriesName: string;
  episodeNumber: number;
  language: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '9:16' | '16:9' | 'both';
  targetDurationSec: number;
  animationStyle: string;
  storyInput: string;
  characterPrompt: string;
  characterIds: string[];
  assetIds: string[];
  scenes: StudioScene[];
  subtitles: SubtitleCue[];
  stages: ProductionStage[];
  storyboardApproved: boolean;
  continuityIssues: string[];
  assetCredits: ProjectCreditEntry[];
  status: 'draft' | 'planned' | 'rendering' | 'paused' | 'completed' | 'failed';
  progress: number;
  plannerSource: string;
  outputVideoUrl: string | null;
  outputVideoVerticalUrl?: string | null;
  outputVideoPath: string | null;
  audioMix?: {
    dialoguePct: number;
    ambiencePct: number;
    musicPct: number;
  };
  continuityVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VoiceProfile {
  id: string;
  name: string;
  language: 'nepali' | 'english';
  gender: 'female' | 'male' | 'child';
  engine: string;
  pitch: number;
  rate: number;
  emotionSupport: boolean;
  sampleText: string;
  localReady: boolean;
}

export interface BackupRecord {
  id: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  includesSettings: boolean;
  includesProjects: boolean;
  includesRigs: boolean;
  createdAt: string;
}

export interface VersionHistoryEntry {
  id: string;
  componentId: string;
  componentName: string;
  version: string;
  previousVersion: string | null;
  action: 'install' | 'update' | 'rollback' | 'repair';
  status: 'success' | 'failed';
  timestamp: string;
  notes: string;
}

export interface NotificationItem {
  id: string;
  level: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  targetSection: NavSectionId;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SECURITY';
  category: string;
  message: string;
}

export interface ReleaseArtifact {
  name: string;
  filename: string;
  description: string;
  sizeBytes: number;
  sha256: string;
  generatedAt: string;
  downloadUrl: string;
  available: boolean;
}

export interface ProductionTemplate {
  id: string;
  name: string;
  category: string;
  language: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '9:16' | '16:9' | 'both';
  targetDurationSec: number;
  genre: string;
  moralLesson: string;
  description: string;
  recommendedCharacters: string[];
  storyStarter: string;
}

export interface ProjectRevision {
  id: string;
  projectId: string;
  projectTitle: string;
  revisionNumber: number;
  summary: string;
  snapshot: StudioProject;
  createdAt: string;
}

export interface StorageFolderStat {
  folder: string;
  isolatedPath: string;
  description: string;
  itemCount: number;
  estimatedMb: number;
}

export interface StorageSummary {
  isolatedRoot: string;
  protectedPaths: string[];
  totalEstimatedMb: number;
  cacheReclaimableMb: number;
  duplicateAssetsDetected: number;
  folders: StorageFolderStat[];
}

export interface OnlineCharacterCandidate {
  id: string;
  name: string;
  description: string;
  species: 'human' | 'animal' | 'bird';
  sourceAdapter: 'Openclipart' | 'SVG Repo' | 'Wikimedia Commons' | 'Studio Vector Pack';
  sourceUrl: string;
  imageUrl: string;
  previewDataUrl: string;
  format: 'svg' | 'png';
  author: string;
  licenseName: string;
  commercialUse: CommercialPermission;
  quarantined: boolean;
  tags: string[];
  outfit: string;
}

export interface OnlineBackgroundCandidate {
  id: string;
  name: string;
  description: string;
  category: string;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  sourceAdapter: 'Openclipart' | 'Kenney' | 'Wikimedia Commons' | 'Studio Vector Pack';
  sourceUrl: string;
  imageUrl: string;
  previewDataUrl: string;
  format: 'svg' | 'png';
  author: string;
  licenseName: string;
  commercialUse: CommercialPermission;
  quarantined: boolean;
  tags: string[];
  skyColor: string;
  groundColor: string;
  layers: string[];
}

export interface ResearchFinding {
  id: string;
  title: string;
  summary: string;
  category: 'culture' | 'character' | 'setting' | 'storycraft' | 'encyclopedia';
  visualCues: string[];
  dialogueSuggestions: string[];
  sourceName: string;
  sourceUrl: string;
  liveVerified: boolean;
}

export interface ResearchDossier {
  query: string;
  liveSource: boolean;
  findings: ResearchFinding[];
  recommendedKeywords: string[];
  generatedAt: string;
}

export interface TtsSynthesisResult {
  audioUrl: string;
  filename: string;
  voiceId: string;
  voiceName: string;
  language: 'nepali' | 'english';
  emotion: 'warm' | 'cheerful' | 'calm' | 'excited' | 'storyteller';
  durationSec: number;
  phoneticText: string;
  syllableCount: number;
  recommendedSceneSec: number;
  paceWarning: string | null;
  engineUsed: string;
  visemes: StudioScene['phonemes'];
  sizeBytes: number;
}

export interface StoryAssetPackResult {
  project: StudioProject;
  detectedCharacterQueries: string[];
  detectedBackgroundQueries: string[];
  addedCharacters: CharacterRig[];
  addedBackgroundAssets: AssetRecord[];
  reusedCharactersCount: number;
  reusedBackgroundsCount: number;
  voiceoverGenerated: boolean;
}

export interface OnlineModelCandidate {
  id: string;
  name: string;
  category: ModelCategory;
  architecture: string;
  parameterSize: string;
  quantization: string;
  downloadSizeMb: number;
  minRamGb: number;
  minVramGb: number;
  engine: string;
  license: string;
  sourceUrl: string;
  description: string;
  fit4Gb: boolean;
  tags: string[];
  sourceName: 'HuggingFace Hub' | 'Ollama Registry' | 'Curated Workstation Catalog';
}

export interface OnlineAudioCandidate {
  id: string;
  name: string;
  category: SoundEffectItem['category'];
  description: string;
  sourceAdapter: 'Wikimedia Commons' | 'Freesound CC0 Pack' | 'Workstation Foley Synth';
  sourceUrl: string;
  audioUrl: string;
  author: string;
  licenseName: string;
  commercialUse: CommercialPermission;
  quarantined: boolean;
  durationSec: number;
  frequencyHz: number;
  tags: string[];
}

export interface RhubarbMouthCue {
  start: number;
  end: number;
  value: 'X' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
  sceneId: string;
  speaker: string;
}

export interface ProjectPublishPack {
  projectId: string;
  youtubeTitle: string;
  shortsTitle: string;
  description: string;
  chapters: Array<{ timecode: string; label: string }>;
  hashtags: string[];
  creditsSummary: string;
  thumbnailSvgUrl: string;
  lipsyncJsonUrl: string;
}

export interface BrainGenerateResult {
  taskRole: TaskRoutingRule['taskRole'];
  providerName: string;
  modelUsed: string;
  liveLlmUsed: boolean;
  latencyMs: number;
  memoryRulesApplied: number;
  output: string;
}

export interface BackupRestoreResult {
  restored: boolean;
  backup: BackupRecord;
  safetyBackupFilename?: string;
  restoredCounts: {
    settings: boolean;
    projects: number;
    characters: number;
    workflows: number;
  };
}

export interface UpdateCheckReport {
  checkedAt: string;
  offlineMode: boolean;
  workstationVersion: string;
  updatesAvailableCount: number;
  compatibleCount: number;
  items: Array<{
    appId: string;
    name: string;
    installedVersion: string;
    latestVersion: string;
    updateAvailable: boolean;
    compatibility: string;
    healthStatus: string;
  }>;
}

export interface WorkflowRunResult {
  workflow: WorkflowTemplate;
  task: TaskQueueJob;
  tasks: TaskQueueJob[];
  projectId: string | null;
  projectTitle: string | null;
  summary: string;
  stepOutputs: string[];
}


