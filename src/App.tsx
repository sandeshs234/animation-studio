import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  Bell,
  BookOpen,
  Bot,
  Boxes,
  Brain,
  Clapperboard,
  Cpu,
  Download,
  Film,
  FolderClock,
  FolderKanban,
  GitBranch,
  HardDrive,
  HelpCircle,
  Home,
  Image,
  Layers,
  LayoutGrid,
  ListChecks,
  Lock,
  Mic,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Puzzle,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Subtitles,
  Sun,
  Trees,
  UserCheck,
  Users,
  Wand2,
  Workflow,
} from 'lucide-react';
import {
  AIProvider,
  AppCatalogItem,
  AssetRecord,
  AuditLogEntry,
  AutonomousProductionRun,
  BackupRecord,
  BackupRestoreResult,
  BrainMemoryItem,
  CharacterRig,
  DownloadJob,
  EnvironmentPreset,
  HardwareTelemetry,
  IntegrationItem,
  ModelCategory,
  ModelItem,
  NavSectionId,
  NotificationItem,
  ProductionTemplate,
  ProjectRevision,
  ReleaseArtifact,
  ResourceProfileId,
  RuntimeItem,
  SoundEffectItem,
  StorageSummary,
  StudioProject,
  TaskQueueJob,
  TaskRoutingRule,
  UpdateCheckReport,
  VersionHistoryEntry,
  VideoExportPresetId,
  VoiceProfile,
  WorkflowRunResult,
  WorkflowTemplate,
  WorkstationSettings,
} from './types/workstation';
import {
  Bookmark,
  Box,
  Cloud,
  Gamepad2,
  Gauge,
  MapPin,
  Trophy,
  Video,
  Wrench,
} from 'lucide-react';
import { apiRequest, formatBytes, formatMb } from './lib/api';
import { FirstRunWizard } from './components/FirstRunWizard';
import { HomeDashboard } from './components/HomeDashboard';
import { AppMarketplace } from './components/AppMarketplace';
import { ModelLibrary } from './components/ModelLibrary';
import { AIBrainView } from './components/AIBrainView';
import { AssetDiscoveryView } from './components/AssetDiscoveryView';
import { StudioTabId, VideoStudioView } from './components/VideoStudioView';
import { AutoBuilderView } from './components/AutoBuilderView';
import { AnimationWorkspaceView, VoiceAudioStudioView } from './components/AnimationVoiceViews';
import {
  DownloadsView,
  GitHubExplorerView,
  PluginsSkillsView,
  ProjectsView,
  TaskQueueView,
  WorkflowsBuilderView,
} from './components/OperationsViews';
import {
  BackupRestoreView,
  HelpDiagnosticsView,
  IntegrationManagerView,
  ResourceMonitorView,
  SettingsView,
  UpdatesRollbackView,
} from './components/InfrastructureViews';
import {
  BackgroundPropLibraryView,
  CharacterLibraryView,
  NotificationsCentreView,
  ProductionTemplatesView,
  ProjectHistoryVersionsView,
  RuntimeAndEngineView,
  SecurityPermissionsView,
  StorageManagerView,
} from './components/UnifiedModulesViews';
import { HardwareIntelligenceView } from './components/HardwareIntelligenceView';
import { ModelIntelligenceView } from './components/ModelIntelligenceView';
import { VideoReferenceViews } from './components/VideoReferenceViews';
import { GitHubSkillsViews } from './components/GitHubSkillsViews';
import { GeminiSuiteView } from './components/GeminiSuiteView';
import { EditableLayersAndWorldsView } from './components/EditableLayersAndWorldsView';
import { MapsScoutView } from './components/MapsScoutView';
import { ThreeStageView } from './components/ThreeStageView';
import { CartoonArcadeGameView } from './components/CartoonArcadeGameView';
import { CloudSyncView } from './components/CloudSyncView';

interface BootstrapPayload {
  settings: WorkstationSettings;
  telemetry: HardwareTelemetry;
  telemetryHistory: Array<{ timestamp: string; cpuPct: number; ramUsedMb: number; vramUsedMb: number | null }>;
  apps: AppCatalogItem[];
  models: ModelItem[];
  providers: AIProvider[];
  routingRules: TaskRoutingRule[];
  downloads: DownloadJob[];
  tasks: TaskQueueJob[];
  runtimes: RuntimeItem[];
  integrations: IntegrationItem[];
  workflows: WorkflowTemplate[];
  characters: CharacterRig[];
  voices: VoiceProfile[];
  assets: AssetRecord[];
  environments: EnvironmentPreset[];
  soundLibrary: SoundEffectItem[];
  brainMemory: BrainMemoryItem[];
  projects: StudioProject[];
  templates: ProductionTemplate[];
  revisions: ProjectRevision[];
  storageSummary: StorageSummary;
  backups: BackupRecord[];
  versionHistory: VersionHistoryEntry[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  releaseArtifacts: ReleaseArtifact[];
  autonomousRuns?: AutonomousProductionRun[];
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: NavSectionId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: 'WORKSTATION',
    items: [
      { id: 'home', label: 'Home Dashboard', icon: Home },
      { id: 'ai-brain', label: 'AI Brain', icon: Brain },
      { id: 'gemini-studio', label: 'Gemini Multimodal Lab', icon: Sparkles },
      { id: 'brain-status', label: 'AI Brain Integration Status', icon: Sparkles },
      { id: 'hardware-audit', label: 'Hardware Intelligence', icon: Cpu },
      { id: 'applications', label: 'AI Applications', icon: Store },
      { id: 'models', label: 'AI Models', icon: Layers },
      { id: 'model-compatibility', label: 'Model Compatibility', icon: Gauge },
      { id: 'model-benchmarking', label: 'Model Benchmarking', icon: Activity },
      { id: 'downloads', label: 'Downloads', icon: Download },
      { id: 'task-queue', label: 'Task Queue', icon: ListChecks },
      { id: 'resource-monitor', label: 'Resource Monitor', icon: Activity },
      { id: 'runtimes', label: 'Runtime and Engine Manager', icon: Boxes },
      { id: 'plugins-skills', label: 'Plugins and Skills', icon: Puzzle },
      { id: 'github-explorer', label: 'GitHub Skills Explorer', icon: GitBranch },
      { id: 'integrated-tools', label: 'Integrated Tools Manager', icon: Wrench },
    ],
  },
  {
    title: 'CREATIVE PRODUCTION',
    items: [
      { id: 'auto-builder', label: 'Auto Builder · AI Director', icon: Bot },
      { id: 'live-worlds-svg', label: 'SVG Layers & Genie Worlds', icon: Gamepad2 },
      { id: 'three-stage', label: '3D Stage Pre-Viz', icon: Box },
      { id: 'maps-scout', label: 'Location Scout (Maps)', icon: MapPin },
      { id: 'cartoon-arcade', label: 'Studio Arcade Mini-Game', icon: Trophy },
      { id: 'youtube-studio', label: 'YouTube Reference Studio', icon: Video },
      { id: 'tiktok-studio', label: 'TikTok Reference Studio', icon: Film },
      { id: 'reference-library', label: 'Reference Library', icon: Bookmark },
      { id: 'video-studio', label: 'Video Production Studio', icon: Clapperboard },
      { id: 'story-editor', label: 'Story and Script Editor', icon: BookOpen },
      { id: 'storyboard-director', label: 'Storyboard and AI Director', icon: LayoutGrid },
      { id: 'character-factory', label: 'Character Factory', icon: Wand2 },
      { id: 'character-library', label: 'Character Library', icon: Users },
      { id: 'assets', label: 'Vector Asset Finder', icon: Image },
      { id: 'background-prop-library', label: 'Background and Prop Library', icon: Trees },
      { id: 'animation', label: 'Animation Workspace', icon: UserCheck },
      { id: 'voice-audio', label: 'Voice and Audio Studio', icon: Mic },
      { id: 'video-editor', label: 'Integrated Video Editor', icon: Scissors },
      { id: 'subtitles', label: 'Subtitles and Translation', icon: Subtitles },
      { id: 'quality-control', label: 'Production Quality Control', icon: ShieldCheck },
    ],
  },
  {
    title: 'PROJECT AND WORKFLOW MANAGEMENT',
    items: [
      { id: 'projects', label: 'Projects', icon: FolderKanban },
      { id: 'cloud-sync', label: 'Cloud Sync & SQL Database', icon: Cloud },
      { id: 'workflows', label: 'Workflow Builder', icon: Workflow },
      { id: 'templates', label: 'Production Templates', icon: Sparkles },
      { id: 'project-versions', label: 'Project History and Versions', icon: FolderClock },
      { id: 'backups', label: 'Backup and Restore', icon: Archive },
      { id: 'storage', label: 'Storage Manager', icon: HardDrive },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'security', label: 'Security and Permissions', icon: Lock },
      { id: 'updates', label: 'Updates', icon: RefreshCw },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'help', label: 'Help and Diagnostics', icon: HelpCircle },
    ],
  },
];

const STUDIO_NAV_TO_TAB: Partial<Record<NavSectionId, StudioTabId>> = {
  'video-studio': 'stage',
  'story-editor': 'story',
  'storyboard-director': 'storyboard',
  'video-editor': 'editor',
  subtitles: 'post',
  'quality-control': 'qc',
};

export default function App() {
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavSectionId>('home');
  const [focusAppId, setFocusAppId] = useState<string | null>(null);
  const [focusCharId, setFocusCharId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [showFirstRun, setShowFirstRun] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState<boolean>(
    () => Boolean(typeof window !== 'undefined' && window.__gmpQuotaExceeded)
  );

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const payload = await apiRequest<BootstrapPayload>('/api/bootstrap');
      setData(payload);
      setActiveProjectId((prev) =>
        prev && payload.projects.some((p) => p.id === prev) ? prev : payload.projects[0]?.id || null
      );
      if (!payload.settings.firstRunCompleted) {
        setShowFirstRun(true);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach workstation backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!data?.settings) return;
    const html = document.documentElement;
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const useDark =
      data.settings.theme === 'dark' || (data.settings.theme === 'system' && prefersDark);
    html.classList.toggle('dark', useDark);
    html.setAttribute('data-accent', data.settings.accent || 'cyan');
  }, [data?.settings]);

  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const res = await apiRequest<{
          telemetry: HardwareTelemetry;
          history: BootstrapPayload['telemetryHistory'];
        }>('/api/telemetry');
        setData((prev) =>
          prev ? { ...prev, telemetry: res.telemetry, telemetryHistory: res.history } : prev
        );
      } catch {
        // Ignore transient background poll errors
      }
    }, 8000);
    return () => clearInterval(id);
  }, []);

  const unreadNotifs = useMemo(
    () => data?.notifications.filter((n) => !n.read).length || 0,
    [data?.notifications]
  );

  const activeDownloadsCount = useMemo(
    () => data?.downloads.filter((d) => d.status === 'downloading' || d.status === 'queued').length || 0,
    [data?.downloads]
  );

  const activeProject = useMemo(
    () => data?.projects.find((p) => p.id === activeProjectId) || data?.projects[0] || null,
    [data?.projects, activeProjectId]
  );

  const navigate = (section: NavSectionId, focusId?: string) => {
    setActiveNav(section);
    setFocusAppId(focusId || null);
    setShowNotifs(false);
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalQuery.trim().toLowerCase();
    if (!q || !data) return;
    const appMatch = data.apps.find((a) => a.name.toLowerCase().includes(q));
    if (appMatch) {
      navigate('applications', appMatch.id);
      return;
    }
    const modelMatch = data.models.find((m) => m.name.toLowerCase().includes(q));
    if (modelMatch) {
      navigate('models');
      return;
    }
    const charMatch = data.characters.find((c) => c.name.toLowerCase().includes(q));
    if (charMatch) {
      setFocusCharId(charMatch.id);
      navigate('character-factory');
      return;
    }
    const assetMatch = data.assets.find((a) => a.title.toLowerCase().includes(q));
    if (assetMatch) {
      navigate('assets');
      return;
    }
    navigate('github-explorer');
  };

  if (loading && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#111317] text-slate-200">
        <div className="text-center space-y-2">
          <div className="text-sm font-semibold">Starting AI Workstation Hub...</div>
          <div className="text-xs text-slate-500">Connecting to localhost backend &amp; SQLite registry</div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#111317] text-slate-200 p-6">
        <div className="max-w-md rounded-xl border border-rose-500/40 bg-[#181B22] p-6 space-y-3">
          <h2 className="text-base font-semibold text-rose-400">Workstation Backend Unreachable</h2>
          <p className="text-xs text-slate-400">{error || 'Unable to initialize workstation state.'}</p>
          <button
            onClick={refreshAll}
            className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  const { settings, telemetry } = data;
  const installedCount = data.apps.filter((a) => a.status === 'installed').length;
  const runningJobs = data.tasks.filter((t) => t.status === 'running' || t.status === 'queued').length;
  const currentTitle =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeNav)?.label || 'Home Dashboard';
  const portableZip = data.releaseArtifacts.find((r) => r.filename === 'Local-AI-Workstation-Portable.zip');
  const oneClickInstaller = data.releaseArtifacts.find((r) => r.filename === 'Local-AI-Workstation-Setup.cmd');
  const studioForcedTab = STUDIO_NAV_TO_TAB[activeNav];

  return (
    <div className="min-h-screen h-screen flex bg-[#F8FAFC] dark:bg-[#111317] text-slate-900 dark:text-slate-100 overflow-hidden">
      {showFirstRun && (
        <FirstRunWizard
          telemetry={telemetry}
          apps={data.apps}
          onComplete={async (approvedIds) => {
            await apiRequest('/api/first-run/complete', {
              method: 'POST',
              body: JSON.stringify({ approvedAppIds: approvedIds }),
            });
            setShowFirstRun(false);
            await refreshAll();
          }}
          onSkip={async () => {
            await apiRequest('/api/first-run/complete', {
              method: 'POST',
              body: JSON.stringify({ approvedAppIds: [] }),
            });
            setShowFirstRun(false);
            await refreshAll();
          }}
        />
      )}

      {/* LEFT SIDEBAR: ONE UNIFIED WORKSTATION NAVIGATION */}
      <aside className="w-[264px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] flex flex-col">
        <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg ws-accent-bg text-slate-950 flex items-center justify-center font-bold text-sm shrink-0">
              <Clapperboard className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">AI Workstation Hub</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {settings.offlineMode ? 'Offline Mode' : telemetry.networkOnline ? 'Unified Studio · Localhost' : 'Network Offline'}
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 dark:text-slate-500">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        settings.density === 'compact' ? 'py-1' : 'py-1.5'
                      } ${
                        active
                          ? 'ws-accent-soft ws-accent-text font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1C2029] hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] text-[11px] space-y-1.5">
          <div className="flex items-center justify-between font-medium">
            <span className="truncate">{telemetry.targetProfile.gpu}</span>
            <span className="font-mono tabular-nums text-slate-500">4GB</span>
          </div>
          <div className="flex items-center justify-between text-slate-500 font-mono tabular-nums">
            <span>{installedCount} apps · {runningJobs} jobs</span>
            <button onClick={() => navigate('settings')} className="ws-accent-text hover:underline">
              Settings
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN WORKSPACE COLUMN */}
      <div className="flex-1 flex flex-col min-w-0">
        {gmpQuotaExceeded && (
          <div className="sticky top-0 z-50 bg-amber-500 text-slate-950 px-4 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2 border-b border-amber-600">
            <span>
              Demo Google Maps API quota or authorization limit reached. Switch to your own key in AI Studio Secrets (<code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code>) or manage{' '}
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold"
              >
                Google Cloud Credentials
              </a>
              .
            </span>
            <button
              onClick={() => setGmpQuotaExceeded(false)}
              className="px-2 py-0.5 rounded bg-slate-950/15 hover:bg-slate-950/25 font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}
        {/* TOP BAR WITH GLOBAL PROJECT SELECTOR */}
        <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-sm font-semibold whitespace-nowrap truncate">{currentTitle}</h1>
            {data.projects.length > 0 && (
              <select
                value={activeProject?.id || ''}
                onChange={(e) => setActiveProjectId(e.target.value)}
                aria-label="Active Production Project"
                className="hidden lg:block max-w-[220px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] truncate"
              >
                {data.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    Project: {p.title}
                  </option>
                ))}
              </select>
            )}
            <form onSubmit={handleGlobalSearchSubmit} className="relative hidden md:block w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search apps, models, chars..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] focus:outline-none focus:border-cyan-500"
              />
            </form>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {oneClickInstaller && (
              <a
                href={oneClickInstaller.downloadUrl}
                download={oneClickInstaller.filename}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950 whitespace-nowrap"
                title="Download 1-Click Windows 10/11 Setup (.cmd)"
              >
                <Download className="w-3.5 h-3.5" /> 1-Click PC Setup
              </a>
            )}
            {portableZip && (
              <a
                href={portableZip.downloadUrl}
                download={portableZip.filename}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                  oneClickInstaller
                    ? 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]'
                    : 'ws-accent-bg text-slate-950'
                }`}
              >
                <Download className="w-3.5 h-3.5" /> Portable ZIP
              </a>
            )}

            <button
              onClick={() => navigate('downloads')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
              title="Download Activity"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">{activeDownloadsCount}</span>
            </button>

            <div className="relative">
              <button
                onClick={() => setShowNotifs((s) => !s)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                title="Notifications"
              >
                <Bell className="w-3.5 h-3.5" />
                {unreadNotifs > 0 && <span className="font-mono tabular-nums ws-accent-text">{unreadNotifs}</span>}
              </button>

              {showNotifs && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-semibold">Notification Centre</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          await apiRequest('/api/notifications/read-all', { method: 'POST' });
                          await refreshAll();
                        }}
                        className="ws-accent-text hover:underline"
                      >
                        Mark all read
                      </button>
                      <button onClick={() => navigate('notifications')} className="text-slate-400 hover:underline">
                        View All
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                    {data.notifications.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => navigate(n.targetSection)}
                        className="w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-[#1F242D] text-xs"
                      >
                        <div className="font-medium">{n.title}</div>
                        <div className="text-slate-500 mt-0.5">{n.message}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={async () => {
                const next = settings.theme === 'dark' ? 'light' : 'dark';
                await apiRequest('/api/settings', { method: 'PUT', body: JSON.stringify({ theme: next }) });
                await refreshAll();
              }}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
              title="Toggle Dark / Light Theme"
            >
              {settings.theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={() => setRightPanelOpen((o) => !o)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
              title="Toggle Context Inspector"
            >
              {rightPanelOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
            </button>
          </div>
        </header>

        {/* CENTER + RIGHT CONTEXT PANEL */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <main className={`flex-1 overflow-y-auto ${settings.density === 'compact' ? 'p-4' : 'p-6'}`}>
            {activeNav === 'home' && (
              <HomeDashboard
                settings={settings}
                telemetry={telemetry}
                apps={data.apps}
                models={data.models}
                tasks={data.tasks}
                downloads={data.downloads}
                projects={data.projects}
                auditLogs={data.auditLogs}
                releaseArtifacts={data.releaseArtifacts}
                onNavigate={navigate}
                onRunAudit={() => setShowFirstRun(true)}
              />
            )}

            {activeNav === 'applications' && (
              <AppMarketplace
                apps={data.apps}
                initialSelectedId={focusAppId}
                onInstall={async (id) => {
                  await apiRequest(`/api/apps/${id}/install`, { method: 'POST' });
                  await refreshAll();
                }}
                onRepair={async (id) => {
                  await apiRequest(`/api/apps/${id}/repair`, { method: 'POST' });
                  await refreshAll();
                }}
                onRollback={async (id) => {
                  await apiRequest(`/api/apps/${id}/rollback`, { method: 'POST' });
                  await refreshAll();
                }}
                onUninstall={async (id) => {
                  await apiRequest(`/api/apps/${id}/uninstall`, { method: 'POST' });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'models' && (
              <ModelLibrary
                models={data.models}
                modelsDir={settings.modelsDir}
                offlineMode={settings.offlineMode}
                onRefresh={refreshAll}
                onDownload={async (id, force) => {
                  await apiRequest(`/api/models/${id}/download`, {
                    method: 'POST',
                    body: JSON.stringify({ force }),
                  });
                  await refreshAll();
                }}
                onVerify={async (id) => {
                  await apiRequest(`/api/models/${id}/verify`, { method: 'POST' });
                  await refreshAll();
                }}
                onImport={async (payload: {
                  name: string;
                  category: ModelCategory;
                  filePath: string;
                  sizeMb: number;
                  engine: string;
                }) => {
                  await apiRequest('/api/models/import', {
                    method: 'POST',
                    body: JSON.stringify(payload),
                  });
                  await refreshAll();
                }}
                onRemove={async (id) => {
                  await apiRequest(`/api/models/${id}`, { method: 'DELETE' });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'hardware-audit' && (
              <HardwareIntelligenceView
                activeProfile={(settings.resourceProfile || 'balanced') as ResourceProfileId}
                onProfileChange={async (profileId) => {
                  await apiRequest('/api/settings/resource-profile', {
                    method: 'PUT',
                    body: JSON.stringify({ profileId }),
                  });
                  await refreshAll();
                }}
              />
            )}

            {(activeNav === 'model-compatibility' || activeNav === 'model-benchmarking') && (
              <ModelIntelligenceView
                initialTab={activeNav === 'model-benchmarking' ? 'benchmarking' : 'compatibility'}
                activeProfile={(settings.resourceProfile || 'balanced') as ResourceProfileId}
                onRefreshWorkstation={refreshAll}
              />
            )}

            {(activeNav === 'youtube-studio' ||
              activeNav === 'tiktok-studio' ||
              activeNav === 'reference-library') && (
              <VideoReferenceViews
                mode={
                  activeNav === 'youtube-studio'
                    ? 'youtube'
                    : activeNav === 'tiktok-studio'
                      ? 'tiktok'
                      : 'library'
                }
                onProjectCreated={async (projectId, openAuto) => {
                  setActiveProjectId(projectId);
                  await refreshAll();
                  navigate(openAuto ? 'auto-builder' : 'video-studio');
                }}
              />
            )}

            {(activeNav === 'ai-brain' || activeNav === 'brain-status') && (
              <AIBrainView
                providers={data.providers}
                routingRules={data.routingRules}
                brainMemory={data.brainMemory}
                offlineMode={settings.offlineMode}
                onSaveProvider={async (id, patch) => {
                  await apiRequest(`/api/providers/${id}`, {
                    method: 'PUT',
                    body: JSON.stringify(patch),
                  });
                  await refreshAll();
                }}
                onTestProvider={async (id) => {
                  const res = await apiRequest<{
                    result: { ok: boolean; error: string | null; models: string[]; latencyMs: number };
                  }>(`/api/providers/${id}/test`, { method: 'POST' });
                  await refreshAll();
                  return res.result;
                }}
                onUpdateRouting={async (rule) => {
                  await apiRequest(`/api/routing/${rule.taskRole}`, {
                    method: 'PUT',
                    body: JSON.stringify(rule),
                  });
                  await refreshAll();
                }}
                onRefresh={refreshAll}
              />
            )}

            {activeNav === 'assets' && (
              <AssetDiscoveryView
                assets={data.assets}
                offlineMode={settings.offlineMode}
                onRefresh={refreshAll}
                onPromoteToCharacter={async (assetId) => {
                  const res = await apiRequest<{ character: CharacterRig }>(
                    `/api/assets/${assetId}/promote-character`,
                    { method: 'POST' }
                  );
                  await refreshAll();
                  setFocusCharId(res.character.id);
                  navigate('character-factory');
                }}
              />
            )}

            {activeNav === 'background-prop-library' && (
              <BackgroundPropLibraryView
                environments={data.environments}
                assets={data.assets}
                activeProject={activeProject}
                offlineMode={settings.offlineMode}
                onRefresh={refreshAll}
                onApplyEnvironment={async (env) => {
                  if (!activeProject) return;
                  const nextScenes = activeProject.scenes.map((sc, i) =>
                    i === 0
                      ? {
                          ...sc,
                          background: env.name,
                          location: env.name,
                          timeOfDay: env.timeOfDay,
                          props: env.props,
                          lighting: `${env.timeOfDay} ${env.weather} (${env.season})`,
                        }
                      : sc
                  );
                  await apiRequest(`/api/studio/projects/${activeProject.id}`, {
                    method: 'PUT',
                    body: JSON.stringify({
                      scenes: nextScenes,
                      revisionSummary: `Applied "${env.name}" environment to Scene 1`,
                    }),
                  });
                  await refreshAll();
                }}
                onAttachAssetToProject={async (asset) => {
                  if (!activeProject) return;
                  const nextAssets = Array.from(new Set([...activeProject.assetIds, asset.id]));
                  await apiRequest(`/api/studio/projects/${activeProject.id}`, {
                    method: 'PUT',
                    body: JSON.stringify({
                      assetIds: nextAssets,
                      revisionSummary: `Attached library asset "${asset.title}"`,
                    }),
                  });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'auto-builder' && (
              <AutoBuilderView
                runs={data.autonomousRuns || []}
                telemetry={telemetry}
                settings={settings}
                onRefresh={refreshAll}
                onOpenProjectInStudio={(pid) => {
                  setActiveProjectId(pid);
                  navigate('video-studio');
                }}
              />
            )}

            {studioForcedTab && (
              <VideoStudioView
                characters={data.characters}
                voices={data.voices}
                projects={data.projects}
                assets={data.assets}
                environments={data.environments}
                soundLibrary={data.soundLibrary}
                activeProjectId={activeProject?.id || null}
                defaultWatermark={settings.watermark}
                onSelectProject={(id) => setActiveProjectId(id)}
                forcedTab={studioForcedTab}
                onCreatePlan={async (payload) => {
                  const res = await apiRequest<{ project: StudioProject }>('/api/studio/plan', {
                    method: 'POST',
                    body: JSON.stringify(payload),
                  });
                  setActiveProjectId(res.project.id);
                  await refreshAll();
                  return res.project;
                }}
                onRenderMp4={async (projectId, watermark, exportFormatPreset?: VideoExportPresetId) => {
                  const res = await apiRequest<{ project: StudioProject }>(
                    `/api/studio/projects/${projectId}/render`,
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        ...(watermark ? { watermark } : {}),
                        ...(exportFormatPreset ? { exportFormatPreset } : {}),
                      }),
                    }
                  );
                  await refreshAll();
                  return res.project;
                }}
                onRefresh={refreshAll}
              />
            )}

            {(activeNav === 'character-factory' || activeNav === 'animation') && (
              <AnimationWorkspaceView
                mode={activeNav === 'character-factory' ? 'factory' : 'workspace'}
                focusCharacterId={focusCharId}
                characters={data.characters}
                voices={data.voices}
                assets={data.assets}
                activeProject={activeProject}
                onSaveCharacter={async (c) => {
                  await apiRequest('/api/characters', { method: 'POST', body: JSON.stringify(c) });
                  await refreshAll();
                }}
                onRefresh={refreshAll}
              />
            )}

            {activeNav === 'character-library' && (
              <CharacterLibraryView
                characters={data.characters}
                assets={data.assets}
                voices={data.voices}
                offlineMode={settings.offlineMode}
                activeProject={activeProject}
                onOpenFactory={(charId) => {
                  setFocusCharId(charId);
                  navigate('character-factory');
                }}
                onAssignToProject={async (charId) => {
                  if (!activeProject) return;
                  const nextChars = Array.from(new Set([...activeProject.characterIds, charId]));
                  await apiRequest(`/api/studio/projects/${activeProject.id}`, {
                    method: 'PUT',
                    body: JSON.stringify({
                      characterIds: nextChars,
                      revisionSummary: 'Added character rig to project cast',
                    }),
                  });
                  await refreshAll();
                }}
                onRefresh={refreshAll}
              />
            )}

            {activeNav === 'voice-audio' && (
              <VoiceAudioStudioView
                voices={data.voices}
                soundLibrary={data.soundLibrary}
                activeProject={activeProject}
                offlineMode={settings.offlineMode}
                onRefresh={refreshAll}
              />
            )}

            {activeNav === 'projects' && (
              <ProjectsView
                projects={data.projects}
                onOpenStudio={(id) => {
                  if (id) setActiveProjectId(id);
                  navigate('video-studio');
                }}
                onRenderProject={async (id) => {
                  await apiRequest(`/api/studio/projects/${id}/render`, { method: 'POST' });
                  await refreshAll();
                }}
                onDeleteProject={async (id) => {
                  await apiRequest(`/api/studio/projects/${id}`, { method: 'DELETE' });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'templates' && (
              <ProductionTemplatesView
                templates={data.templates}
                onUseTemplate={async (tpl) => {
                  const res = await apiRequest<{ project: StudioProject }>('/api/studio/plan', {
                    method: 'POST',
                    body: JSON.stringify({
                      title: tpl.name,
                      creationMode: 'story',
                      genre: tpl.genre,
                      moralLesson: tpl.moralLesson,
                      language: tpl.language,
                      aspectRatio: tpl.aspectRatio,
                      targetDurationSec: tpl.targetDurationSec,
                      storyInput: tpl.storyStarter,
                      characterIds: tpl.recommendedCharacters,
                    }),
                  });
                  setActiveProjectId(res.project.id);
                  await refreshAll();
                  navigate('video-studio');
                }}
              />
            )}

            {activeNav === 'project-versions' && (
              <ProjectHistoryVersionsView
                revisions={data.revisions}
                versionHistory={data.versionHistory}
                activeProjectId={activeProject?.id || null}
                onRestoreRevision={async (projectId, revisionId) => {
                  await apiRequest(`/api/studio/projects/${projectId}/restore-revision`, {
                    method: 'POST',
                    body: JSON.stringify({ revisionId }),
                  });
                  setActiveProjectId(projectId);
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'downloads' && (
              <DownloadsView
                downloads={data.downloads}
                onAction={async (id, action) => {
                  await apiRequest(`/api/downloads/${id}/action`, {
                    method: 'POST',
                    body: JSON.stringify({ action }),
                  });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'task-queue' && (
              <TaskQueueView
                tasks={data.tasks}
                serializeGpu={settings.serializeGpuJobs}
                onAction={async (id, action) => {
                  await apiRequest(`/api/tasks/${id}/action`, {
                    method: 'POST',
                    body: JSON.stringify({ action }),
                  });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'workflows' && (
              <WorkflowsBuilderView
                workflows={data.workflows}
                projects={data.projects}
                onSaveWorkflow={async (wf) => {
                  await apiRequest('/api/workflows', { method: 'POST', body: JSON.stringify(wf) });
                  await refreshAll();
                }}
                onRunWorkflow={async (id, projectId) => {
                  const res = await apiRequest<WorkflowRunResult>(`/api/workflows/${id}/run`, {
                    method: 'POST',
                    body: JSON.stringify({ projectId }),
                  });
                  await refreshAll();
                  return res;
                }}
              />
            )}

            {(activeNav === 'github-explorer' || activeNav === 'integrated-tools') && (
              <GitHubSkillsViews
                mode={activeNav === 'integrated-tools' ? 'integrated-tools' : 'explorer'}
                onRegistryChanged={refreshAll}
              />
            )}

            {activeNav === 'plugins-skills' && (
              <PluginsSkillsView
                apps={data.apps}
                onToggle={async (id) => {
                  await apiRequest(`/api/apps/${id}/toggle`, { method: 'POST' });
                  await refreshAll();
                }}
                onInstall={async (id) => {
                  await apiRequest(`/api/apps/${id}/install`, { method: 'POST' });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'runtimes' && (
              <RuntimeAndEngineView
                runtimes={data.runtimes}
                integrations={data.integrations}
                onVerifyRuntime={async (id) => {
                  await apiRequest(`/api/runtimes/${id}/verify`, { method: 'POST' });
                  await refreshAll();
                }}
                onVerifyIntegration={async (id) => {
                  await apiRequest(`/api/integrations/${id}/verify`, { method: 'POST' });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'integrations' && (
              <IntegrationManagerView
                integrations={data.integrations}
                onVerifyIntegration={async (id) => {
                  await apiRequest(`/api/integrations/${id}/verify`, { method: 'POST' });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'resource-monitor' && (
              <ResourceMonitorView
                telemetry={telemetry}
                history={data.telemetryHistory}
                onEstimate={async (payload) =>
                  apiRequest('/api/estimate-resources', {
                    method: 'POST',
                    body: JSON.stringify(payload),
                  })
                }
              />
            )}

            {activeNav === 'updates' && (
              <UpdatesRollbackView
                apps={data.apps}
                history={data.versionHistory}
                onRepair={async (id) => {
                  await apiRequest(`/api/apps/${id}/repair`, { method: 'POST' });
                  await refreshAll();
                }}
                onRollback={async (id) => {
                  await apiRequest(`/api/apps/${id}/rollback`, { method: 'POST' });
                  await refreshAll();
                }}
                onUpdate={async (id) => {
                  await apiRequest(`/api/apps/${id}/update`, { method: 'POST' });
                  await refreshAll();
                }}
                onCheckUpdates={async () => {
                  const res = await apiRequest<{ report: UpdateCheckReport }>('/api/updates/check', {
                    method: 'POST',
                  });
                  await refreshAll();
                  return res.report;
                }}
              />
            )}

            {activeNav === 'backups' && (
              <BackupRestoreView
                backups={data.backups}
                onCreateBackup={async (opts) => {
                  await apiRequest('/api/backups/create', {
                    method: 'POST',
                    body: JSON.stringify(opts),
                  });
                  await refreshAll();
                }}
                onRestoreBackup={async (id) => {
                  const res = await apiRequest<BackupRestoreResult>(`/api/backups/${id}/restore`, {
                    method: 'POST',
                  });
                  await refreshAll();
                  return res;
                }}
              />
            )}

            {activeNav === 'storage' && (
              <StorageManagerView
                storageSummary={data.storageSummary}
                onCleanCache={async () => {
                  const res = await apiRequest<{ removedFiles: number; reclaimedBytes: number }>(
                    '/api/storage/clean-cache',
                    { method: 'POST' }
                  );
                  await refreshAll();
                  return res;
                }}
              />
            )}

            {activeNav === 'settings' && (
              <SettingsView
                settings={settings}
                onSaveSettings={async (patch) => {
                  await apiRequest('/api/settings', {
                    method: 'PUT',
                    body: JSON.stringify(patch),
                  });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'security' && (
              <SecurityPermissionsView
                settings={settings}
                providers={data.providers}
                auditLogs={data.auditLogs}
              />
            )}

            {activeNav === 'notifications' && (
              <NotificationsCentreView
                notifications={data.notifications}
                onMarkAllRead={async () => {
                  await apiRequest('/api/notifications/read-all', { method: 'POST' });
                  await refreshAll();
                }}
                onNavigate={(sec) => navigate(sec)}
              />
            )}

            {activeNav === 'help' && (
              <HelpDiagnosticsView
                releaseArtifacts={data.releaseArtifacts}
                auditLogs={data.auditLogs}
                telemetry={telemetry}
                onRebuildRelease={async () => {
                  await apiRequest('/api/release/build', { method: 'POST' });
                  await refreshAll();
                }}
              />
            )}

            {activeNav === 'gemini-studio' && (
              <GeminiSuiteView
                projects={data.projects}
                characters={data.characters}
                assets={data.assets}
              />
            )}

            {activeNav === 'live-worlds-svg' && <EditableLayersAndWorldsView />}

            {activeNav === 'maps-scout' && <MapsScoutView />}

            {activeNav === 'three-stage' && <ThreeStageView />}

            {activeNav === 'cartoon-arcade' && <CartoonArcadeGameView />}

            {activeNav === 'cloud-sync' && <CloudSyncView activeProject={activeProject || null} />}
          </main>

          {/* RIGHT CONTEXT INSPECTOR */}
          {rightPanelOpen && (
            <aside className="hidden xl:flex w-72 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-4 flex-col gap-4 overflow-y-auto text-xs">
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">Context Inspector</div>
                <div className="text-slate-500 mt-0.5">Active view: {currentTitle}</div>
                {activeProject && (
                  <div className="text-cyan-500 mt-0.5 truncate">Project: {activeProject.title}</div>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-medium flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 ws-accent-text" /> Resource Guardrails
                </div>
                <div className="font-mono tabular-nums text-slate-500">
                  RAM: {formatMb(telemetry.ramAvailableMb)} free / {formatMb(telemetry.ramTotalMb)}
                </div>
                <div className="font-mono tabular-nums text-slate-500">
                  VRAM Cap: {formatMb(settings.gpuVramLimitMb)} ({settings.serializeGpuJobs ? 'Serialized' : 'Parallel'})
                </div>
                <div className="font-mono tabular-nums text-slate-500">
                  Disk Free: {telemetry.drives[0] ? formatBytes(telemetry.drives[0].freeBytes) : 'Unavailable'}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-medium flex items-center gap-1.5 text-emerald-500">
                  <ShieldCheck className="w-3.5 h-3.5" /> Protection Status
                </div>
                <div className="text-slate-500">
                  <code className="font-mono">D:\video agent</code> write-blocked
                </div>
                <div className="text-slate-500">
                  Isolated root: <code className="font-mono">{settings.storageRoot}</code>
                </div>
              </div>

              {(oneClickInstaller || portableZip) && (
                <div className="p-3 rounded-lg border border-cyan-500/30 bg-cyan-500/5 space-y-2">
                  <div className="font-semibold">Windows 10/11 1-Click Installer</div>
                  <div className="text-slate-500 font-mono tabular-nums">
                    {portableZip ? `${formatBytes(portableZip.sizeBytes)} · SHA256 verified` : 'Ready'}
                  </div>
                  {oneClickInstaller && (
                    <a
                      href={oneClickInstaller.downloadUrl}
                      download={oneClickInstaller.filename}
                      className="block text-center py-1.5 rounded-md font-semibold ws-accent-bg text-slate-950"
                    >
                      Download 1-Click PC Installer
                    </a>
                  )}
                  {portableZip && (
                    <a
                      href={portableZip.downloadUrl}
                      download={portableZip.filename}
                      className="block text-center py-1.5 rounded-md font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#1F242D]"
                    >
                      Download Portable ZIP
                    </a>
                  )}
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
