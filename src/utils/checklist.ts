import type {
  ChecklistState,
  CommentItem,
  FilterMode,
  ParsedTask,
  Subtask,
  TaskItem,
} from '../types';

export const STORAGE_KEY = 'clientcheck_state_v1';
export const AUTHOR_STORAGE_KEY = 'clientcheck_author_v1';
export const SHARE_HASH_PREFIX = '#data=';

export const SAMPLE_TEMPLATE = `1. Brand Assets & Copy :: Please share everything in the project Drive folder
  - [x] Upload primary & monochrome SVG logos :: Transparent background
  - [ ] Provide brand color hex codes & typography licenses
  - [ ] Finalize homepage hero headline and subcopy

2. Domain, Hosting & Integrations
  - [ ] Confirm registrar access (Cloudflare / Namecheap)
  - [ ] Share Google Analytics 4 measurement ID
  - [ ] Approve privacy policy & cookie banner wording :: Legal review

3. Staging Review & Sign-Off
  - [ ] Test desktop and mobile navigation
  - [ ] Submit final feedback before go-live`;

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function createDemoState(nowMs = Date.now()): ChecklistState {
  return {
    title: 'Website Redesign — Client Onboarding & Launch',
    tasks: [
      {
        id: 't_brand_assets',
        title: 'Brand Assets & Content Handoff',
        note: 'Please upload high-res files to the shared project folder',
        completed: true,
        collapsed: false,
        comments: [
          {
            id: 'c_brand_1',
            author: 'Maya (Client)',
            text: 'Uploaded the full SVG logo pack and brand book PDF this morning!',
            createdAt: new Date(nowMs - 86_400_000 * 2).toISOString(),
            resolved: true,
          },
        ],
        subtasks: [
          {
            id: 's_brand_1',
            title: 'Primary & monochrome SVG logos',
            note: 'Vector format preferred',
            completed: true,
            comments: [],
          },
          {
            id: 's_brand_2',
            title: 'Approved team headshots & bios',
            note: '',
            completed: true,
            comments: [],
          },
        ],
      },
      {
        id: 't_staging_review',
        title: 'Staging Site Review & Copy Sign-Off',
        note: 'Select any row or subtask to leave feedback',
        completed: false,
        collapsed: false,
        comments: [
          {
            id: 'c_staging_1',
            author: 'Alex (Client)',
            text: 'Hero section looks crisp on desktop. Checking mobile spacing with the team today.',
            createdAt: new Date(nowMs - 3_600_000 * 5).toISOString(),
            resolved: false,
          },
        ],
        subtasks: [
          {
            id: 's_staging_1',
            title: 'Review pricing table tiers and CTA copy',
            note: 'Check annual vs. monthly toggle labels',
            completed: true,
            comments: [],
          },
          {
            id: 's_staging_2',
            title: 'Verify contact form notifications',
            note: 'Test submissions route to hello@company.com',
            completed: false,
            comments: [
              {
                id: 'c_staging_sub_1',
                author: 'Client',
                text: 'Can we also CC our sales alias on form submissions?',
                createdAt: new Date(nowMs - 3_600_000 * 2).toISOString(),
                resolved: false,
              },
            ],
          },
          {
            id: 's_staging_3',
            title: 'Approve mobile & tablet layout',
            note: '',
            completed: false,
            comments: [],
          },
        ],
      },
      {
        id: 't_dns_launch',
        title: 'DNS & Launch Readiness',
        note: 'Scheduled for Friday 9:00 AM',
        completed: false,
        collapsed: false,
        comments: [],
        subtasks: [
          {
            id: 's_dns_1',
            title: 'Confirm Cloudflare DNS access',
            note: '',
            completed: false,
            comments: [],
          },
          {
            id: 's_dns_2',
            title: 'Confirm GA4 tracking ID',
            note: '',
            completed: true,
            comments: [],
          },
        ],
      },
    ],
  };
}

export function splitInlineNote(raw: string): { title: string; note: string } {
  const idx = raw.indexOf('::');
  if (idx === -1) {
    return { title: raw.trim(), note: '' };
  }
  return {
    title: raw.slice(0, idx).trim(),
    note: raw.slice(idx + 2).trim(),
  };
}

function stripLineMarker(trimmed: string): { text: string; completed: boolean } {
  let rest = trimmed;
  let completed = false;

  // Strip optional leading bullet or numbered prefix (e.g. "- ", "* ", "• ", "1. ", "1) ")
  rest = rest.replace(/^(?:[-*•+]\s+|\d+[.)]\s+)/, '');

  // Strip optional markdown checkbox "[ ]" / "[x]" / "[X]"
  const checkboxMatch = rest.match(/^\[([ xX])\]\s*(.*)$/);
  if (checkboxMatch) {
    completed = checkboxMatch[1].toLowerCase() === 'x';
    rest = checkboxMatch[2];
  }

  return { text: rest.trim(), completed };
}

function classifyOutlineLine(trimmed: string): {
  kind: 'heading' | 'numbered' | 'checkbox' | 'bullet' | 'plain';
  text: string;
  completed: boolean;
} {
  if (/^#{1,4}\s+/.test(trimmed)) {
    const stripped = trimmed.replace(/^#{1,4}\s+/, '');
    const { text, completed } = stripLineMarker(stripped);
    return { kind: 'heading', text, completed };
  }

  if (/^\d+[.)]\s+/.test(trimmed)) {
    const { text, completed } = stripLineMarker(trimmed);
    return { kind: 'numbered', text, completed };
  }

  if (/^(?:[-*•+]\s+)?\[[ xX]\]\s*/.test(trimmed)) {
    const { text, completed } = stripLineMarker(trimmed);
    return { kind: 'checkbox', text, completed };
  }

  if (/^[-*•+]\s+/.test(trimmed)) {
    const { text, completed } = stripLineMarker(trimmed);
    return { kind: 'bullet', text, completed };
  }

  return { kind: 'plain', text: trimmed, completed: false };
}

export function parseChecklistOutline(rawInput: string): ParsedTask[] {
  const lines = rawInput.replace(/\r\n/g, '\n').split('\n');
  const classifiedLines = lines
    .map((rawLine) => {
      if (!rawLine.trim()) return null;
      const expandedIndent = rawLine.replace(/\t/g, '  ');
      const leadingSpaces = expandedIndent.length - expandedIndent.trimStart().length;
      const isIndented = leadingSpaces >= 2;
      const trimmed = rawLine.trim();
      return { isIndented, ...classifyOutlineLine(trimmed) };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  // When top-level numbered items exist (e.g., "1. Epic Signs"), treat numbered lines
  // (and markdown headings) as main tasks and non-indented lines underneath as subtasks.
  const hasNumberedSections = classifiedLines.some(
    (entry) => !entry.isIndented && entry.kind === 'numbered'
  );

  const result: ParsedTask[] = [];
  let currentTask: ParsedTask | null = null;
  let currentTaskIsBullet = false;

  for (const entry of classifiedLines) {
    const { title, note } = splitInlineNote(entry.text);
    if (!title) continue;

    if (entry.isIndented && currentTask) {
      currentTask.subtasks.push({ title, note, completed: entry.completed });
      continue;
    }

    if (entry.kind === 'heading' || entry.kind === 'numbered') {
      currentTask = { title, note, completed: entry.completed, subtasks: [] };
      currentTaskIsBullet = false;
      result.push(currentTask);
      continue;
    }

    if (hasNumberedSections && currentTask) {
      currentTask.subtasks.push({ title, note, completed: entry.completed });
      continue;
    }

    if (entry.kind === 'checkbox' && currentTask && !currentTaskIsBullet) {
      currentTask.subtasks.push({ title, note, completed: entry.completed });
      continue;
    }

    currentTask = { title, note, completed: entry.completed, subtasks: [] };
    currentTaskIsBullet = entry.kind === 'bullet';
    result.push(currentTask);
  }

  return result;
}

export const MAX_SUBTASKS_PER_TASK = 50;

export type DragItem =
  | { kind: 'task'; taskId: string }
  | { kind: 'subtask'; taskId: string; subtaskId: string };

export type DropTarget =
  | { kind: 'task'; taskId: string; position: 'before' | 'after' | 'into' }
  | { kind: 'subtask'; taskId: string; subtaskId: string; position: 'before' | 'after' };

export type MoveResult =
  | { ok: true; tasks: TaskItem[]; flattenedCount: number }
  | { ok: false; reason: 'noop' | 'limit' | 'missing' };

export function moveChecklistItem(
  tasks: TaskItem[],
  source: DragItem,
  target: DropTarget
): MoveResult {
  // Guard self-drops and invalid cycles
  if (source.kind === 'task' && target.taskId === source.taskId) {
    return { ok: false, reason: 'noop' };
  }
  if (
    source.kind === 'subtask' &&
    target.kind === 'subtask' &&
    source.taskId === target.taskId &&
    source.subtaskId === target.subtaskId
  ) {
    return { ok: false, reason: 'noop' };
  }
  if (
    source.kind === 'subtask' &&
    target.kind === 'task' &&
    target.position === 'into' &&
    source.taskId === target.taskId
  ) {
    return { ok: false, reason: 'noop' };
  }

  const cloneTasks = (): TaskItem[] =>
    tasks.map((t) => ({
      ...t,
      subtasks: t.subtasks.map((s) => ({ ...s })),
    }));

  const next = cloneTasks();

  if (source.kind === 'task') {
    const srcIdx = next.findIndex((t) => t.id === source.taskId);
    if (srcIdx === -1) return { ok: false, reason: 'missing' };
    const srcTask = next[srcIdx];

    if (target.kind === 'task' && (target.position === 'before' || target.position === 'after')) {
      const [removed] = next.splice(srcIdx, 1);
      const tgtIdx = next.findIndex((t) => t.id === target.taskId);
      if (tgtIdx === -1) return { ok: false, reason: 'missing' };
      const insertAt = target.position === 'before' ? tgtIdx : tgtIdx + 1;
      if (insertAt === srcIdx) return { ok: false, reason: 'noop' };
      next.splice(insertAt, 0, removed);
      return { ok: true, tasks: next, flattenedCount: 0 };
    }

    // Demote task (and any nested subtasks) into target task's subtasks
    const tgtTask = next.find((t) => t.id === target.taskId);
    if (!tgtTask) return { ok: false, reason: 'missing' };
    const newEntries: Subtask[] = [
      {
        id: srcTask.id,
        title: srcTask.title,
        note: srcTask.note,
        completed: srcTask.completed,
        comments: srcTask.comments,
      },
      ...srcTask.subtasks,
    ];
    if (tgtTask.subtasks.length + newEntries.length > MAX_SUBTASKS_PER_TASK) {
      return { ok: false, reason: 'limit' };
    }

    next.splice(srcIdx, 1);
    const updatedTarget = next.find((t) => t.id === target.taskId)!;
    if (target.kind === 'subtask') {
      const subIdx = updatedTarget.subtasks.findIndex((s) => s.id === target.subtaskId);
      if (subIdx === -1) return { ok: false, reason: 'missing' };
      const insertAt = target.position === 'before' ? subIdx : subIdx + 1;
      updatedTarget.subtasks.splice(insertAt, 0, ...newEntries);
    } else {
      updatedTarget.subtasks.push(...newEntries);
    }
    updatedTarget.collapsed = false;
    return { ok: true, tasks: next, flattenedCount: srcTask.subtasks.length };
  }

  // source.kind === 'subtask'
  const srcParent = next.find((t) => t.id === source.taskId);
  if (!srcParent) return { ok: false, reason: 'missing' };
  const srcSubIdx = srcParent.subtasks.findIndex((s) => s.id === source.subtaskId);
  if (srcSubIdx === -1) return { ok: false, reason: 'missing' };

  if (target.kind === 'task' && (target.position === 'before' || target.position === 'after')) {
    // Promote subtask to a main task at target position
    const [removedSub] = srcParent.subtasks.splice(srcSubIdx, 1);
    const tgtIdx = next.findIndex((t) => t.id === target.taskId);
    if (tgtIdx === -1) return { ok: false, reason: 'missing' };
    const promoted: TaskItem = {
      id: removedSub.id,
      title: removedSub.title,
      note: removedSub.note,
      completed: removedSub.completed,
      collapsed: false,
      comments: removedSub.comments,
      subtasks: [],
    };
    const insertAt = target.position === 'before' ? tgtIdx : tgtIdx + 1;
    next.splice(insertAt, 0, promoted);
    return { ok: true, tasks: next, flattenedCount: 0 };
  }

  const tgtParent = next.find((t) => t.id === target.taskId);
  if (!tgtParent) return { ok: false, reason: 'missing' };
  const sameParent = srcParent.id === tgtParent.id;
  if (!sameParent && tgtParent.subtasks.length + 1 > MAX_SUBTASKS_PER_TASK) {
    return { ok: false, reason: 'limit' };
  }

  const [removedSub] = srcParent.subtasks.splice(srcSubIdx, 1);
  if (target.kind === 'task') {
    tgtParent.subtasks.push(removedSub);
  } else {
    const tgtSubIdx = tgtParent.subtasks.findIndex((s) => s.id === target.subtaskId);
    if (tgtSubIdx === -1) return { ok: false, reason: 'missing' };
    const insertAt = target.position === 'before' ? tgtSubIdx : tgtSubIdx + 1;
    if (sameParent && insertAt === srcSubIdx) {
      return { ok: false, reason: 'noop' };
    }
    tgtParent.subtasks.splice(insertAt, 0, removedSub);
  }
  tgtParent.collapsed = false;
  return { ok: true, tasks: next, flattenedCount: 0 };
}

export function parsedTasksToTaskItems(parsed: ParsedTask[]): TaskItem[] {
  return parsed.map((pt) => ({
    id: uid('t'),
    title: pt.title,
    note: pt.note,
    completed: pt.completed,
    collapsed: false,
    comments: [],
    subtasks: pt.subtasks.map((ps) => ({
      id: uid('s'),
      title: ps.title,
      note: ps.note,
      completed: ps.completed,
      comments: [],
    })),
  }));
}

export function computeProgress(tasks: TaskItem[]): {
  completed: number;
  total: number;
  percent: number;
} {
  let total = 0;
  let completed = 0;

  for (const task of tasks) {
    total += 1;
    if (task.completed) completed += 1;
    for (const sub of task.subtasks) {
      total += 1;
      if (sub.completed) completed += 1;
    }
  }

  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { completed, total, percent };
}

export function countOpenComments(tasks: TaskItem[]): number {
  let count = 0;
  for (const task of tasks) {
    count += task.comments.filter((c) => !c.resolved).length;
    for (const sub of task.subtasks) {
      count += sub.comments.filter((c) => !c.resolved).length;
    }
  }
  return count;
}

export function filterTasks(
  tasks: TaskItem[],
  filter: FilterMode
): Array<{ task: TaskItem; visibleSubtasks: Subtask[] }> {
  if (filter === 'all') {
    return tasks.map((task) => ({ task, visibleSubtasks: task.subtasks }));
  }

  const wantDone = filter === 'completed';
  const filtered: Array<{ task: TaskItem; visibleSubtasks: Subtask[] }> = [];

  for (const task of tasks) {
    const matchingSubtasks = task.subtasks.filter((s) => s.completed === wantDone);
    if (task.completed === wantDone || matchingSubtasks.length > 0) {
      filtered.push({
        task,
        visibleSubtasks: matchingSubtasks,
      });
    }
  }

  return filtered;
}

export function serializeToMarkdown(state: ChecklistState): string {
  const lines: string[] = [];
  const heading = state.title.trim() || 'Untitled Client Checklist';
  lines.push(`# ${heading}`);
  lines.push('');

  state.tasks.forEach((task, idx) => {
    const check = task.completed ? 'x' : ' ';
    const noteSuffix = task.note ? ` :: ${task.note}` : '';
    lines.push(`${idx + 1}. [${check}] ${task.title}${noteSuffix}`);
    for (const sub of task.subtasks) {
      const sCheck = sub.completed ? 'x' : ' ';
      const sNote = sub.note ? ` :: ${sub.note}` : '';
      lines.push(`  - [${sCheck}] ${sub.title}${sNote}`);
    }
    if (idx < state.tasks.length - 1) lines.push('');
  });

  return lines.join('\n');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(base64Url: string): Uint8Array {
  let padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  if (mod > 0) {
    padded += '='.repeat(4 - mod);
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeSharePayload(state: ChecklistState): string {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  return `${SHARE_HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

function isValidComment(value: unknown): value is CommentItem {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.author === 'string' &&
    typeof c.text === 'string' &&
    typeof c.createdAt === 'string' &&
    typeof c.resolved === 'boolean'
  );
}

function isValidSubtask(value: unknown): value is Subtask {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.title === 'string' &&
    typeof s.note === 'string' &&
    typeof s.completed === 'boolean' &&
    Array.isArray(s.comments) &&
    s.comments.every(isValidComment)
  );
}

function isValidTask(value: unknown): value is TaskItem {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    typeof t.title === 'string' &&
    typeof t.note === 'string' &&
    typeof t.completed === 'boolean' &&
    typeof t.collapsed === 'boolean' &&
    Array.isArray(t.comments) &&
    t.comments.every(isValidComment) &&
    Array.isArray(t.subtasks) &&
    t.subtasks.every(isValidSubtask)
  );
}

export function safeValidateState(value: unknown): ChecklistState | null {
  if (!value || typeof value !== 'object') return null;
  const s = value as Record<string, unknown>;
  if (typeof s.title !== 'string' || !Array.isArray(s.tasks)) return null;
  if (!s.tasks.every(isValidTask)) return null;
  return {
    title: s.title,
    tasks: s.tasks,
  };
}

export function decodeSharePayload(hash: string): ChecklistState | null {
  if (!hash || !hash.startsWith(SHARE_HASH_PREFIX)) return null;
  try {
    const encoded = hash.slice(SHARE_HASH_PREFIX.length);
    if (!encoded) return null;
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(json);
    return safeValidateState(parsed);
  } catch {
    return null;
  }
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
