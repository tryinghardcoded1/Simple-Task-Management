import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebaseAuth';
import type {
  ChecklistState,
  CommentItem,
  ProjectSummary,
  SharedProjectInfo,
  Subtask,
  TaskItem,
} from '../types';
import { computeProgress, countOpenComments } from '../utils/checklist';

// Validation constants synchronized verbatim with firebase-blueprint.json
export const LIMITS = {
  TITLE_MAX: 180,
  TASK_TITLE_MAX: 240,
  TASK_NOTE_MAX: 600,
  SUBTASKS_MAX: 50,
  COMMENT_AUTHOR_MAX: 60,
  COMMENT_TEXT_MAX: 1500,
  PROJECTS_QUERY_LIMIT: 50,
  TASKS_QUERY_LIMIT: 100,
  COMMENTS_QUERY_LIMIT: 200,
} as const;

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidShareTokenFormat(token: string): boolean {
  return token.length >= 24 && token.length <= 64 && SAFE_ID_PATTERN.test(token);
}

function generateRandomToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateProjectId(): string {
  return `p_${generateRandomToken(12)}`;
}

export function generateShareToken(): string {
  return generateRandomToken(24); // 32 URL-safe chars (192 bits of entropy)
}

export function sanitizeId(id: string, fallbackPrefix = 'id'): string {
  if (id && id.length <= 128 && SAFE_ID_PATTERN.test(id)) {
    return id;
  }
  return `${fallbackPrefix}_${generateRandomToken(9)}`;
}

function timestampToIso(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value) {
    try {
      return (value as Timestamp).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function clamp(str: string, max: number): string {
  return str.trim().slice(0, max);
}

export function buildClientShareUrl(shareToken: string): string {
  return `${window.location.origin}/p/${encodeURIComponent(shareToken)}`;
}

export function extractShareTokenFromLocation(): string | null {
  const pathMatch = window.location.pathname.match(/^\/p\/([a-zA-Z0-9_-]+)\/?$/);
  if (pathMatch && isValidShareTokenFormat(pathMatch[1])) {
    return pathMatch[1];
  }
  const params = new URLSearchParams(window.location.search);
  const queryToken = params.get('p');
  if (queryToken && isValidShareTokenFormat(queryToken)) {
    return queryToken;
  }
  return null;
}

interface RawSubtask {
  id?: string;
  title?: string;
  note?: string;
  completed?: boolean;
}

interface RawTask {
  ownerUid?: string;
  title?: string;
  note?: string;
  completed?: boolean;
  collapsed?: boolean;
  order?: number;
  subtasks?: RawSubtask[];
}

interface RawComment {
  taskId?: string;
  subtaskId?: string;
  author?: string;
  text?: string;
  resolved?: boolean;
  isOwner?: boolean;
  createdAt?: unknown;
}

function mergeTasksAndComments(
  taskDocs: Array<{ id: string; data: RawTask }>,
  commentDocs: Array<{ id: string; data: RawComment }>
): TaskItem[] {
  const taskCommentsMap = new Map<string, CommentItem[]>();
  const subtaskCommentsMap = new Map<string, CommentItem[]>();

  for (const { id, data } of commentDocs) {
    const item: CommentItem = {
      id,
      author: typeof data.author === 'string' ? data.author : 'Client',
      text: typeof data.text === 'string' ? data.text : '',
      resolved: Boolean(data.resolved),
      isOwner: Boolean(data.isOwner),
      createdAt: timestampToIso(data.createdAt),
    };
    const tId = typeof data.taskId === 'string' ? data.taskId : '';
    const sId = typeof data.subtaskId === 'string' ? data.subtaskId : '';
    if (sId) {
      const key = `${tId}::${sId}`;
      const list = subtaskCommentsMap.get(key) || [];
      list.push(item);
      subtaskCommentsMap.set(key, list);
    } else if (tId) {
      const list = taskCommentsMap.get(tId) || [];
      list.push(item);
      taskCommentsMap.set(tId, list);
    }
  }

  return taskDocs.map(({ id, data }) => {
    const rawSubs = Array.isArray(data.subtasks) ? data.subtasks : [];
    const subtasks: Subtask[] = rawSubs.slice(0, LIMITS.SUBTASKS_MAX).map((sub, idx) => {
      const subId = typeof sub.id === 'string' && sub.id ? sub.id : `s_${idx}`;
      return {
        id: subId,
        title: typeof sub.title === 'string' ? sub.title : '',
        note: typeof sub.note === 'string' ? sub.note : '',
        completed: Boolean(sub.completed),
        comments: subtaskCommentsMap.get(`${id}::${subId}`) || [],
      };
    });

    return {
      id,
      title: typeof data.title === 'string' ? data.title : '',
      note: typeof data.note === 'string' ? data.note : '',
      completed: Boolean(data.completed),
      collapsed: Boolean(data.collapsed),
      comments: taskCommentsMap.get(id) || [],
      subtasks,
    };
  });
}

function sanitizeSubtasksForWrite(subtasks: Subtask[]): RawSubtask[] {
  return subtasks.slice(0, LIMITS.SUBTASKS_MAX).map((sub) => ({
    id: sanitizeId(sub.id, 's'),
    title: clamp(sub.title, LIMITS.TASK_TITLE_MAX) || 'Untitled subtask',
    note: clamp(sub.note, LIMITS.TASK_NOTE_MAX),
    completed: Boolean(sub.completed),
  }));
}

export async function listOwnerProjects(ownerUid: string): Promise<ProjectSummary[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', ownerUid),
      limit(LIMITS.PROJECTS_QUERY_LIMIT)
    );
    const snap = await getDocs(q);
    const items: ProjectSummary[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerUid: String(d.ownerUid || ownerUid),
        shareToken: String(d.shareToken || ''),
        title: String(d.title || 'Untitled Project'),
        clientCommentsEnabled: Boolean(d.clientCommentsEnabled),
        completedCount: Number(d.completedCount || 0),
        totalCount: Number(d.totalCount || 0),
        openCommentCount: Number(d.openCommentCount || 0),
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
    });
    items.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createProjectInCloud(
  ownerUid: string,
  initialState: ChecklistState
): Promise<ProjectSummary> {
  const projectId = generateProjectId();
  const shareToken = generateShareToken();
  const title = clamp(initialState.title, LIMITS.TITLE_MAX) || 'Untitled Client Checklist';
  const normalizedTasks = initialState.tasks.slice(0, LIMITS.TASKS_QUERY_LIMIT).map((t) => ({
    ...t,
    id: sanitizeId(t.id, 't'),
    subtasks: t.subtasks.slice(0, LIMITS.SUBTASKS_MAX).map((s) => ({
      ...s,
      id: sanitizeId(s.id, 's'),
    })),
  }));
  const progress = computeProgress(normalizedTasks);
  const openComments = countOpenComments(normalizedTasks);

  const projectRef = doc(db, 'projects', projectId);
  const sharedRef = doc(db, 'sharedProjects', shareToken);

  try {
    const batch = writeBatch(db);
    batch.set(projectRef, {
      ownerUid,
      shareToken,
      title,
      clientCommentsEnabled: true,
      completedCount: progress.completed,
      totalCount: progress.total,
      openCommentCount: openComments,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(sharedRef, {
      projectId,
      ownerUid,
      title,
      clientCommentsEnabled: true,
      completedCount: progress.completed,
      totalCount: progress.total,
      openCommentCount: openComments,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    normalizedTasks.forEach((task, idx) => {
      const taskRef = doc(db, 'sharedProjects', shareToken, 'tasks', task.id);
      batch.set(taskRef, {
        ownerUid,
        title: clamp(task.title, LIMITS.TASK_TITLE_MAX) || 'Untitled task',
        note: clamp(task.note, LIMITS.TASK_NOTE_MAX),
        completed: Boolean(task.completed),
        collapsed: Boolean(task.collapsed),
        order: idx,
        subtasks: sanitizeSubtasksForWrite(task.subtasks),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    const nowIso = new Date().toISOString();
    return {
      id: projectId,
      ownerUid,
      shareToken,
      title,
      clientCommentsEnabled: true,
      completedCount: progress.completed,
      totalCount: progress.total,
      openCommentCount: openComments,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${projectId}`);
  }
}

export async function saveProjectTasksInCloud(
  ownerUid: string,
  project: ProjectSummary,
  nextState: ChecklistState,
  existingTaskIds: string[]
): Promise<ProjectSummary> {
  const title = clamp(nextState.title, LIMITS.TITLE_MAX) || 'Untitled Client Checklist';
  const tasks = nextState.tasks.slice(0, LIMITS.TASKS_QUERY_LIMIT);
  const progress = computeProgress(tasks);
  const openComments = countOpenComments(tasks);

  const projectRef = doc(db, 'projects', project.id);
  const sharedRef = doc(db, 'sharedProjects', project.shareToken);
  const existingSet = new Set(existingTaskIds);
  const nextSet = new Set<string>();

  try {
    const batch = writeBatch(db);
    batch.update(projectRef, {
      title,
      completedCount: progress.completed,
      totalCount: progress.total,
      openCommentCount: openComments,
      updatedAt: serverTimestamp(),
    });
    batch.update(sharedRef, {
      title,
      completedCount: progress.completed,
      totalCount: progress.total,
      openCommentCount: openComments,
      updatedAt: serverTimestamp(),
    });

    tasks.forEach((task, idx) => {
      const taskId = sanitizeId(task.id, 't');
      nextSet.add(taskId);
      const taskRef = doc(db, 'sharedProjects', project.shareToken, 'tasks', taskId);
      if (existingSet.has(taskId)) {
        batch.update(taskRef, {
          title: clamp(task.title, LIMITS.TASK_TITLE_MAX) || 'Untitled task',
          note: clamp(task.note, LIMITS.TASK_NOTE_MAX),
          completed: Boolean(task.completed),
          collapsed: Boolean(task.collapsed),
          order: idx,
          subtasks: sanitizeSubtasksForWrite(task.subtasks),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(taskRef, {
          ownerUid,
          title: clamp(task.title, LIMITS.TASK_TITLE_MAX) || 'Untitled task',
          note: clamp(task.note, LIMITS.TASK_NOTE_MAX),
          completed: Boolean(task.completed),
          collapsed: Boolean(task.collapsed),
          order: idx,
          subtasks: sanitizeSubtasksForWrite(task.subtasks),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    for (const oldId of existingSet) {
      if (!nextSet.has(oldId)) {
        batch.delete(doc(db, 'sharedProjects', project.shareToken, 'tasks', oldId));
      }
    }

    await batch.commit();
    return {
      ...project,
      title,
      completedCount: progress.completed,
      totalCount: progress.total,
      openCommentCount: openComments,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `sharedProjects/${project.shareToken}`);
  }
}

export async function toggleClientCommentsSetting(
  project: ProjectSummary,
  enabled: boolean
): Promise<ProjectSummary> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'projects', project.id), {
      clientCommentsEnabled: enabled,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'sharedProjects', project.shareToken), {
      clientCommentsEnabled: enabled,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      ...project,
      clientCommentsEnabled: enabled,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${project.id}`);
  }
}

export async function rotateProjectShareToken(
  ownerUid: string,
  project: ProjectSummary
): Promise<ProjectSummary> {
  const newShareToken = generateShareToken();
  const oldShareToken = project.shareToken;

  try {
    const [tasksSnap, commentsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'sharedProjects', oldShareToken, 'tasks'),
          limit(LIMITS.TASKS_QUERY_LIMIT)
        )
      ),
      getDocs(
        query(
          collection(db, 'sharedProjects', oldShareToken, 'comments'),
          limit(LIMITS.COMMENTS_QUERY_LIMIT)
        )
      ),
    ]);

    const batch = writeBatch(db);
    batch.set(doc(db, 'sharedProjects', newShareToken), {
      projectId: project.id,
      ownerUid,
      title: clamp(project.title, LIMITS.TITLE_MAX) || 'Untitled Client Checklist',
      clientCommentsEnabled: project.clientCommentsEnabled,
      completedCount: project.completedCount,
      totalCount: project.totalCount,
      openCommentCount: project.openCommentCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'projects', project.id), {
      shareToken: newShareToken,
      updatedAt: serverTimestamp(),
    });

    tasksSnap.docs.forEach((taskSnap) => {
      const d = taskSnap.data();
      batch.set(doc(db, 'sharedProjects', newShareToken, 'tasks', taskSnap.id), {
        ownerUid,
        title: d.title,
        note: d.note,
        completed: d.completed,
        collapsed: d.collapsed,
        order: d.order,
        subtasks: d.subtasks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    commentsSnap.docs.forEach((commentSnap) => {
      const d = commentSnap.data();
      batch.set(doc(db, 'sharedProjects', newShareToken, 'comments', commentSnap.id), {
        taskId: d.taskId,
        subtaskId: d.subtaskId || '',
        author: d.author,
        text: d.text,
        resolved: Boolean(d.resolved),
        isOwner: Boolean(d.isOwner),
        createdAt: serverTimestamp(),
      });
    });

    await batch.commit();

    // Clean up old share path so the old link stops working immediately
    const deleteBatch = writeBatch(db);
    tasksSnap.docs.forEach((taskSnap) => deleteBatch.delete(taskSnap.ref));
    commentsSnap.docs.forEach((commentSnap) => deleteBatch.delete(commentSnap.ref));
    deleteBatch.delete(doc(db, 'sharedProjects', oldShareToken));
    await deleteBatch.commit();

    return {
      ...project,
      shareToken: newShareToken,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${project.id}`);
  }
}

export async function deleteProjectFromCloud(project: ProjectSummary): Promise<void> {
  const sharedPath = `sharedProjects/${project.shareToken}`;
  try {
    const [tasksSnap, commentsSnap] = await Promise.all([
      getDocs(query(collection(db, sharedPath, 'tasks'), limit(LIMITS.TASKS_QUERY_LIMIT))),
      getDocs(query(collection(db, sharedPath, 'comments'), limit(LIMITS.COMMENTS_QUERY_LIMIT))),
    ]);

    const batch = writeBatch(db);
    tasksSnap.docs.forEach((d) => batch.delete(d.ref));
    commentsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'sharedProjects', project.shareToken));
    batch.delete(doc(db, 'projects', project.id));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${project.id}`);
  }
}

export async function createCommentInCloud(
  shareToken: string,
  payload: {
    taskId: string;
    subtaskId: string | null;
    author: string;
    text: string;
    isOwner: boolean;
  }
): Promise<string> {
  const commentId = `c_${generateRandomToken(10)}`;
  const path = `sharedProjects/${shareToken}/comments/${commentId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'sharedProjects', shareToken, 'comments', commentId), {
      taskId: sanitizeId(payload.taskId, 't'),
      subtaskId: payload.subtaskId ? sanitizeId(payload.subtaskId, 's') : '',
      author: clamp(payload.author, LIMITS.COMMENT_AUTHOR_MAX) || 'Client',
      text: clamp(payload.text, LIMITS.COMMENT_TEXT_MAX),
      resolved: false,
      isOwner: Boolean(payload.isOwner),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return commentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleResolveCommentInCloud(
  shareToken: string,
  commentId: string,
  resolved: boolean
): Promise<void> {
  const path = `sharedProjects/${shareToken}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'sharedProjects', shareToken, 'comments', commentId), {
      resolved,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCommentInCloud(
  shareToken: string,
  commentId: string
): Promise<void> {
  const path = `sharedProjects/${shareToken}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'sharedProjects', shareToken, 'comments', commentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchSharedProjectOnce(
  shareToken: string
): Promise<{ info: SharedProjectInfo; state: ChecklistState; taskIds: string[] } | null> {
  if (!isValidShareTokenFormat(shareToken)) return null;
  const path = `sharedProjects/${shareToken}`;
  try {
    const projectSnap = await getDoc(doc(db, 'sharedProjects', shareToken));
    if (!projectSnap.exists()) return null;
    const d = projectSnap.data();

    const [tasksSnap, commentsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, path, 'tasks'),
          orderBy('order', 'asc'),
          limit(LIMITS.TASKS_QUERY_LIMIT)
        )
      ),
      getDocs(
        query(
          collection(db, path, 'comments'),
          orderBy('createdAt', 'asc'),
          limit(LIMITS.COMMENTS_QUERY_LIMIT)
        )
      ),
    ]);

    const taskDocs = tasksSnap.docs.map((s) => ({ id: s.id, data: s.data() as RawTask }));
    const commentDocs = commentsSnap.docs.map((s) => ({ id: s.id, data: s.data() as RawComment }));
    const tasks = mergeTasksAndComments(taskDocs, commentDocs);

    return {
      info: {
        shareToken,
        projectId: String(d.projectId || ''),
        title: String(d.title || 'Client Checklist'),
        clientCommentsEnabled: Boolean(d.clientCommentsEnabled),
        completedCount: Number(d.completedCount || 0),
        totalCount: Number(d.totalCount || 0),
        openCommentCount: Number(d.openCommentCount || 0),
        updatedAt: timestampToIso(d.updatedAt),
      },
      state: {
        title: String(d.title || 'Client Checklist'),
        tasks,
      },
      taskIds: taskDocs.map((t) => t.id),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeToSharedProject(
  shareToken: string,
  callbacks: {
    onData: (payload: { info: SharedProjectInfo; tasks: TaskItem[]; comments: CommentItem[]; taskIds: string[]; rawTaskDocs: Array<{ id: string; data: RawTask }>; rawCommentDocs: Array<{ id: string; data: RawComment }> }) => void;
    onMissing: () => void;
    onError: (err: unknown) => void;
  }
): Unsubscribe {
  const path = `sharedProjects/${shareToken}`;
  let currentInfo: SharedProjectInfo | null = null;
  let rawTaskDocs: Array<{ id: string; data: RawTask }> = [];
  let rawCommentDocs: Array<{ id: string; data: RawComment }> = [];
  let active = true;

  const emit = () => {
    if (!active || !currentInfo) return;
    const tasks = mergeTasksAndComments(rawTaskDocs, rawCommentDocs);
    const allComments: CommentItem[] = rawCommentDocs.map(({ id, data }) => ({
      id,
      author: typeof data.author === 'string' ? data.author : 'Client',
      text: typeof data.text === 'string' ? data.text : '',
      resolved: Boolean(data.resolved),
      isOwner: Boolean(data.isOwner),
      createdAt: timestampToIso(data.createdAt),
    }));
    callbacks.onData({
      info: currentInfo,
      tasks,
      comments: allComments,
      taskIds: rawTaskDocs.map((t) => t.id),
      rawTaskDocs,
      rawCommentDocs,
    });
  };

  const unsubDoc = onSnapshot(
    doc(db, 'sharedProjects', shareToken),
    (snap) => {
      if (!snap.exists()) {
        currentInfo = null;
        callbacks.onMissing();
        return;
      }
      const d = snap.data();
      currentInfo = {
        shareToken,
        projectId: String(d.projectId || ''),
        title: String(d.title || 'Client Checklist'),
        clientCommentsEnabled: Boolean(d.clientCommentsEnabled),
        completedCount: Number(d.completedCount || 0),
        totalCount: Number(d.totalCount || 0),
        openCommentCount: Number(d.openCommentCount || 0),
        updatedAt: timestampToIso(d.updatedAt),
      };
      emit();
    },
    (error) => callbacks.onError(error)
  );

  const unsubTasks = onSnapshot(
    query(
      collection(db, path, 'tasks'),
      orderBy('order', 'asc'),
      limit(LIMITS.TASKS_QUERY_LIMIT)
    ),
    (snap) => {
      rawTaskDocs = snap.docs.map((s) => ({ id: s.id, data: s.data() as RawTask }));
      emit();
    },
    (error) => callbacks.onError(error)
  );

  const unsubComments = onSnapshot(
    query(
      collection(db, path, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(LIMITS.COMMENTS_QUERY_LIMIT)
    ),
    (snap) => {
      rawCommentDocs = snap.docs.map((s) => ({ id: s.id, data: s.data() as RawComment }));
      emit();
    },
    (error) => callbacks.onError(error)
  );

  return () => {
    active = false;
    unsubDoc();
    unsubTasks();
    unsubComments();
  };
}

export function subscribeToProjectComments(
  shareToken: string,
  onComments: (
    commentsByTask: Map<string, CommentItem[]>,
    commentsBySubtask: Map<string, CommentItem[]>
  ) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `sharedProjects/${shareToken}/comments`;
  return onSnapshot(
    query(
      collection(db, path),
      orderBy('createdAt', 'asc'),
      limit(LIMITS.COMMENTS_QUERY_LIMIT)
    ),
    (snap) => {
      const taskMap = new Map<string, CommentItem[]>();
      const subMap = new Map<string, CommentItem[]>();
      for (const docSnap of snap.docs) {
        const d = docSnap.data() as RawComment;
        const item: CommentItem = {
          id: docSnap.id,
          author: typeof d.author === 'string' ? d.author : 'Client',
          text: typeof d.text === 'string' ? d.text : '',
          resolved: Boolean(d.resolved),
          isOwner: Boolean(d.isOwner),
          createdAt: timestampToIso(d.createdAt),
        };
        const tId = typeof d.taskId === 'string' ? d.taskId : '';
        const sId = typeof d.subtaskId === 'string' ? d.subtaskId : '';
        if (sId) {
          const key = `${tId}::${sId}`;
          const list = subMap.get(key) || [];
          list.push(item);
          subMap.set(key, list);
        } else if (tId) {
          const list = taskMap.get(tId) || [];
          list.push(item);
          taskMap.set(tId, list);
        }
      }
      onComments(taskMap, subMap);
    },
    onError
  );
}
