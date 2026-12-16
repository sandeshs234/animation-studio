import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  Database,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  auth,
  authFetch,
  db,
  handleFirestoreError,
  logOut,
  OperationType,
  signInWithGoogle,
} from '../lib/firebase';
import { StudioProject } from '../types/workstation';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class CloudErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: err.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CloudSync ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-sm space-y-2">
          <div className="font-semibold text-rose-300">Cloud Sync Error Detected</div>
          <div className="text-xs text-rose-200 font-mono break-all">{this.state.errorMessage}</div>
          <button
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold"
          >
            Reset Cloud Panel
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

interface FirestoreSyncRecord {
  id: string;
  ownerId: string;
  kind:
    | 'project_snapshot'
    | 'world_preset'
    | 'svg_layer_asset'
    | 'research_note'
    | 'stage_scene'
    | 'arcade_score';
  title: string;
  summary: string;
  status: 'active' | 'archived';
  tags: string[];
  scoreValue?: number;
}

interface CloudSqlWorkspace {
  id: number;
  title: string;
  category: string;
  content: string;
  metadataJson: string;
  createdAt: string;
  updatedAt: string;
}

interface CloudSyncViewProps {
  activeProject: StudioProject | null;
}

function CloudSyncInner({ activeProject }: CloudSyncViewProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncRecords, setSyncRecords] = useState<FirestoreSyncRecord[]>([]);
  const [sqlWorkspaces, setSqlWorkspaces] = useState<CloudSqlWorkspace[]>([]);
  const [sqlLoading, setSqlLoading] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [fsTitle, setFsTitle] = useState('');
  const [fsKind, setFsKind] = useState<FirestoreSyncRecord['kind']>('project_snapshot');
  const [fsSummary, setFsSummary] = useState('');

  const [sqlTitle, setSqlTitle] = useState('');
  const [sqlCategory, setSqlCategory] = useState('production-brief');
  const [sqlContent, setSqlContent] = useState('');

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const safeName = (nextUser.displayName || nextUser.email?.split('@')[0] || 'Creator').slice(0, 80);
          const pubRef = doc(db, 'users', nextUser.uid, 'public', 'profile');
          await setDoc(
            pubRef,
            {
              ownerId: nextUser.uid,
              displayName: safeName,
              photoUrl: (nextUser.photoURL || '').slice(0, 512),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: false }
          ).catch(async () => {
            await updateDoc(pubRef, {
              displayName: safeName,
              photoUrl: (nextUser.photoURL || '').slice(0, 512),
              updatedAt: serverTimestamp(),
            });
          });

          if (nextUser.email) {
            const privRef = doc(db, 'users', nextUser.uid, 'private', 'account');
            await setDoc(
              privRef,
              {
                ownerId: nextUser.uid,
                email: nextUser.email,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: false }
            ).catch(async () => {
              await updateDoc(privRef, {
                email: nextUser.email!,
                updatedAt: serverTimestamp(),
              });
            });
          }
        } catch {
          // Profile upsert non-fatal if already initialized
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setSyncRecords([]);
      return;
    }
    const q = query(
      collection(db, 'workstationSync'),
      where('ownerId', '==', user.uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: FirestoreSyncRecord[] = snap.docs.map((d) => {
          const raw = d.data() as Omit<FirestoreSyncRecord, 'id'>;
          return { id: d.id, ...raw };
        });
        setSyncRecords(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'workstationSync');
        } catch (e) {
          setErrorMsg(e instanceof Error ? e.message : 'Firestore read failed.');
        }
      }
    );
    return () => unsub();
  }, [authReady, user]);

  const loadSqlWorkspaces = useCallback(async () => {
    if (!user) return;
    setSqlLoading(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/cloud/workspaces');
      const data = (await res.json()) as { workspaces?: CloudSqlWorkspace[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to load Cloud SQL workspaces.');
      setSqlWorkspaces(data.workspaces || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cloud SQL fetch error.');
    } finally {
      setSqlLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      void loadSqlWorkspaces();
    } else {
      setSqlWorkspaces([]);
    }
  }, [authReady, user, loadSqlWorkspaces]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      await signInWithGoogle();
      setStatusNote('Signed in with Google.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveFirestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !fsTitle.trim()) return;
    setErrorMsg(null);
    const recordId = `sync-${Date.now()}`;
    const docRef = doc(db, 'workstationSync', recordId);
    try {
      await setDoc(docRef, {
        ownerId: user.uid,
        kind: fsKind,
        title: fsTitle.trim().slice(0, 160),
        summary: (fsSummary.trim() || 'Saved from Local AI Workstation Hub').slice(0, 1000),
        status: 'active',
        tags: [fsKind],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFsTitle('');
      setFsSummary('');
      setStatusNote('Synced record to Firestore.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `workstationSync/${recordId}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Firestore write rejected.');
      }
    }
  };

  const handleSaveActiveProjectToCloud = async () => {
    if (!user || !activeProject) return;
    setErrorMsg(null);
    try {
      const recordId = `proj-${activeProject.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48)}-${Date.now()}`;
      await setDoc(doc(db, 'workstationSync', recordId), {
        ownerId: user.uid,
        kind: 'project_snapshot',
        title: activeProject.title.slice(0, 160),
        summary: `${activeProject.genre} · ${activeProject.language} · ${activeProject.scenes.length} scenes · ${activeProject.moralLesson}`.slice(
          0,
          1000
        ),
        status: 'active',
        tags: [activeProject.language, activeProject.aspectRatio].map((t) => String(t).slice(0, 40)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const res = await authFetch('/api/cloud/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          title: activeProject.title,
          category: 'studio-project',
          content: JSON.stringify(
            {
              id: activeProject.id,
              genre: activeProject.genre,
              moralLesson: activeProject.moralLesson,
              sceneCount: activeProject.scenes.length,
              language: activeProject.language,
            },
            null,
            2
          ),
          metadata: { projectId: activeProject.id },
        }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        throw new Error(d.error || 'Failed to mirror project to Cloud SQL.');
      }
      await loadSqlWorkspaces();
      setStatusNote(`Backed up "${activeProject.title}" to Firestore and Cloud SQL PostgreSQL.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to sync project.');
    }
  };

  const handleDeleteFirestore = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'workstationSync', id));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `workstationSync/${id}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Delete failed.');
      }
    }
  };

  const handleCreateSqlWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !sqlTitle.trim()) return;
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/cloud/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          title: sqlTitle.trim(),
          category: sqlCategory,
          content: sqlContent.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Cloud SQL save failed.');
      setSqlTitle('');
      setSqlContent('');
      await loadSqlWorkspaces();
      setStatusNote('Saved record to Cloud SQL PostgreSQL.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cloud SQL insert failed.');
    }
  };

  const handleDeleteSqlWorkspace = async (id: number) => {
    try {
      const res = await authFetch(`/api/cloud/workspaces/${id}`, { method: 'DELETE' });
      if (res.ok) {
        await loadSqlWorkspaces();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-bold">
            <Cloud className="w-5 h-5 ws-accent-text" />
            Firebase Auth, Firestore Sync & Cloud SQL (PostgreSQL)
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sign in with Google to synchronize studio snapshots in Firestore and store relational workspace briefs in Cloud SQL.
          </p>
        </div>

        {!authReady ? (
          <div className="text-xs text-slate-400">Initializing Firebase Auth...</div>
        ) : user ? (
          <div className="flex items-center gap-3">
            <div className="text-right text-xs">
              <div className="font-semibold">{user.displayName || 'Authenticated Creator'}</div>
              <div className="text-slate-500">{user.email}</div>
            </div>
            {activeProject && (
              <button
                onClick={handleSaveActiveProjectToCloud}
                className="px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Sync Active Project
              </button>
            )}
            <button
              onClick={() => logOut()}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-[#1C2029]"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        ) : (
          <button
            onClick={handleSignIn}
            disabled={authBusy}
            className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            {authBusy ? 'Signing In...' : 'Sign In with Google'}
          </button>
        )}
      </div>

      {statusNote && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs flex items-center justify-between">
          <span>{statusNote}</span>
          <button onClick={() => setStatusNote(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs flex items-center justify-between">
          <span className="break-all">{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="underline ml-3 shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {!user ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 mx-auto text-slate-400" />
          <div className="text-sm font-semibold">Authentication Required for Cloud Databases</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            All Firestore collections and Cloud SQL routes enforce per-user ownership using verified Firebase ID tokens.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* FIRESTORE PANEL */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm flex items-center gap-2">
                <Cloud className="w-4 h-4 ws-accent-text" /> Firestore Real-Time Snapshots
              </div>
              <span className="text-[11px] font-mono text-slate-400">{syncRecords.length} synced</span>
            </div>

            <form onSubmit={handleSaveFirestore} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={fsTitle}
                  onChange={(e) => setFsTitle(e.target.value)}
                  placeholder="Snapshot title..."
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
                  required
                />
                <select
                  value={fsKind}
                  onChange={(e) => setFsKind(e.target.value as FirestoreSyncRecord['kind'])}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
                >
                  <option value="project_snapshot">Project Snapshot</option>
                  <option value="world_preset">World Preset</option>
                  <option value="svg_layer_asset">SVG Layer Asset</option>
                  <option value="research_note">Research Note</option>
                  <option value="stage_scene">3D Stage Scene</option>
                  <option value="arcade_score">Arcade Score</option>
                </select>
              </div>
              <textarea
                value={fsSummary}
                onChange={(e) => setFsSummary(e.target.value)}
                rows={2}
                placeholder="Summary or production note..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Save to Firestore
              </button>
            </form>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {syncRecords.map((rec) => (
                <div key={rec.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{rec.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{rec.summary}</div>
                    <div className="text-[10px] font-mono text-slate-400 mt-1">{rec.kind}</div>
                  </div>
                  <button
                    onClick={() => handleDeleteFirestore(rec.id)}
                    className="p-1.5 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-400"
                    title="Delete record"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {syncRecords.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-500">No Firestore records yet.</div>
              )}
            </div>
          </div>

          {/* CLOUD SQL POSTGRESQL PANEL */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm flex items-center gap-2">
                <Database className="w-4 h-4 ws-accent-text" /> Cloud SQL PostgreSQL Workspaces
              </div>
              <button
                onClick={() => void loadSqlWorkspaces()}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-[#1C2029]"
                title="Refresh Cloud SQL records"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sqlLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <form onSubmit={handleCreateSqlWorkspace} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={sqlTitle}
                  onChange={(e) => setSqlTitle(e.target.value)}
                  placeholder="PostgreSQL brief title..."
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
                  required
                />
                <input
                  value={sqlCategory}
                  onChange={(e) => setSqlCategory(e.target.value)}
                  placeholder="Category (e.g. script-outline)"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
                />
              </div>
              <textarea
                value={sqlContent}
                onChange={(e) => setSqlContent(e.target.value)}
                rows={2}
                placeholder="Structured production data stored via Drizzle ORM..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Save to Cloud SQL
              </button>
            </form>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {sqlWorkspaces.map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{item.content}</div>
                    <div className="text-[10px] font-mono text-slate-400 mt-1">
                      #{item.id} · {item.category}
                    </div>
                  </div>
                  <button
                    onClick={() => void handleDeleteSqlWorkspace(item.id)}
                    className="p-1.5 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-400"
                    title="Delete Cloud SQL record"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {sqlWorkspaces.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-500">
                  {sqlLoading ? 'Querying PostgreSQL...' : 'No Cloud SQL workspace records yet.'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function CloudSyncView(props: CloudSyncViewProps) {
  return (
    <CloudErrorBoundary>
      <CloudSyncInner {...props} />
    </CloudErrorBoundary>
  );
}
