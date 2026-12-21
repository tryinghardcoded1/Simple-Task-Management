import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckSquare,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Link2,
  Plus,
  RefreshCw,
  Save,
} from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ProgressHeader } from './components/ProgressHeader';
import { TaskCard } from './components/TaskCard';
import { CommentDrawer } from './components/CommentDrawer';
import { PasteModal } from './components/PasteModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ProjectsDrawer } from './components/ProjectsDrawer';
import { CreateProjectModal } from './components/CreateProjectModal';
import { ClientProjectView } from './components/ClientProjectView';
import { AuthLoadingScreen, SignedOutLanding } from './components/SignedOutLanding';
import { ToastContainer } from './components/ToastContainer';
import {
  authorizeGoogleDrive,
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  buildClientShareUrl,
  createCommentInCloud,
  createProjectInCloud,
  deleteCommentInCloud,
  deleteProjectFromCloud,
  extractShareTokenFromLocation,
  fetchSharedProjectOnce,
  listOwnerProjects,
  rotateProjectShareToken,
  saveProjectTasksInCloud,
  subscribeToProjectComments,
  toggleClientCommentsSetting,
  toggleResolveCommentInCloud,
} from './lib/firestoreProjects';
import {
  DriveAuthError,
  createProjectFile,
  ensureProjectsFolder,
} from './lib/googleDrive';
import type {
  ChecklistState,
  CommentItem,
  DrawerTarget,
  FilterMode,
  ParsedTask,
  ProjectSummary,
  Subtask,
  TaskItem,
  ToastMessage,
} from './types';
import {
  AUTHOR_STORAGE_KEY,
  MAX_SUBTASKS_PER_TASK,
  computeProgress,
  countOpenComments,
  filterTasks,
  formatRelativeTime,
  moveChecklistItem,
  parsedTasksToTaskItems,
  serializeToMarkdown,
  splitInlineNote,
  uid,
  type DragItem,
  type DropTarget,
} from './utils/checklist';

function getScopedAuthorKey(userUid: string): string {
  return `${AUTHOR_STORAGE_KEY}_${userUid}`;
}

function loadScopedAuthor(user: User): string {
  try {
    const saved = window.localStorage.getItem(getScopedAuthorKey(user.uid));
    if (saved && saved.trim()) return saved;
  } catch {
    // Ignore storage access errors.
  }
  return user.displayName || user.email?.split('@')[0] || 'Owner';
}

function serializeTaskDraftSnapshot(state: ChecklistState): string {
  return JSON.stringify({
    title: state.title,
    tasks: state.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      note: t.note,
      completed: t.completed,
      collapsed: t.collapsed,
      subtasks: t.subtasks.map((s) => ({
        id: s.id,
        title: s.title,
        note: s.note,
        completed: s.completed,
      })),
    })),
  });
}

function applyCommentsToTasks(
  tasks: TaskItem[],
  taskComments: Map<string, CommentItem[]>,
  subtaskComments: Map<string, CommentItem[]>
): TaskItem[] {
  return tasks.map((task) => ({
    ...task,
    comments: taskComments.get(task.id) || [],
    subtasks: task.subtasks.map((sub): Subtask => ({
      ...sub,
      comments: subtaskComments.get(`${task.id}::${sub.id}`) || [],
    })),
  }));
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback.
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

const EMPTY_STATE: ChecklistState = { title: '', tasks: [] };

function resolveDropTargetFromPoint(
  clientX: number,
  clientY: number,
  source: DragItem
): DropTarget | null {
  const hit = document.elementFromPoint(clientX, clientY);
  if (!(hit instanceof Element)) return null;

  const surfaceEl = hit.closest('[data-drop-surface]');
  if (!(surfaceEl instanceof HTMLElement)) return null;

  const surface = surfaceEl.dataset.dropSurface;
  const taskId = surfaceEl.dataset.taskId;
  if (!taskId) return null;

  const rect = surfaceEl.getBoundingClientRect();

  if (surface === 'subtask') {
    const subtaskId = surfaceEl.dataset.subtaskId;
    if (!subtaskId) return null;
    if (source.kind === 'task' && source.taskId === taskId) return null;
    if (
      source.kind === 'subtask' &&
      source.taskId === taskId &&
      source.subtaskId === subtaskId
    ) {
      return null;
    }
    const position = clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    return { kind: 'subtask', taskId, subtaskId, position };
  }

  if (surface === 'task') {
    if (source.kind === 'task' && source.taskId === taskId) return null;
    const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    if (ratio < 0.28) {
      return { kind: 'task', taskId, position: 'before' };
    }
    if (ratio > 0.72) {
      return { kind: 'task', taskId, position: 'after' };
    }
    if (source.kind === 'subtask' && source.taskId === taskId) {
      return { kind: 'task', taskId, position: ratio < 0.5 ? 'before' : 'after' };
    }
    return { kind: 'task', taskId, position: 'into' };
  }

  if (surface === 'task-body') {
    if (source.taskId === taskId) return null;
    return { kind: 'task', taskId, position: 'into' };
  }

  if (surface === 'task-card') {
    if (source.kind === 'task' && source.taskId === taskId) return null;
    return {
      kind: 'task',
      taskId,
      position: clientY < rect.top + rect.height / 2 ? 'before' : 'after',
    };
  }

  return null;
}

function OwnerWorkspace() {
  // Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Cloud project state (strictly scoped to signed-in owner)
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectSummary | null>(null);
  const [syncedTaskIds, setSyncedTaskIds] = useState<string[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [loadingProject, setLoadingProject] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRotatingLink, setIsRotatingLink] = useState(false);
  const [isBackingUpDrive, setIsBackingUpDrive] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  // Live comments maps from Firestore
  const [taskCommentsMap, setTaskCommentsMap] = useState<Map<string, CommentItem[]>>(
    () => new Map()
  );
  const [subtaskCommentsMap, setSubtaskCommentsMap] = useState<Map<string, CommentItem[]>>(
    () => new Map()
  );

  // Local checklist draft state
  const [state, setState] = useState<ChecklistState>(EMPTY_STATE);
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState<string>(() =>
    serializeTaskDraftSnapshot(EMPTY_STATE)
  );
  const [filter, setFilter] = useState<FilterMode>('all');
  const [newTaskDraft, setNewTaskDraft] = useState('');
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget | null>(null);
  const [projectsDrawerOpen, setProjectsDrawerOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);

  // Explicit confirmation dialogs
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [rotateConfirmOpen, setRotateConfirmOpen] = useState(false);
  const [driveBackupConfirmOpen, setDriveBackupConfirmOpen] = useState(false);
  const [discardTarget, setDiscardTarget] = useState<
    | { kind: 'switch'; project: ProjectSummary }
    | { kind: 'create' }
    | { kind: 'signout' }
    | null
  >(null);

  const [authorName, setAuthorName] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const sessionGenerationRef = useRef(0);
  const workspaceLoadedForUidRef = useRef<string | null>(null);

  // Pointer-based drag-and-drop state
  const [draggingItem, setDraggingItem] = useState<DragItem | null>(null);
  const [draggingLabel, setDraggingLabel] = useState('');
  const [dragPointer, setDragPointer] = useState<{ x: number; y: number } | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const draggingItemRef = useRef<DragItem | null>(null);
  const dropTargetRef = useRef<DropTarget | null>(null);
  const tasksRef = useRef<TaskItem[]>([]);
  tasksRef.current = state.tasks;

  const pushToast = useCallback((text: string, tone: 'default' | 'error' = 'default') => {
    const id = uid('toast');
    setToasts((prev) => [...prev, { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const resetWorkspaceMemory = useCallback(() => {
    sessionGenerationRef.current += 1;
    workspaceLoadedForUidRef.current = null;
    setProjects([]);
    setActiveProject(null);
    setSyncedTaskIds([]);
    setTaskCommentsMap(new Map());
    setSubtaskCommentsMap(new Map());
    setState(EMPTY_STATE);
    setLastSavedSnapshot(serializeTaskDraftSnapshot(EMPTY_STATE));
    setNewTaskDraft('');
    setDrawerTarget(null);
    setFilter('all');
    setCloudError(null);
    setAuthorName('');
    setDeleteTarget(null);
    setRotateConfirmOpen(false);
    setDriveBackupConfirmOpen(false);
    setDiscardTarget(null);
    setCreateModalOpen(false);
    setPasteModalOpen(false);
    setProjectsDrawerOpen(false);
    setToasts([]);
  }, []);

  const openProjectBySummary = useCallback(
    async (project: ProjectSummary, generation = sessionGenerationRef.current) => {
      setLoadingProject(true);
      setCloudError(null);
      try {
        const result = await fetchSharedProjectOnce(project.shareToken);
        if (sessionGenerationRef.current !== generation) return;
        if (!result) {
          pushToast('That project no longer exists.', 'error');
          setProjects((prev) => prev.filter((p) => p.id !== project.id));
          return;
        }
        setActiveProject(project);
        setState(result.state);
        setSyncedTaskIds(result.taskIds);
        setLastSavedSnapshot(serializeTaskDraftSnapshot(result.state));
        setDrawerTarget(null);
        setFilter('all');
        setProjectsDrawerOpen(false);
      } catch {
        if (sessionGenerationRef.current !== generation) return;
        setCloudError('Could not load this project. Please try again.');
        pushToast('Failed to load project', 'error');
      } finally {
        if (sessionGenerationRef.current === generation) {
          setLoadingProject(false);
        }
      }
    },
    [pushToast]
  );

  const loadWorkspace = useCallback(
    async (ownerUid: string, options?: { autoOpenFirst?: boolean }) => {
      const generation = sessionGenerationRef.current;
      setLoadingWorkspace(true);
      setCloudError(null);
      try {
        const list = await listOwnerProjects(ownerUid);
        if (sessionGenerationRef.current !== generation) return;
        setProjects(list);

        if (options?.autoOpenFirst && list.length > 0) {
          await openProjectBySummary(list[0], generation);
        } else if (list.length === 0) {
          setActiveProject(null);
          setState(EMPTY_STATE);
          setSyncedTaskIds([]);
          setLastSavedSnapshot(serializeTaskDraftSnapshot(EMPTY_STATE));
        }
      } catch {
        if (sessionGenerationRef.current !== generation) return;
        setCloudError('Could not load your projects. Please try again.');
        pushToast('Failed to load projects', 'error');
      } finally {
        if (sessionGenerationRef.current === generation) {
          setLoadingWorkspace(false);
        }
      }
    },
    [openProjectBySummary, pushToast]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser) => {
        setUser((prev) => {
          if (prev && prev.uid !== signedInUser.uid) {
            resetWorkspaceMemory();
          }
          return signedInUser;
        });
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        setAuthorName(loadScopedAuthor(signedInUser));
      },
      () => {
        resetWorkspaceMemory();
        setUser(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [resetWorkspaceMemory]);

  // Load owner projects after auth is ready
  useEffect(() => {
    if (needsAuth || !user) return;
    if (workspaceLoadedForUidRef.current === user.uid) return;
    workspaceLoadedForUidRef.current = user.uid;
    void loadWorkspace(user.uid, { autoOpenFirst: true });
  }, [needsAuth, user, loadWorkspace]);

  // Real-time comments listener for the active project so client comments appear live
  const activeShareToken = activeProject?.shareToken ?? null;
  useEffect(() => {
    if (!activeShareToken) {
      setTaskCommentsMap(new Map());
      setSubtaskCommentsMap(new Map());
      return;
    }
    const unsub = subscribeToProjectComments(
      activeShareToken,
      (taskMap, subMap) => {
        setTaskCommentsMap(taskMap);
        setSubtaskCommentsMap(subMap);
      },
      () => {
        // Non-fatal: keep existing comments visible if listener errors transiently.
      }
    );
    return unsub;
  }, [activeShareToken]);

  // Persist author name strictly scoped to the owner UID
  useEffect(() => {
    if (!user) return;
    try {
      window.localStorage.setItem(getScopedAuthorKey(user.uid), authorName);
    } catch {
      // Ignore storage errors.
    }
  }, [user, authorName]);

  // Track offline/online status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const hydratedTasks = useMemo(
    () => applyCommentsToTasks(state.tasks, taskCommentsMap, subtaskCommentsMap),
    [state.tasks, taskCommentsMap, subtaskCommentsMap]
  );

  const hydratedState: ChecklistState = useMemo(
    () => ({ title: state.title, tasks: hydratedTasks }),
    [state.title, hydratedTasks]
  );

  const currentSnapshot = useMemo(() => serializeTaskDraftSnapshot(state), [state]);
  const isDirty = activeProject !== null && currentSnapshot !== lastSavedSnapshot;

  // Warn before closing tab with unsaved task edits
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleSaveProject = useCallback(async () => {
    if (!user || !activeProject || isSaving) return;
    if (!isDirty) {
      pushToast('All changes are already saved');
      return;
    }

    const generation = sessionGenerationRef.current;
    setIsSaving(true);
    try {
      const updated = await saveProjectTasksInCloud(
        user.uid,
        activeProject,
        hydratedState,
        syncedTaskIds
      );
      if (sessionGenerationRef.current !== generation) return;
      setActiveProject(updated);
      setProjects((prev) => {
        const next = prev.map((p) => (p.id === updated.id ? updated : p));
        next.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
        return next;
      });
      setSyncedTaskIds(state.tasks.map((t) => t.id));
      setLastSavedSnapshot(serializeTaskDraftSnapshot(state));
      pushToast('Saved — your client link is now up to date');
    } catch {
      if (sessionGenerationRef.current !== generation) return;
      pushToast('Could not save changes. Please try again.', 'error');
    } finally {
      if (sessionGenerationRef.current === generation) {
        setIsSaving(false);
      }
    }
  }, [user, activeProject, isSaving, isDirty, hydratedState, syncedTaskIds, state, pushToast]);

  // Cmd/Ctrl+S saves directly
  useEffect(() => {
    if (needsAuth || !activeProject) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveProject();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [needsAuth, activeProject, handleSaveProject]);

  const progress = useMemo(() => computeProgress(hydratedTasks), [hydratedTasks]);
  const openComments = useMemo(() => countOpenComments(hydratedTasks), [hydratedTasks]);
  const filteredRows = useMemo(
    () => filterTasks(hydratedTasks, filter),
    [hydratedTasks, filter]
  );

  const activeDrawerData = useMemo(() => {
    if (!drawerTarget) return null;
    const task = hydratedTasks.find((t) => t.id === drawerTarget.taskId);
    if (!task) return null;
    if (drawerTarget.subtaskId) {
      const sub = task.subtasks.find((s) => s.id === drawerTarget.subtaskId);
      if (!sub) return null;
      return {
        kicker: `Subtask · ${task.title}`,
        title: sub.title,
        note: sub.note,
        comments: sub.comments,
      };
    }
    return {
      kicker: 'Main Task Comments',
      title: task.title,
      note: task.note,
      comments: task.comments,
    };
  }, [drawerTarget, hydratedTasks]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      resetWorkspaceMemory();
      setUser(result.user);
      setNeedsAuth(false);
      setAuthorName(loadScopedAuthor(result.user));
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthNotice('Sign-in was cancelled. Click below to try again.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthNotice(
          `This domain (${window.location.hostname}) is not yet authorized in Firebase Authentication. Add it under Settings → Authorized domains and try again.`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthNotice('The sign-in pop-up was blocked by your browser. Please allow pop-ups and try again.');
      } else {
        setAuthNotice(
          `Could not sign in with Google${code ? ` (${code})` : ''}. Please try again.`
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const executeSignOut = async () => {
    try {
      await logout();
    } finally {
      resetWorkspaceMemory();
      setUser(null);
      setNeedsAuth(true);
    }
  };

  const handleRequestSignOut = () => {
    if (isDirty) {
      setDiscardTarget({ kind: 'signout' });
      return;
    }
    void executeSignOut();
  };

  const handleRefreshProjects = async () => {
    if (!user) return;
    await loadWorkspace(user.uid, { autoOpenFirst: !activeProject });
    pushToast('Refreshed projects');
  };

  const handleRequestSelectProject = (project: ProjectSummary) => {
    if (project.id === activeProject?.id) {
      setProjectsDrawerOpen(false);
      return;
    }
    if (isDirty) {
      setDiscardTarget({ kind: 'switch', project });
      return;
    }
    void openProjectBySummary(project);
  };

  const handleRequestCreateProject = () => {
    if (isDirty) {
      setDiscardTarget({ kind: 'create' });
      return;
    }
    setCreateModalOpen(true);
  };

  const handleCreateProject = async (title: string, parsedTasks: ParsedTask[]) => {
    if (!user) return;
    const generation = sessionGenerationRef.current;
    setIsCreating(true);
    try {
      const newState: ChecklistState = {
        title,
        tasks: parsedTasksToTaskItems(parsedTasks),
      };
      const created = await createProjectInCloud(user.uid, newState);
      if (sessionGenerationRef.current !== generation) return;

      setProjects((prev) => [created, ...prev]);
      setActiveProject(created);
      setState(newState);
      setSyncedTaskIds(newState.tasks.map((t) => t.id));
      setLastSavedSnapshot(serializeTaskDraftSnapshot(newState));
      setDrawerTarget(null);
      setFilter('all');
      setCreateModalOpen(false);
      setProjectsDrawerOpen(false);
      pushToast(`Created "${created.title}" — copy client link to share`);
    } catch {
      if (sessionGenerationRef.current !== generation) return;
      pushToast('Could not create project. Please try again.', 'error');
    } finally {
      if (sessionGenerationRef.current === generation) {
        setIsCreating(false);
      }
    }
  };

  const handleCopyClientLink = async (project?: ProjectSummary) => {
    const target = project || activeProject;
    if (!target) return;
    const url = buildClientShareUrl(target.shareToken);
    const copied = await copyTextToClipboard(url);
    if (copied) {
      pushToast('Private client link copied (no login required)');
    } else {
      pushToast(`Share link: ${url}`);
    }
  };

  const handleToggleClientComments = async () => {
    if (!activeProject) return;
    const nextEnabled = !activeProject.clientCommentsEnabled;
    try {
      const updated = await toggleClientCommentsSetting(activeProject, nextEnabled);
      setActiveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      pushToast(
        nextEnabled ? 'Client comments turned on' : 'Client comments paused'
      );
    } catch {
      pushToast('Could not update comment setting.', 'error');
    }
  };

  const handleConfirmRotateLink = async () => {
    if (!user || !activeProject) return;
    setIsRotatingLink(true);
    try {
      const updated = await rotateProjectShareToken(user.uid, activeProject);
      setActiveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setRotateConfirmOpen(false);
      const url = buildClientShareUrl(updated.shareToken);
      const copied = await copyTextToClipboard(url);
      pushToast(
        copied
          ? 'Old link disabled — new private client link copied'
          : 'Old link disabled — copy your new client link'
      );
    } catch {
      pushToast('Could not reset the client link.', 'error');
    } finally {
      setIsRotatingLink(false);
    }
  };

  const handleConfirmDeleteProject = async () => {
    if (!deleteTarget) return;
    const generation = sessionGenerationRef.current;
    setIsDeleting(true);
    try {
      await deleteProjectFromCloud(deleteTarget);
      if (sessionGenerationRef.current !== generation) return;

      const remaining = projects.filter((p) => p.id !== deleteTarget.id);
      const deletedTitle = deleteTarget.title;
      const wasActive = activeProject?.id === deleteTarget.id;
      setProjects(remaining);
      setDeleteTarget(null);

      if (wasActive) {
        if (remaining.length > 0) {
          await openProjectBySummary(remaining[0], generation);
        } else {
          setActiveProject(null);
          setState(EMPTY_STATE);
          setSyncedTaskIds([]);
          setLastSavedSnapshot(serializeTaskDraftSnapshot(EMPTY_STATE));
          setDrawerTarget(null);
        }
      }
      pushToast(`Deleted "${deletedTitle}"`);
    } catch {
      if (sessionGenerationRef.current !== generation) return;
      pushToast('Could not delete project. Please try again.', 'error');
    } finally {
      if (sessionGenerationRef.current === generation) {
        setIsDeleting(false);
      }
    }
  };

  const handleConfirmBackupToDrive = async () => {
    if (!user || !activeProject) return;
    setIsBackingUpDrive(true);
    try {
      let accessToken = await getAccessToken();
      if (!accessToken) {
        const res = await authorizeGoogleDrive();
        accessToken = res.accessToken;
      }
      if (!accessToken) {
        throw new Error('Could not authorize Google Drive backup.');
      }
      const folder = await ensureProjectsFolder(accessToken, user.uid);
      await createProjectFile(accessToken, folder.id, user.uid, hydratedState);
      setDriveBackupConfirmOpen(false);
      pushToast(`Backed up "${hydratedState.title}" to your Google Drive`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearAccessToken();
        pushToast('Google Drive session expired. Click Back up again to reconnect.', 'error');
      } else {
        pushToast(
          err instanceof Error ? err.message : 'Google Drive backup failed.',
          'error'
        );
      }
    } finally {
      setIsBackingUpDrive(false);
    }
  };

  const handleConfirmDiscard = () => {
    const target = discardTarget;
    setDiscardTarget(null);
    if (!target) return;
    if (target.kind === 'switch') {
      void openProjectBySummary(target.project);
    } else if (target.kind === 'create') {
      setCreateModalOpen(true);
    } else if (target.kind === 'signout') {
      void executeSignOut();
    }
  };

  // Checklist draft editors
  const handleTitleChange = (title: string) => {
    setState((prev) => ({ ...prev, title }));
  };

  const handleAddMainTask = (event: FormEvent) => {
    event.preventDefault();
    const { title, note } = splitInlineNote(newTaskDraft);
    if (!title) return;

    setState((prev) => ({
      ...prev,
      tasks: [
        ...prev.tasks,
        {
          id: uid('t'),
          title,
          note,
          completed: false,
          collapsed: false,
          comments: [],
          subtasks: [],
        },
      ],
    }));
    setNewTaskDraft('');
    if (filter === 'completed') setFilter('all');
  };

  const handleToggleTask = (taskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t)),
    }));
  };

  const handleToggleCollapse = (taskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, collapsed: !t.collapsed } : t)),
    }));
  };

  const handleDeleteTask = (taskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
    if (drawerTarget?.taskId === taskId) {
      setDrawerTarget(null);
    }
    pushToast('Task removed — click Save to update client view');
  };

  const handleToggleSubtask = (taskId: string, subtaskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((s) =>
                s.id === subtaskId ? { ...s, completed: !s.completed } : s
              ),
            }
          : t
      ),
    }));
  };

  const handleDeleteSubtask = (taskId: string, subtaskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subtaskId) }
          : t
      ),
    }));
    if (drawerTarget?.taskId === taskId && drawerTarget.subtaskId === subtaskId) {
      setDrawerTarget(null);
    }
    pushToast('Subtask removed — click Save to update client view');
  };

  const handleAddSubtask = (taskId: string, rawText: string) => {
    const { title, note } = splitInlineNote(rawText);
    if (!title) return;
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              collapsed: false,
              subtasks: [
                ...t.subtasks,
                {
                  id: uid('s'),
                  title,
                  note,
                  completed: false,
                  comments: [],
                },
              ],
            }
          : t
      ),
    }));
  };

  const handleExpandAll = () => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => ({ ...t, collapsed: false })),
    }));
  };

  const handleCollapseAll = () => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => ({ ...t, collapsed: true })),
    }));
  };

  const clearDragState = useCallback(() => {
    draggingItemRef.current = null;
    dropTargetRef.current = null;
    setDraggingItem(null);
    setDraggingLabel('');
    setDragPointer(null);
    setDropTarget(null);
  }, []);

  const handleStartDrag = useCallback(
    (item: DragItem, label: string, clientX: number, clientY: number) => {
      draggingItemRef.current = item;
      dropTargetRef.current = null;
      setDraggingItem(item);
      setDraggingLabel(label);
      setDragPointer({ x: clientX, y: clientY });
      setDropTarget(null);
    },
    []
  );

  useEffect(() => {
    if (!draggingItem) return;

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const handlePointerMove = (event: PointerEvent) => {
      const source = draggingItemRef.current;
      if (!source) return;
      setDragPointer({ x: event.clientX, y: event.clientY });

      // Gentle auto-scroll near viewport top/bottom edges
      const edge = 68;
      if (event.clientY < edge) {
        window.scrollBy(0, -10);
      } else if (event.clientY > window.innerHeight - edge) {
        window.scrollBy(0, 10);
      }

      const nextTarget = resolveDropTargetFromPoint(event.clientX, event.clientY, source);
      dropTargetRef.current = nextTarget;
      setDropTarget(nextTarget);
    };

    const finishDrag = () => {
      const source = draggingItemRef.current;
      const target = dropTargetRef.current;
      clearDragState();
      if (!source || !target) return;

      const result = moveChecklistItem(tasksRef.current, source, target);
      if (!result.ok) {
        if (result.reason === 'limit') {
          pushToast(
            `A task can hold up to ${MAX_SUBTASKS_PER_TASK} subtasks.`,
            'error'
          );
        }
        return;
      }

      setState((prev) => ({ ...prev, tasks: result.tasks }));

      if (source.kind === 'task' && (target.position === 'into' || target.kind === 'subtask')) {
        pushToast(
          result.flattenedCount > 0
            ? `Moved as subtask (with ${result.flattenedCount} ${
                result.flattenedCount === 1 ? 'child' : 'children'
              }) — click Save`
            : 'Moved as subtask — click Save'
        );
      } else if (
        source.kind === 'subtask' &&
        target.kind === 'task' &&
        target.position !== 'into'
      ) {
        pushToast('Promoted to main task — click Save');
      } else {
        pushToast('Order updated — click Save');
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearDragState();
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', clearDragState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', clearDragState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [draggingItem, clearDragState, pushToast]);

  // Owner comment actions (saved live to Firestore)
  const handleAddComment = async (text: string) => {
    if (!drawerTarget || !activeProject) return;
    setPostingComment(true);
    try {
      await createCommentInCloud(activeProject.shareToken, {
        taskId: drawerTarget.taskId,
        subtaskId: drawerTarget.subtaskId,
        author: authorName.trim() || user?.displayName || 'Owner',
        text,
        isOwner: true,
      });
      pushToast('Reply posted');
    } catch {
      pushToast('Could not post comment.', 'error');
    } finally {
      setPostingComment(false);
    }
  };

  const handleToggleResolveComment = async (commentId: string) => {
    if (!activeProject || !activeDrawerData) return;
    const target = activeDrawerData.comments.find((c) => c.id === commentId);
    if (!target) return;
    try {
      await toggleResolveCommentInCloud(
        activeProject.shareToken,
        commentId,
        !target.resolved
      );
    } catch {
      pushToast('Could not update comment status.', 'error');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!activeProject) return;
    try {
      await deleteCommentInCloud(activeProject.shareToken, commentId);
      pushToast('Comment deleted');
    } catch {
      pushToast('Could not delete comment.', 'error');
    }
  };

  const handleImportParsed = (parsed: ParsedTask[], mode: 'replace' | 'append') => {
    const newTasks = parsedTasksToTaskItems(parsed);
    setState((prev) => ({
      ...prev,
      tasks: mode === 'replace' ? newTasks : [...prev.tasks, ...newTasks],
    }));
    if (mode === 'replace') setDrawerTarget(null);
    setFilter('all');
    pushToast(
      `${mode === 'replace' ? 'Replaced with' : 'Appended'} ${newTasks.length} ${
        newTasks.length === 1 ? 'task' : 'tasks'
      } — click Save`
    );
  };

  const handleCopyMarkdown = async () => {
    const md = serializeToMarkdown(hydratedState);
    const copied = await copyTextToClipboard(md);
    if (copied) {
      pushToast('Checklist copied as Markdown');
    } else {
      pushToast('Could not copy to clipboard', 'error');
    }
  };

  const handleExportJson = () => {
    const slug =
      hydratedState.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'client-checklist';
    const blob = new Blob([JSON.stringify(hydratedState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    pushToast('Exported checklist JSON');
  };

  if (isCheckingAuth) {
    return <AuthLoadingScreen />;
  }

  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const savedLabel = !isOnline
    ? 'Offline — changes kept in editor'
    : isDirty
      ? 'Unsaved changes'
      : activeProject
        ? `Synced · ${formatRelativeTime(activeProject.updatedAt)}`
        : 'Ready';

  const filterOptions: Array<{ id: FilterMode; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'remaining', label: 'Remaining' },
    { id: 'completed', label: 'Completed' },
  ];

  const isBootLoading =
    (loadingWorkspace && !activeProject && projects.length === 0) || loadingProject;

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar
        hasActiveProject={Boolean(activeProject)}
        isDirty={isDirty}
        saving={isSaving}
        clientCommentsEnabled={activeProject?.clientCommentsEnabled ?? true}
        backingUpDrive={isBackingUpDrive}
        userEmail={user?.email}
        onOpenProjects={() => setProjectsDrawerOpen(true)}
        onRequestCreateProject={handleRequestCreateProject}
        onRequestSave={() => void handleSaveProject()}
        onCopyClientLink={() => void handleCopyClientLink()}
        onOpenPaste={() => setPasteModalOpen(true)}
        onToggleClientComments={() => void handleToggleClientComments()}
        onRequestRotateLink={() => setRotateConfirmOpen(true)}
        onRequestBackupToDrive={() => setDriveBackupConfirmOpen(true)}
        onCopyMarkdown={() => void handleCopyMarkdown()}
        onExportJson={handleExportJson}
        onRequestDeleteProject={() => {
          if (activeProject) setDeleteTarget(activeProject);
        }}
        onSignOut={handleRequestSignOut}
      />

      <main className="mx-auto max-w-4xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
        {cloudError && !activeProject && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-700"
          >
            <span>{cloudError}</span>
            <button
              type="button"
              onClick={() => void handleRefreshProjects()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-red-700 hover:bg-red-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {isBootLoading ? (
          <div className="space-y-4" aria-label="Loading project">
            <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-6">
              <div className="h-7 w-2/3 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-1/3 rounded bg-slate-200/80" />
              <div className="mt-6 h-2.5 w-full rounded-full bg-slate-200/80" />
            </div>
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="animate-pulse rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="h-5 w-1/2 rounded bg-slate-200" />
                <div className="mt-3 h-4 w-3/4 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : !activeProject ? (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <span
              className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-indigo-50 text-indigo-600"
              aria-hidden="true"
            >
              <Link2 className="h-6 w-6" />
            </span>
            <h1 className="font-display text-[20px] font-bold text-slate-900">
              {projects.length === 0 ? 'Create your first client project' : 'Select a project'}
            </h1>
            <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-slate-500">
              Each project gets its own private, unguessable link so your client can view live
              progress and add comments with no sign-in required.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleRequestCreateProject}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <FolderPlus className="h-4 w-4" aria-hidden="true" />
                New Project
              </button>
              {projects.length > 0 && (
                <button
                  type="button"
                  onClick={() => setProjectsDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FolderOpen className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  Browse Projects ({projects.length})
                </button>
              )}
            </div>
          </section>
        ) : (
          <>
            {isDirty && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-[13px] text-amber-900">
                <span>
                  You have unsaved changes. Save so your client sees the latest progress.
                </span>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSaveProject()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}

            <ProgressHeader
              title={state.title}
              onTitleChange={handleTitleChange}
              completed={progress.completed}
              total={progress.total}
              percent={progress.percent}
              openComments={openComments}
              savedLabel={savedLabel}
              isDirty={isDirty}
              onCopyClientLink={() => void handleCopyClientLink()}
              onRequestDelete={() => setDeleteTarget(activeProject)}
            />

            {/* Controls Bar */}
            <section
              aria-label="Checklist controls"
              className="mt-5 mb-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div
                role="tablist"
                aria-label="Filter checklist items"
                className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
              >
                {filterOptions.map((option) => {
                  const active = filter === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(option.id)}
                      className={`min-h-[36px] sm:min-h-0 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        active
                          ? 'bg-indigo-50 text-indigo-700 font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="min-h-[38px] sm:min-h-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="min-h-[38px] sm:min-h-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  Collapse All
                </button>
              </div>
            </section>

            {/* Add Main Task */}
            <form onSubmit={handleAddMainTask} className="mb-4 flex gap-2">
              <label htmlFor="new-main-task-input" className="sr-only">
                New main task
              </label>
              <input
                id="new-main-task-input"
                type="text"
                maxLength={240}
                value={newTaskDraft}
                onChange={(e) => setNewTaskDraft(e.target.value)}
                placeholder="Add a main task (':: note' optional)..."
                className="min-h-[44px] sm:min-h-[42px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[14px] text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-3 focus:ring-indigo-500/15"
              />
              <button
                type="submit"
                disabled={!newTaskDraft.trim()}
                className="inline-flex min-h-[44px] sm:min-h-[42px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Task
              </button>
            </form>

            {/* Task List */}
            <section aria-label="Checklist tasks" className="space-y-3">
              {hydratedTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                  <CheckSquare
                    className="mx-auto mb-3 h-7 w-7 text-slate-300"
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-[16px] font-bold text-slate-900">
                    This project has no tasks yet
                  </h2>
                  <p className="mt-1 text-[13.5px] text-slate-500">
                    Add a task above or paste an outline to populate this checklist.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPasteModalOpen(true)}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    Paste Checklist
                  </button>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                  <h2 className="font-display text-[15.5px] font-bold text-slate-900">
                    No {filter} items
                  </h2>
                  <p className="mt-1 text-[13.5px] text-slate-500">
                    Switch back to All items to view your complete checklist.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="mt-4 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    Show All Items
                  </button>
                </div>
              ) : (
                filteredRows.map(({ task, visibleSubtasks }) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    visibleSubtasks={visibleSubtasks}
                    activeTarget={drawerTarget}
                    draggingItem={draggingItem}
                    dropTarget={dropTarget}
                    onStartDrag={handleStartDrag}
                    onToggleTask={handleToggleTask}
                    onToggleCollapse={handleToggleCollapse}
                    onDeleteTask={handleDeleteTask}
                    onToggleSubtask={handleToggleSubtask}
                    onDeleteSubtask={handleDeleteSubtask}
                    onAddSubtask={handleAddSubtask}
                    onOpenComments={(taskId, subtaskId) =>
                      setDrawerTarget({ taskId, subtaskId })
                    }
                  />
                ))
              )}
            </section>
          </>
        )}
      </main>

      <ProjectsDrawer
        open={projectsDrawerOpen}
        projects={projects}
        activeProjectId={activeProject?.id ?? null}
        userEmail={user?.email}
        loading={loadingWorkspace}
        error={cloudError}
        onRefresh={() => void handleRefreshProjects()}
        onSelectProject={handleRequestSelectProject}
        onCopyClientLink={(project) => void handleCopyClientLink(project)}
        onRequestCreate={handleRequestCreateProject}
        onRequestDelete={(project) => setDeleteTarget(project)}
        onClose={() => setProjectsDrawerOpen(false)}
      />

      <CreateProjectModal
        open={createModalOpen}
        busy={isCreating}
        onClose={() => setCreateModalOpen(false)}
        onCreate={(title, parsedTasks) => void handleCreateProject(title, parsedTasks)}
      />

      <CommentDrawer
        open={Boolean(activeDrawerData)}
        kicker={activeDrawerData?.kicker ?? ''}
        title={activeDrawerData?.title ?? ''}
        note={activeDrawerData?.note ?? ''}
        comments={activeDrawerData?.comments ?? []}
        authorName={authorName}
        onAuthorChange={setAuthorName}
        onAddComment={handleAddComment}
        onToggleResolve={(commentId) => void handleToggleResolveComment(commentId)}
        onDeleteComment={(commentId) => void handleDeleteComment(commentId)}
        canModerate
        commentsEnabled
        posting={postingComment}
        onClose={() => setDrawerTarget(null)}
      />

      <PasteModal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        onImport={handleImportParsed}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        tone="danger"
        busy={isDeleting}
        busyLabel="Deleting..."
        title="Delete project permanently?"
        description={
          deleteTarget
            ? `This deletes "${deleteTarget.title}", its tasks, and all comments. Its private client share link will stop working immediately.`
            : ''
        }
        confirmLabel="Delete Project"
        onConfirm={() => void handleConfirmDeleteProject()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={rotateConfirmOpen}
        tone="danger"
        busy={isRotatingLink}
        busyLabel="Resetting link..."
        title="Reset private client link?"
        description="This generates a brand-new private link for this project and immediately disables the old link. Anyone using the previous link will lose access."
        confirmLabel="Reset Link"
        onConfirm={() => void handleConfirmRotateLink()}
        onCancel={() => setRotateConfirmOpen(false)}
      />

      <ConfirmDialog
        open={driveBackupConfirmOpen}
        tone="primary"
        busy={isBackingUpDrive}
        busyLabel="Backing up..."
        title="Back up project to Google Drive?"
        description={
          activeProject
            ? `This saves a private JSON backup copy of "${hydratedState.title || activeProject.title}" inside your ClientCheck Projects folder on Google Drive.`
            : ''
        }
        confirmLabel="Back up to Drive"
        onConfirm={() => void handleConfirmBackupToDrive()}
        onCancel={() => setDriveBackupConfirmOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(discardTarget)}
        tone="danger"
        title="Discard unsaved changes?"
        description={
          discardTarget?.kind === 'signout'
            ? 'You have unsaved edits in your current project. Signing out now will discard those local changes.'
            : discardTarget?.kind === 'create'
              ? 'You have unsaved edits in your current project. Creating a new project now will discard those unsaved changes.'
              : 'You have unsaved edits in your current project. Switching projects now will discard those unsaved changes.'
        }
        confirmLabel={
          discardTarget?.kind === 'signout'
            ? 'Discard & Sign Out'
            : discardTarget?.kind === 'create'
              ? 'Discard & Continue'
              : 'Discard & Switch'
        }
        onConfirm={handleConfirmDiscard}
        onCancel={() => setDiscardTarget(null)}
      />

      {draggingItem && dragPointer && (
        <div
          aria-hidden="true"
          style={{
            left: Math.min(window.innerWidth - 220, dragPointer.x + 14),
            top: Math.max(12, Math.min(window.innerHeight - 52, dragPointer.y + 12)),
          }}
          className="pointer-events-none fixed z-50 flex max-w-[260px] items-center gap-2 rounded-lg border border-indigo-400 bg-white/95 px-3 py-2 text-[13px] font-medium text-slate-900 shadow-xl shadow-slate-900/15 backdrop-blur-xs"
        >
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
          <span className="truncate">{draggingLabel}</span>
        </div>
      )}

      <ToastContainer toasts={toasts} />
    </div>
  );
}

export default function App() {
  const [clientShareToken] = useState<string | null>(() => extractShareTokenFromLocation());

  // Zero-login private client view when opened via /p/<shareToken> or ?p=<shareToken>
  if (clientShareToken) {
    return <ClientProjectView shareToken={clientShareToken} />;
  }

  return <OwnerWorkspace />;
}
