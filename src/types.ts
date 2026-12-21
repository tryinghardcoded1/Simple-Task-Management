export interface CommentItem {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  resolved: boolean;
  isOwner?: boolean;
}

export interface Subtask {
  id: string;
  title: string;
  note: string;
  completed: boolean;
  comments: CommentItem[];
}

export interface TaskItem {
  id: string;
  title: string;
  note: string;
  completed: boolean;
  collapsed: boolean;
  comments: CommentItem[];
  subtasks: Subtask[];
}

export interface ChecklistState {
  title: string;
  tasks: TaskItem[];
}

export type FilterMode = 'all' | 'remaining' | 'completed';

export interface DrawerTarget {
  taskId: string;
  subtaskId: string | null;
}

export interface ParsedSubtask {
  title: string;
  note: string;
  completed: boolean;
}

export interface ParsedTask {
  title: string;
  note: string;
  completed: boolean;
  subtasks: ParsedSubtask[];
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'default' | 'error';
}

export interface DriveFolderInfo {
  id: string;
  name: string;
  webViewLink?: string;
}

export interface DriveProjectSummary {
  id: string;
  name: string;
  title: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
}

export interface ProjectSummary {
  id: string;
  ownerUid: string;
  shareToken: string;
  title: string;
  clientCommentsEnabled: boolean;
  completedCount: number;
  totalCount: number;
  openCommentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedProjectInfo {
  shareToken: string;
  projectId: string;
  title: string;
  clientCommentsEnabled: boolean;
  completedCount: number;
  totalCount: number;
  openCommentCount: number;
  updatedAt: string;
}
