import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckSquare, Lock, MessageSquare } from 'lucide-react';
import { TaskCard } from './TaskCard';
import { CommentDrawer } from './CommentDrawer';
import { ToastContainer } from './ToastContainer';
import {
  createCommentInCloud,
  subscribeToSharedProject,
} from '../lib/firestoreProjects';
import type {
  DrawerTarget,
  FilterMode,
  SharedProjectInfo,
  TaskItem,
  ToastMessage,
} from '../types';
import {
  computeProgress,
  countOpenComments,
  filterTasks,
  formatRelativeTime,
  uid,
} from '../utils/checklist';

interface ClientProjectViewProps {
  shareToken: string;
}

const CLIENT_NAME_KEY = 'clientcheck_client_name_v1';

function loadClientName(): string {
  try {
    return window.localStorage.getItem(CLIENT_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function ClientProjectView({ shareToken }: ClientProjectViewProps) {
  const [info, setInfo] = useState<SharedProjectInfo | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget | null>(null);
  const [clientName, setClientName] = useState(loadClientName);
  const [posting, setPosting] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, tone: 'default' | 'error' = 'default') => {
    const id = uid('toast');
    setToasts((prev) => [...prev, { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(CLIENT_NAME_KEY, clientName);
    } catch {
      // Ignore storage errors.
    }
  }, [clientName]);

  useEffect(() => {
    setLoading(true);
    setMissing(false);
    setError(null);

    const unsubscribe = subscribeToSharedProject(shareToken, {
      onData: (payload) => {
        setInfo(payload.info);
        setTasks(payload.tasks);
        setLoading(false);
        setMissing(false);
      },
      onMissing: () => {
        setInfo(null);
        setTasks([]);
        setLoading(false);
        setMissing(true);
      },
      onError: () => {
        setError('Could not load this project right now. Please try refreshing the page.');
        setLoading(false);
      },
    });

    return unsubscribe;
  }, [shareToken]);

  const tasksWithLocalCollapse = useMemo(
    () => tasks.map((t) => ({ ...t, collapsed: collapsedIds.has(t.id) })),
    [tasks, collapsedIds]
  );

  const progress = useMemo(() => computeProgress(tasks), [tasks]);
  const openComments = useMemo(() => countOpenComments(tasks), [tasks]);
  const filteredRows = useMemo(
    () => filterTasks(tasksWithLocalCollapse, filter),
    [tasksWithLocalCollapse, filter]
  );
  const isComplete = progress.total > 0 && progress.completed === progress.total;

  const activeDrawerData = useMemo(() => {
    if (!drawerTarget) return null;
    const task = tasks.find((t) => t.id === drawerTarget.taskId);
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
  }, [drawerTarget, tasks]);

  const handleToggleCollapse = (taskId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const handleAddComment = async (text: string) => {
    if (!drawerTarget || !info?.clientCommentsEnabled) return;
    setPosting(true);
    try {
      await createCommentInCloud(shareToken, {
        taskId: drawerTarget.taskId,
        subtaskId: drawerTarget.subtaskId,
        author: clientName.trim() || 'Client',
        text,
        isOwner: false,
      });
      pushToast('Comment posted');
    } catch {
      pushToast('Could not post your comment. Please try again.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const filterOptions: Array<{ id: FilterMode; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'remaining', label: 'Remaining' },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white"
              aria-hidden="true"
            >
              <CheckSquare className="h-[18px] w-[18px]" strokeWidth={2.25} />
            </span>
            <span className="font-display text-[17px] font-bold tracking-tight">
              ClientCheck
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-600">
            <Lock className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            Private client view
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
        {loading ? (
          <div className="space-y-4" aria-label="Loading project">
            <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-6">
              <div className="h-7 w-2/3 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-1/3 rounded bg-slate-200/80" />
              <div className="mt-6 h-2.5 w-full rounded-full bg-slate-200/80" />
            </div>
            {[0, 1].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="h-5 w-1/2 rounded bg-slate-200" />
                <div className="mt-3 h-4 w-3/4 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <section className="rounded-2xl border border-red-200 bg-white px-6 py-14 text-center">
            <h1 className="font-display text-[19px] font-bold text-slate-900">
              Unable to load project
            </h1>
            <p className="mt-2 text-[14px] text-slate-600">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-indigo-600 px-4 py-2 text-[13.5px] font-medium text-white hover:bg-indigo-700"
            >
              Reload Page
            </button>
          </section>
        ) : missing || !info ? (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <Lock className="mx-auto mb-3 h-7 w-7 text-slate-300" aria-hidden="true" />
            <h1 className="font-display text-[20px] font-bold text-slate-900">
              This project link is unavailable
            </h1>
            <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-slate-500">
              The link may be incorrect, revoked, or deleted by the project owner. Please ask them
              for an updated share link.
            </p>
          </section>
        ) : (
          <>
            <section
              aria-label="Project progress overview"
              className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
            >
              <div className="mb-5">
                <h1 className="font-display text-[22px] sm:text-[26px] font-bold leading-snug tracking-tight text-slate-900 break-words">
                  {info.title}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-slate-500">
                  <span>Updated {formatRelativeTime(info.updatedAt)}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="tabular-nums">
                    {openComments} {openComments === 1 ? 'open comment' : 'open comments'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <MessageSquare className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                    {info.clientCommentsEnabled
                      ? 'Select any row to add a comment'
                      : 'Comments are currently paused'}
                  </span>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="mb-2.5 flex items-baseline justify-between gap-3">
                  <p className="text-[13.5px] font-medium text-slate-600 tabular-nums">
                    <strong className="font-semibold text-slate-900">{progress.completed}</strong>{' '}
                    of <strong className="font-semibold text-slate-900">{progress.total}</strong>{' '}
                    items completed
                    {isComplete ? ' — All done' : ''}
                  </p>
                  <span
                    className={`font-display text-xl font-bold tracking-tight tabular-nums ${
                      isComplete ? 'text-emerald-700' : 'text-indigo-600'
                    }`}
                  >
                    {progress.percent}%
                  </span>
                </div>

                <div
                  className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80"
                  role="progressbar"
                  aria-valuenow={progress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Checklist completion progress"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                      isComplete ? 'bg-emerald-600' : 'bg-indigo-600'
                    }`}
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            </section>

            {/* Controls */}
            <section
              aria-label="Checklist filters"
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
                  onClick={() => setCollapsedIds(new Set())}
                  className="min-h-[38px] sm:min-h-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() => setCollapsedIds(new Set(tasks.map((t) => t.id)))}
                  className="min-h-[38px] sm:min-h-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  Collapse All
                </button>
              </div>
            </section>

            {/* Read-only Tasks + Comment Triggers */}
            <section aria-label="Project tasks" className="space-y-3">
              {tasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                  <p className="text-[14px] font-semibold text-slate-800">
                    No tasks added yet
                  </p>
                  <p className="mt-1 text-[13px] text-slate-500">
                    Tasks will appear here automatically once added.
                  </p>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                  <p className="text-[14px] font-semibold text-slate-800">
                    No {filter} items
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="mt-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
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
                    readOnly
                    onToggleCollapse={handleToggleCollapse}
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

      <CommentDrawer
        open={Boolean(activeDrawerData)}
        kicker={activeDrawerData?.kicker ?? ''}
        title={activeDrawerData?.title ?? ''}
        note={activeDrawerData?.note ?? ''}
        comments={activeDrawerData?.comments ?? []}
        authorName={clientName}
        onAuthorChange={setClientName}
        onAddComment={handleAddComment}
        canModerate={false}
        commentsEnabled={Boolean(info?.clientCommentsEnabled)}
        posting={posting}
        onClose={() => setDrawerTarget(null)}
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
