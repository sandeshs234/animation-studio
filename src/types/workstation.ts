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
  | 'auto-builder'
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
  | 'help'
  | 'hardware-audit'
  | 'model-compatibility'
  | 'model-benchmarking'
  | 'youtube-studio'
  | 'tiktok-studio'
  | 'reference-library'
  | 'integrated-tools'
  | 'brain-status'
  | 'gemini-studio'
  | 'live-worlds-svg'
  | 'maps-scout'
  | 'three-stage'
  | 'cartoon-arcade'
  | 'cloud-sync';

export type ResourceProfileId = 'low_resource' | 'balanced' | 'max_quality' | 'offline';

export type VideoExportPresetId =
  | 'standard_hd'
  | 'social_reels_9x16'
  | 'dual_master'
  | 'preview_fast';

export interface VideoExportPresetSpec {
  id: VideoExportPresetId;
  label: string;
  aspectRatio: '9:16' | '16:9' | 'both';
  width: number;
  height: number;
  audioBitrate: string;
  subtitleMarginV: number;
  faststart: boolean;
  description: string;
}

export const VIDEO_EXPORT_PRESETS: VideoExportPresetSpec[] = [
  {
    id: 'standard_hd',
    label: 'Standard 16:9 HD (1280×720)',
    aspectRatio: '16:9',
    width: 1280,
    height: 720,
    audioBitrate: '128k',
    subtitleMarginV: 24,
    faststart: false,
    description: 'Balanced 16:9 widescreen MP4 for YouTube episodes and desktop playback.',
  },
  {
    id: 'social_reels_9x16',
    label: 'Social Media Vertical 9:16 Reels (1080×1920)',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    audioBitrate: '192k',
    subtitleMarginV: 96,
    faststart: true,
    description: 'Full HD 9:16 portrait MP4 with elevated Reels/TikTok/Shorts safe-zone captions, 192k AAC audio, and +faststart streaming.',
  },
  {
    id: 'dual_master',
    label: 'Dual 16:9 + 9:16 Master Bundle',
    aspectRatio: 'both',
    width: 1280,
    height: 720,
    audioBitrate: '128k',
    subtitleMarginV: 32,
    faststart: true,
    description: 'Exports both 16:9 landscape episode and 9:16 vertical companion cut in one pass.',
  },
  {
    id: 'preview_fast',
    label: 'Quick Draft Preview (480p)',
    aspectRatio: '16:9',
    width: 854,
    height: 480,
    audioBitrate: '96k',
    subtitleMarginV: 20,
    faststart: false,
    description: 'Lightweight 480p check encode for rapid timing and continuity review.',
  },
];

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

export type WatermarkPosition = 'top_left' | 'top_right' | 'bottom_left' | 'bottom_right' | 'center';

export interface BrandWatermarkConfig {
  enabled: boolean;
  logoMode: 'studio_badge' | 'custom_image';
  logoDataUrl?: string;
  logoFilename?: string;
  badgeText: string;
  badgeSubtext?: string;
  badgeColorHex: string;
  position: WatermarkPosition;
  opacity: number; // 0.1 to 1.0
  scalePct: number; // 8 to 32 (% of output frame width)
  marginPx: number; // 8 to 64 px
}

export const DEFAULT_BRAND_WATERMARK: BrandWatermarkConfig = {
  enabled: false,
  logoMode: 'studio_badge',
  badgeText: 'AI Studio Hub',
  badgeSubtext: 'Original Production',
  badgeColorHex: '#06B6D4',
  position: 'top_right',
  opacity: 0.72,
  scalePct: 16,
  marginPx: 20,
};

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
  watermark?: BrandWatermarkConfig;
  resourceProfile?: ResourceProfileId;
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

export interface SkeletonPoint {
  x: number;
  y: number;
}

export type LimbEndEffector = 'handL' | 'handR' | 'footL' | 'footR';

export interface IKPinConfig {
  handL?: SkeletonPoint | null;
  handR?: SkeletonPoint | null;
  footL?: SkeletonPoint | null;
  footR?: SkeletonPoint | null;
  bendFlip?: Partial<Record<LimbEndEffector, 1 | -1>>;
  poleTargets?: Partial<Record<LimbEndEffector, SkeletonPoint | null>>;
  groundLock?: boolean;
  groundY?: number;
}

export interface SkeletonPose {
  hip: SkeletonPoint;
  chest: SkeletonPoint;
  head: SkeletonPoint;
  shoulderL: SkeletonPoint;
  elbowL: SkeletonPoint;
  handL: SkeletonPoint;
  shoulderR: SkeletonPoint;
  elbowR: SkeletonPoint;
  handR: SkeletonPoint;
  kneeL: SkeletonPoint;
  footL: SkeletonPoint;
  kneeR: SkeletonPoint;
  footR: SkeletonPoint;
  scarfTip?: SkeletonPoint;
  squashX?: number;
  stretchY?: number;
  torsoSquashX?: number;
  torsoStretchY?: number;
  limbStretch?: number;
  limbThicknessScale?: number;
  propAngle?: number;
  ikPins?: IKPinConfig;
}

export interface StickmanStyleConfig {
  limbWidth: number;
  headRadius: number;
  jointCaps: 'round' | 'pivot_dots' | 'clean_ik';
  faceMode: 'minimal_blank' | 'expressive_eyes' | 'visor_ninja';
  auraColor?: string;
  scarfColor?: string;
  weaponOrProp?: 'none' | 'bo_staff' | 'energy_blade' | 'lantern' | 'paintbrush' | 'umbrella';
}

export type AnimationEasing =
  | 'linear'
  | 'ease_in'
  | 'ease_out'
  | 'ease_in_out'
  | 'bounce'
  | 'anticipation'
  | 'snappy_overshoot'
  | 'hold';

export interface MotionArcHandlePair {
  out?: SkeletonPoint | null;
  in?: SkeletonPoint | null;
}

export interface AnimationKeyframe {
  frame: number;
  pose: SkeletonPose;
  easing: AnimationEasing;
  smear?: boolean;
  impactBurst?: boolean;
  cameraShake?: number;
  note?: string;
  motionArcs?: Partial<Record<LimbEndEffector, MotionArcHandlePair>>;
}

export type ProAnimationPresetId =
  | 'stickman_combo'
  | 'walk_cycle_richard_williams'
  | 'walk_confident_swagger'
  | 'walk_heavy_march'
  | 'walk_stealth_sneak'
  | 'run_athletic_stride'
  | 'run_anime_sprint'
  | 'run_happy_jog'
  | 'parkour_vault'
  | 'jump_squash_stretch'
  | 'animator_idle_breathe'
  | 'dramatic_reveal_wave';

export interface IkFootPlantCurvePoint {
  frame: number;
  footLY: number;
  footRY: number;
  footLPlanted: boolean;
  footRPlanted: boolean;
  footLLiftPx: number;
  footRLiftPx: number;
}

export interface AnimationTemplateSpec {
  id: ProAnimationPresetId;
  category: 'walk' | 'run' | 'action';
  label: string;
  subtitle: string;
  cadenceLabel: string;
  recommendedFps: 12 | 24;
  recommendedHold: 1 | 2 | 3;
  loopFrames: number;
  flightPhase: boolean;
  doubleSupport: boolean;
  locomotionIkCurve: boolean;
}

export interface AutoSquashStretchConfig {
  enabled: boolean;
  intensity: number;
  preserveVolume: boolean;
  impactSquashAmount: number;
  velocityStretchSensitivity: number;
  limbDeformRatio: number;
}

export interface SquashStretchCurvePoint {
  frame: number;
  torsoSquashX: number;
  torsoStretchY: number;
  limbStretch: number;
  limbThicknessScale: number;
  velocityPx: number;
  isImpact: boolean;
  isJumpPeakOrTakeoff: boolean;
}

export interface MotionPathArcSegment {
  limb: LimbEndEffector;
  fromFrame: number;
  toFrame: number;
  p0: SkeletonPoint;
  c1: SkeletonPoint;
  c2: SkeletonPoint;
  p3: SkeletonPoint;
  hasCustomHandles: boolean;
  isPlantedFloorSpan: boolean;
}

export interface MotionPathTickPoint {
  frame: number;
  x: number;
  y: number;
  speedPx: number;
  isKeyframe: boolean;
}

export interface MotionPathConfig {
  showWrists: boolean;
  showAnkles: boolean;
  showSpacingTicks: boolean;
  predictiveCurvature: number;
}

export interface CharacterRig {
  id: string;
  name: string;
  species: 'human' | 'animal' | 'bird' | 'stickman';
  rigStyle?: 'puppet_2d' | 'stickman_pro';
  stickmanConfig?: StickmanStyleConfig;
  defaultPose?: SkeletonPose;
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
  fps?: 12 | 24;
  exposureHold?: 1 | 2 | 3;
  onionSkin?: {
    enabled: boolean;
    prevFrames: number;
    nextFrames: number;
  };
  propAttachment?: 'none' | 'bo_staff' | 'energy_blade' | 'lantern' | 'paintbrush' | 'umbrella';
  groundLock?: boolean;
  groundY?: number;
  autoSquashStretch?: AutoSquashStretchConfig;
  motionPathConfig?: MotionPathConfig;
  keyframes?: AnimationKeyframe[];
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
  watermark?: BrandWatermarkConfig;
  exportFormatPreset?: VideoExportPresetId;
  continuityVerified: boolean;
  referenceId?: string | null;
  referenceBrief?: OriginalAdaptationBrief | null;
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

export type DirectorAgentId =
  | 'agent_1_creative_director'
  | 'agent_2_story_writer'
  | 'agent_3_screenwriter'
  | 'agent_4_animation_director'
  | 'agent_5_cinematographer'
  | 'agent_6_character_asset_director'
  | 'agent_7_rigging_animator'
  | 'agent_8_voice_director'
  | 'agent_9_lipsync_specialist'
  | 'agent_10_sound_designer'
  | 'agent_11_video_editor'
  | 'agent_12_qc_director';

export type AutoStageId =
  | 'story_development'
  | 'screenplay'
  | 'dialogue_generation'
  | 'character_creation'
  | 'asset_preparation'
  | 'storyboard'
  | 'voice_acting'
  | 'lipsync_generation'
  | 'animation_planning'
  | 'scene_rendering'
  | 'sound_design'
  | 'video_editing'
  | 'quality_control'
  | 'final_export';

export type CameraShotKind =
  | 'extreme_wide'
  | 'wide_establishing'
  | 'full_body'
  | 'medium'
  | 'medium_close_up'
  | 'close_up'
  | 'extreme_close_up'
  | 'over_shoulder'
  | 'two_shot'
  | 'reaction'
  | 'pov'
  | 'tracking'
  | 'pan'
  | 'tilt'
  | 'zoom'
  | 'dolly'
  | 'follow'
  | 'dynamic_action';

export interface DialogueTurn {
  id: string;
  characterId: string;
  characterName: string;
  text: string;
  language: 'nepali' | 'english' | 'mixed';
  emotionalTone: 'warm' | 'cheerful' | 'calm' | 'excited' | 'surprised' | 'sad' | 'brave' | 'comedic';
  speakingSpeed: number;
  voiceId: string;
  startSec: number;
  endSec: number;
  facialExpression: StudioScene['expression'];
  bodyGesture: StudioScene['action'];
}

export interface DirectorSfxCue {
  timeSec: number;
  category: 'footsteps' | 'birds' | 'water' | 'comedy_boing' | 'impact' | 'chime' | 'wind' | 'laughter';
  label: string;
  intensity: number;
}

export interface DirectorSceneDirective {
  sceneId: string;
  index: number;
  title: string;
  audienceFocus: string;
  emotionalGoal: string;
  foregroundAction: string;
  backgroundAction: string;
  animationPrinciples: string[];
  movementBeats: Array<{
    timeSec: number;
    characterId: string;
    state: 'enter' | 'move' | 'stop' | 'react' | 'exit';
    action: StudioScene['action'];
  }>;
  reactionBeat: {
    timeSec: number;
    characterId: string;
    expression: StudioScene['expression'];
  } | null;
  cinematography: {
    shotType: CameraShotKind;
    cameraPosition: string;
    cameraAngle: 'eye_level' | 'low_angle' | 'high_angle' | 'dutch_tilt';
    cameraMovement: 'static' | 'pan_left' | 'pan_right' | 'dolly_in' | 'dolly_out' | 'follow' | 'tilt_up' | 'tracking';
    subjectFraming: string;
    transitionIn: 'cut' | 'crossfade' | 'wipe';
    transitionOut: 'cut' | 'crossfade' | 'wipe';
  };
  soundPlan: {
    ambienceType: 'village_birds' | 'stream_water' | 'forest_wind' | 'meadow_breeze' | 'night_crickets';
    sfxCues: DirectorSfxCue[];
    musicMood: 'cheerful_pentatonic' | 'curious_marimba' | 'warm_flute' | 'triumph_finale';
    musicVolume: number;
  };
  dialogueTurns: DialogueTurn[];
  cachedIntermediate: {
    wavPath?: string;
    renderStatus: 'pending' | 'rendered' | 'repaired' | 'failed';
    qcPassed?: boolean;
    qcNotes: string[];
    frameVariance?: number;
  };
}

export interface PreflightDependencyItem {
  id: string;
  name: string;
  kind: 'tool' | 'skill';
  requirement: 'required' | 'recommended';
  catalogStatus: InstallStatus;
  binaryDetected: boolean;
  binaryPath: string | null;
  enabled: boolean;
  installedPath: string | null;
  compatibility: HardwareCompatibility;
  reason: string;
  fallbackAvailable: boolean;
  fallbackNote: string;
}

export interface PreflightReport {
  checkedAt: string;
  readyForFullPipeline: boolean;
  hasMissingTools: boolean;
  hasMissingSkills: boolean;
  missingTools: PreflightDependencyItem[];
  missingSkills: PreflightDependencyItem[];
  installedTools: PreflightDependencyItem[];
  installedSkills: PreflightDependencyItem[];
  hardwareSummary: {
    gpu: string;
    vramLimitMb: number;
    ramFreeMb: number;
    recommendedQuality: '1080p' | '720p' | 'preview_480p';
  };
  aiBrainStatus: {
    ollamaOnline: boolean;
    openrouterConfigured: boolean;
    omnirouteConfigured: boolean;
    activeProviderName: string;
  };
}

export interface AutoCharacterProfile {
  characterId: string;
  name: string;
  species: CharacterRig['species'];
  appearance: string;
  proportions: string;
  clothing: string;
  palette: CharacterRig['palette'];
  facialFeatures: string;
  voiceId: string;
  personality: string;
  animationCapabilities: string[];
  rigType: 'puppet_2d' | 'stickman_pro' | 'static_sprite_fallback';
  limitationNote?: string;
  expressionLibrary: string[];
  newlyCreated: boolean;
}

export interface AutoAssetManifestEntry {
  id: string;
  name: string;
  category: 'character_rig' | 'environment' | 'prop' | 'audio_sfx' | 'audio_music' | 'subtitle_track';
  source: string;
  license: string;
  pathOrUrl: string;
  reusable: boolean;
  animatedCapable: boolean;
  limitationNote?: string;
}

export interface AutoQCReport {
  passed: boolean;
  scorePct: number;
  checkedAt: string;
  checks: Array<{
    name: string;
    passed: boolean;
    severity: 'info' | 'warning' | 'error';
    details: string;
    repairedSceneIds?: string[];
  }>;
  unrepairableWarnings: string[];
  ffprobe16x9?: { width: number; height: number; durationSec: number; videoCodec: string; audioCodec: string; nbFrames: number } | null;
  ffprobe9x16?: { width: number; height: number; durationSec: number; videoCodec: string; audioCodec: string; nbFrames: number } | null;
  audioStats?: { peakLevel: number; rmsDb: number; clippingDetected: boolean };
}

export interface AutonomousProductionRun {
  id: string;
  projectId: string | null;
  title: string;
  inputMode: 'title' | 'idea' | 'complete_story' | 'prompt';
  productionMode: 'full_auto' | 'pro_control';
  userPrompt: string;
  storyInput: string;
  preferredLanguage: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '16:9' | '9:16' | 'both';
  qualityPreset: '1080p' | '720p' | 'preview_480p';
  exportFormatPreset?: VideoExportPresetId;
  targetDurationSec: number;
  animationStyle: string;
  watermark?: BrandWatermarkConfig;
  status: 'running' | 'paused' | 'cancelled' | 'completed' | 'failed';
  pauseRequested: boolean;
  cancelRequested: boolean;
  currentStage: AutoStageId;
  currentAgent: DirectorAgentId;
  currentTask: string;
  progressPct: number;
  etaSeconds: number;
  stages: Array<{
    id: AutoStageId;
    label: string;
    agent: DirectorAgentId;
    agentName: string;
    status: 'pending' | 'running' | 'completed' | 'paused' | 'failed' | 'skipped';
    summary: string;
    startedAt?: string;
    completedAt?: string;
  }>;
  creativeStrategy: {
    targetAudience: string;
    visualDirection: string;
    storyClassification: 'complete_script' | 'short_idea' | 'needs_rewrite';
    moralLesson: string;
    animationStyle: string;
    characterConsistencyRules: string[];
  };
  characterProfiles: AutoCharacterProfile[];
  assetManifest: AutoAssetManifestEntry[];
  sceneDirectives: DirectorSceneDirective[];
  qcReport: AutoQCReport | null;
  deliverables: {
    video16x9Url?: string;
    video9x16Url?: string;
    srtUrl?: string;
    scriptJsonUrl?: string;
    dialogueSheetUrl?: string;
    storyboardJsonUrl?: string;
    productionReportUrl?: string;
    assetManifestUrl?: string;
  };
  agentLogs: Array<{
    timestamp: string;
    agent: string;
    stage: string;
    level: 'info' | 'warn' | 'repair' | 'error';
    message: string;
  }>;
  referenceId?: string | null;
  referenceBrief?: OriginalAdaptationBrief | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

// ============================================================
// MODULE 1: AUTOMATIC HARDWARE DETECTION & SYSTEM AUDIT
// ============================================================

export type MachineTier = 'entry_level' | 'intermediate' | 'advanced' | 'professional';

export interface DetectedStorageDriveAudit {
  mount: string;
  label: string;
  mediaType: 'SSD' | 'HDD' | 'Virtual/Container' | 'Unknown';
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  freeGb: number;
  totalGb: number;
  recommendedRole: string;
  protected: boolean;
}

export interface DetectedAiRuntimeInfo {
  id: string;
  name: string;
  category: 'llm_runtime' | 'image_diffusion' | 'ml_framework' | 'audio_speech' | 'media_3d' | 'dev_tool';
  detected: boolean;
  version: string | null;
  executableOrPath: string | null;
  serviceOnline: boolean;
  notes: string;
}

export interface HardwareBenchmarkResult {
  id: string;
  ranAt: string;
  safeMode: true;
  durationMs: number;
  cpuSingleThreadOpsPerSec: number;
  cpuMultiThreadScore: number;
  ramBandwidthEstimateMbSec: number;
  diskTempWriteMbSec: number;
  smallInferenceLatencyMs: number | null;
  inferenceEngineTested: string;
  ffmpegFrameEncodeMs: number | null;
  systemStableAfterTest: boolean;
  notes: string;
}

export interface HardwareAuditReport {
  id: string;
  auditedAt: string;
  machineTier: MachineTier;
  machineTierLabel: string;
  tierReasoning: string;
  cpu: {
    manufacturer: string;
    model: string;
    physicalCores: number;
    logicalThreads: number;
    clockMhz: number;
    instructionSets: string[];
    capabilities: string[];
    utilizationPct: number | null;
  };
  gpu: {
    detected: boolean;
    manufacturer: string;
    model: string;
    dedicatedVramMb: number | null;
    sharedGpuMemoryMb: number | null;
    availableVramMb: number | null;
    cudaSupported: boolean;
    cudaVersion: string | null;
    computeCapability: string | null;
    directMlSupported: boolean;
    tensorAcceleration: boolean;
    driverVersion: string | null;
    compatibilityNote: string;
  };
  ram: {
    totalMb: number;
    availableMb: number;
    usedMb: number;
    speedMhz: number | null;
    pressureLevel: 'low' | 'moderate' | 'high';
  };
  storage: {
    drives: DetectedStorageDriveAudit[];
    recommendedInstallRoot: string;
    recommendedModelsDir: string;
    protectedPaths: string[];
  };
  os: {
    platform: string;
    distroOrEdition: string;
    release: string;
    build: string;
    architecture: string;
    pythonVersions: string[];
    pythonEnvironments: string[];
    devTools: string[];
  };
  aiEnvironment: DetectedAiRuntimeInfo[];
  bottlenecks: string[];
  limitations: string[];
  recommendedConfiguration: {
    profile: ResourceProfileId;
    maxConcurrentGpuJobs: number;
    maxRecommendedParamB: string;
    recommendedQuantization: string;
    recommendedVideoResolution: '1080p' | '720p' | '480p';
    cpuThreadsForInference: number;
    notes: string[];
  };
  supportedWorkloads: string[];
  unsupportedWorkloads: string[];
  latestBenchmark: HardwareBenchmarkResult | null;
}

// ============================================================
// MODULES 2 & 3: INTELLIGENT MODEL DISCOVERY & COMPATIBILITY
// ============================================================

export type ModelTaskDomain =
  | 'ai_brain'
  | 'story_script'
  | 'image_generation'
  | 'video_generation'
  | 'voice_audio'
  | 'animation_lipsync';

export type ExecutionPlacement =
  | 'full_gpu'
  | 'hybrid_gpu_cpu'
  | 'cpu_only'
  | 'free_cloud'
  | 'not_supported';

export type ModelRankTag =
  | 'best_performance'
  | 'best_low_resource'
  | 'best_quality'
  | 'best_nepali'
  | 'best_offline'
  | 'best_free_cloud';

export interface AdaptiveInferenceConfig {
  profileId: ResourceProfileId;
  batchSize: number;
  resolution: string;
  frameCount: number;
  precision: 'fp16' | 'bf16' | 'int8' | 'q4_k_m' | 'fp32';
  quantization: string;
  gpuMemoryLimitMb: number;
  cpuThreads: number;
  gpuOffloadLayers: number;
  cacheMode: 'memory_pinned' | 'streaming_unload' | 'disk_swap';
  unloadAfterTask: boolean;
}

export interface DiscoveredModelEntry {
  id: string;
  name: string;
  version: string;
  repositorySource: 'Hugging Face' | 'GitHub' | 'Ollama Library' | 'Civitai' | 'Official Repo';
  officialUrl: string;
  taskDomain: ModelTaskDomain;
  subTask: string;
  architecture: string;
  parameterCount: string;
  quantizationOptions: string[];
  recommendedQuantization: string;
  requiredVramMb: number;
  requiredRamMb: number;
  diskStorageMb: number;
  cpuCompatible: boolean;
  gpuCompatible: boolean;
  cudaRequired: boolean;
  pythonRequirement: string;
  dependencies: string[];
  license: string;
  commercialAllowed: boolean;
  maintenanceStatus: 'active' | 'stable' | 'community';
  knownLimitations: string;
  performanceEvidence: string;
  nepaliSupportScore: number; // 0-100
  offlineCapable: boolean;
  freeCloudAvailable: boolean;
  freeCloudProvider?: string;
  tags: string[];
  installed: boolean;
  enabled: boolean;
  localModelId?: string;
}

export interface ModelCompatibilityAnalysis {
  model: DiscoveredModelEntry;
  placement: ExecutionPlacement;
  placementLabel: string;
  compatibilityScore: number; // 0-100
  canRunLocally: boolean;
  requiresApprovalForLargeDownload: boolean;
  estimatedVramMb: number;
  estimatedRamMb: number;
  expectedSpeedRange: string;
  limitationReason: string | null;
  alternatives: Array<{
    type: 'smaller_model' | 'quantized' | 'cpu_offload' | 'reduced_resolution' | 'short_clip' | 'free_cloud';
    suggestion: string;
  }>;
  rankBadges: ModelRankTag[];
  adaptiveConfig: AdaptiveInferenceConfig;
}

export interface ModelBenchmarkResult {
  id: string;
  modelId: string;
  modelName: string;
  taskDomain: ModelTaskDomain;
  testedAt: string;
  executionMode: ExecutionPlacement;
  measuredLiveRuntime: boolean;
  latencyMs: number;
  estimatedTokensOrFramesPerSec: number;
  peakRamMb: number;
  peakVramMb: number | null;
  status: 'passed' | 'degraded' | 'unsupported';
  notes: string;
}

export interface PreFlightResourceCheck {
  checkedAt: string;
  taskTitle: string;
  profileId: ResourceProfileId;
  canCompleteSafely: boolean;
  riskLevel: 'safe' | 'caution' | 'exceeds_capacity';
  estimatedVramMb: number;
  availableVramMb: number;
  estimatedRamMb: number;
  availableRamMb: number;
  estimatedDiskMb: number;
  freeDiskMb: number;
  adaptiveConfig: AdaptiveInferenceConfig;
  recommendations: string[];
}

// ============================================================
// MODULES 4, 5, 6: VIDEO REFERENCE STUDIOS & LIBRARY
// ============================================================

export type ReferencePlatform = 'youtube' | 'tiktok' | 'local_upload';

export interface ReferenceSceneTimestamp {
  id: string;
  startSec: number;
  endSec: number;
  label: string;
  visualNotes: string;
  cameraNotes: string;
}

export interface VideoReferenceAnalysis {
  visualStyle: string;
  characterDesign: string;
  characterMovement: string;
  sceneComposition: string;
  cameraAngles: string;
  cameraTransitions: string;
  lighting: string;
  backgrounds: string;
  dialoguePacing: string;
  animationTechniques: string;
  soundDesign: string;
  sceneChangesDetected: number;
  facialExpressionNotes: string;
  trendOrFormatNotes?: string;
  suggestedCreativeHooks: string[];
}

export interface OriginalAdaptationBrief {
  generatedAt: string;
  projectTitle: string;
  targetLanguage: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '9:16' | '16:9' | 'both';
  originalCharacters: Array<{ name: string; role: string; visualTraits: string; personality: string }>;
  storyPremise: string;
  scriptBeats: Array<{ sceneNumber: number; setting: string; action: string; dialogue: string; camera: string }>;
  cameraDirections: string[];
  animationInstructions: string[];
  soundDesignPlan: string;
  copyrightSafetyNote: string;
}

export interface VideoReferenceRecord {
  id: string;
  platform: ReferencePlatform;
  title: string;
  creator: string;
  sourceUrl: string;
  thumbnailUrl: string | null;
  durationSec: number | null;
  accessMode: 'official_oembed_captions' | 'metadata_only_fallback' | 'authorized_local_upload';
  accessNotice: string;
  captionsOrTranscript: string;
  hashtags: string[];
  selectedTimestamps: ReferenceSceneTimestamp[];
  analysis: VideoReferenceAnalysis;
  adaptationBrief: OriginalAdaptationBrief | null;
  userNotes: string;
  tags: string[];
  collection: string;
  favorite: boolean;
  localUploadPath: string | null;
  frameSamplesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReferenceComparisonResult {
  references: VideoReferenceRecord[];
  sharedStrengths: string[];
  pacingComparison: Array<{ id: string; title: string; platform: ReferencePlatform; pacing: string; camera: string }>;
  recommendedSynthesis: string;
}

// ============================================================
// MODULE 7: GITHUB SKILLS & INTEGRATED TOOLS REGISTRY
// ============================================================

export type SkillClassification =
  | 'reusable_skill'
  | 'python_package'
  | 'api_integration'
  | 'standalone_app'
  | 'mcp_server'
  | 'agent_tool'
  | 'workflow_template'
  | 'model_repo'
  | 'reference_impl';

export type SecurityVerdict = 'safe' | 'caution' | 'flagged';

export interface GitHubRepoInspection {
  repoFullName: string;
  repoUrl: string;
  description: string;
  stars: number;
  forks: number;
  defaultBranch: string;
  updatedAt: string;
  license: string;
  commercialFriendly: boolean;
  activeMaintenance: boolean;
  category: string;
  classification: SkillClassification;
  readmeExcerpt: string;
  keyFiles: string[];
  dependencies: string[];
  systemDependencies: string[];
  windows11Compatible: boolean;
  hardwareFit: HardwareCompatibility;
  estimatedRamMb: number;
  estimatedVramMb: number;
  securityVerdict: SecurityVerdict;
  securityFindings: string[];
  installSteps: string[];
  availableFunctions: string[];
  liveFetched: boolean;
}

export interface IntegratedSkillEntry {
  skillId: string;
  name: string;
  description: string;
  repoFullName: string;
  repoUrl: string;
  license: string;
  version: string;
  category: string;
  classification: SkillClassification;
  dependencies: string[];
  systemDependencies: string[];
  installStatus: 'discovered' | 'staged' | 'installed' | 'disabled' | 'rolled_back' | 'failed';
  compatibilityStatus: HardwareCompatibility;
  availableFunctions: string[];
  enabled: boolean;
  securityVerdict: SecurityVerdict;
  securityFindings: string[];
  testStatus: 'untested' | 'passed' | 'failed';
  testSummary: string;
  isolatedPath: string | null;
  backupRef: string | null;
  installedAt: string | null;
  updatedAt: string;
}

export interface InstallAuditEvent {
  id: string;
  targetType: 'skill' | 'model' | 'runtime' | 'app';
  targetId: string;
  targetName: string;
  action: 'inspect' | 'stage' | 'install' | 'test' | 'enable' | 'disable' | 'rollback' | 'remove';
  approvedByUser: boolean;
  status: 'success' | 'blocked' | 'failed';
  backupRef: string | null;
  rollbackAvailable: boolean;
  details: string;
  timestamp: string;
}




