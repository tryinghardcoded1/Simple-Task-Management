import { useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Check,
  ChevronDown,
  CornerDownRight,
  GripVertical,
  MessageSquare,
  Plus,
  Trash2,
} from 'lucide-react';
import type { DrawerTarget, Subtask, TaskItem } from '../types';
import type { DragItem, DropTarget } from '../utils/checklist';

interface TaskCardProps {
  task: TaskItem;
  visibleSubtasks: Subtask[];
  activeTarget: DrawerTarget | null;
  readOnly?: boolean;
  draggingItem?: DragItem | null;
  dropTarget?: DropTarget | null;
  onStartDrag?: (item: DragItem, label: string, clientX: number, clientY: number) => void;
  onToggleTask?: (taskId: string) => void;
  onToggleCollapse: (taskId: string) => void;
  onDeleteTask?: (taskId: string) => void;
  onToggleSubtask?: (taskId: string, subtaskId: string) => void;
  onDeleteSubtask?: (taskId: string, subtaskId: string) => void;
  onAddSubtask?: (taskId: string, rawText: string) => void;
  onOpenComments: (taskId: string, subtaskId: string | null) => void;
}

function getCommentSummary(count: number, openCount: number): string | null {
  if (count === 0) return null;
  if (openCount === 0) return `${count} resolved`;
  return `${openCount} open`;
}

export function TaskCard({
  task,
  visibleSubtasks,
  activeTarget,
  readOnly = false,
  draggingItem = null,
  dropTarget = null,
  onStartDrag,
  onToggleTask,
  onToggleCollapse,
  onDeleteTask,
  onToggleSubtask,
  onDeleteSubtask,
  onAddSubtask,
  onOpenComments,
}: TaskCardProps) {
  const [subtaskDraft, setSubtaskDraft] = useState('');

  const totalSub = task.subtasks.length;
  const doneSub = task.subtasks.filter((s) => s.completed).length;
  const taskOpenComments = task.comments.filter((c) => !c.resolved).length;
  const taskCommentLabel = getCommentSummary(task.comments.length, taskOpenComments);
  const isTaskActive = activeTarget?.taskId === task.id && activeTarget.subtaskId === null;

  const isDraggingThisTask = draggingItem?.kind === 'task' && draggingItem.taskId === task.id;
  const isDropTaskBefore =
    dropTarget?.kind === 'task' &&
    dropTarget.taskId === task.id &&
    dropTarget.position === 'before';
  const isDropTaskAfter =
    dropTarget?.kind === 'task' &&
    dropTarget.taskId === task.id &&
    dropTarget.position === 'after';
  const isDropTaskInto =
    dropTarget?.kind === 'task' &&
    dropTarget.taskId === task.id &&
    dropTarget.position === 'into';

  const handleSubtaskSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = subtaskDraft.trim();
    if (!trimmed || !onAddSubtask) return;
    onAddSubtask(task.id, trimmed);
    setSubtaskDraft('');
  };

  const beginDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    item: DragItem,
    label: string
  ) => {
    if (!onStartDrag) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onStartDrag(item, label, event.clientX, event.clientY);
  };

  return (
    <div
      data-drop-surface="task-card"
      data-task-id={task.id}
      className="relative"
    >
      {/* Drop line ABOVE task card */}
      {isDropTaskBefore && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 left-0 right-0 z-20 flex items-center"
        >
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-600 ring-2 ring-white" />
          <span className="h-[3px] flex-1 rounded-full bg-indigo-600" />
        </div>
      )}

      <article
        className={`overflow-hidden rounded-xl border bg-white transition-all ${
          isDraggingThisTask
            ? 'border-dashed border-indigo-300 opacity-45'
            : isDropTaskInto
              ? 'border-indigo-500 ring-3 ring-indigo-500/20'
              : isTaskActive
                ? 'border-indigo-400 ring-3 ring-indigo-500/10'
                : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        {/* Main Task Row */}
        <div
          data-drop-surface="task"
          data-task-id={task.id}
          className={`group flex items-start gap-2 px-3 py-3.5 sm:gap-2.5 sm:px-4 sm:py-4 transition-colors ${
            isDropTaskInto ? 'bg-indigo-50/80' : 'hover:bg-slate-50/70'
          }`}
        >
          {!readOnly && onStartDrag && (
            <button
              type="button"
              onPointerDown={(e) => beginDrag(e, { kind: 'task', taskId: task.id }, task.title)}
              aria-label={`Drag task "${task.title}" to reorder or nest as subtask`}
              title="Drag to reorder or drop inside another task as a subtask"
              className="mt-0.5 grid h-7 w-5 sm:h-6 sm:w-5 shrink-0 touch-none cursor-grab place-items-center rounded text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <GripVertical className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleCollapse(task.id)}
            aria-expanded={!task.collapsed}
            aria-label={
              task.collapsed ? `Expand ${task.title}` : `Collapse ${task.title}`
            }
            className="mt-0.5 grid h-7 w-7 sm:h-6 sm:w-6 shrink-0 place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${
                task.collapsed ? '-rotate-90' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {readOnly ? (
            <span
              aria-label={task.completed ? 'Completed' : 'Remaining'}
              className={`mt-1 grid h-[18px] w-[18px] shrink-0 place-items-center rounded border ${
                task.completed
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white'
              }`}
            >
              {task.completed && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
            </span>
          ) : (
            <label className="mt-0.5 flex h-7 w-7 sm:h-6 sm:w-6 shrink-0 cursor-pointer items-center justify-center">
              <input
                type="checkbox"
                checked={task.completed}
                onChange={() => onToggleTask?.(task.id)}
                aria-label={`Mark "${task.title}" as ${
                  task.completed ? 'incomplete' : 'complete'
                }`}
                className="h-[18px] w-[18px] cursor-pointer rounded border-slate-300 text-indigo-600 accent-indigo-600 focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1"
              />
            </label>
          )}

          <button
            type="button"
            onClick={() => onOpenComments(task.id, null)}
            className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
          >
            <div
              className={`text-[15px] font-semibold leading-snug break-words transition-colors ${
                task.completed ? 'text-slate-400 line-through' : 'text-slate-900'
              }`}
            >
              {task.title}
            </div>
            {task.note && (
              <p className="mt-0.5 text-[13px] leading-snug text-slate-500 break-words">
                {task.note}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-slate-500 tabular-nums sm:hidden">
              {totalSub > 0 && (
                <span className={doneSub === totalSub ? 'text-emerald-700 font-medium' : ''}>
                  {doneSub}/{totalSub} done
                </span>
              )}
              {totalSub > 0 && taskCommentLabel && (
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
              )}
              {taskCommentLabel && (
                <span className={taskOpenComments > 0 ? 'text-indigo-600 font-medium' : ''}>
                  {taskCommentLabel}
                </span>
              )}
            </div>
          </button>

          <div className="ml-1 flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isDropTaskInto ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-[11.5px] font-semibold text-white whitespace-nowrap">
                <CornerDownRight className="h-3 w-3" aria-hidden="true" />
                Drop as subtask
              </span>
            ) : (
              <>
                {totalSub > 0 && (
                  <span
                    className={`hidden sm:inline text-[12.5px] font-medium tabular-nums ${
                      doneSub === totalSub ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {doneSub}/{totalSub}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onOpenComments(task.id, null)}
                  aria-label={`Open comments for "${task.title}"`}
                  className={`inline-flex h-9 sm:h-7 min-w-[36px] sm:min-w-0 items-center justify-center gap-1 rounded-md px-2 text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    taskOpenComments > 0
                      ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      : task.comments.length > 0
                        ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {task.comments.length > 0 && (
                    <span className="tabular-nums">
                      {taskOpenComments > 0 ? taskOpenComments : task.comments.length}
                    </span>
                  )}
                </button>

                {!readOnly && onDeleteTask && (
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label={`Delete task "${task.title}"`}
                    className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Subtasks */}
        {!task.collapsed && (
          <div>
            {visibleSubtasks.map((sub) => {
              const subOpenComments = sub.comments.filter((c) => !c.resolved).length;
              const isSubActive =
                activeTarget?.taskId === task.id && activeTarget.subtaskId === sub.id;
              const isDraggingThisSub =
                draggingItem?.kind === 'subtask' &&
                draggingItem.taskId === task.id &&
                draggingItem.subtaskId === sub.id;
              const isDropSubBefore =
                dropTarget?.kind === 'subtask' &&
                dropTarget.taskId === task.id &&
                dropTarget.subtaskId === sub.id &&
                dropTarget.position === 'before';
              const isDropSubAfter =
                dropTarget?.kind === 'subtask' &&
                dropTarget.taskId === task.id &&
                dropTarget.subtaskId === sub.id &&
                dropTarget.position === 'after';

              return (
                <div
                  key={sub.id}
                  data-drop-surface="subtask"
                  data-task-id={task.id}
                  data-subtask-id={sub.id}
                  className={`relative flex items-start gap-2 border-t border-slate-100 py-2.5 pl-7 pr-3 sm:gap-2.5 sm:pl-11 sm:pr-4 transition-all ${
                    isDraggingThisSub
                      ? 'bg-indigo-50/40 opacity-45'
                      : isSubActive
                        ? 'bg-indigo-50/70'
                        : 'hover:bg-slate-50/80'
                  }`}
                >
                  {isDropSubBefore && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-[1.5px] left-6 right-2 z-20 flex items-center sm:left-10"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-600 ring-2 ring-white" />
                      <span className="h-[2.5px] flex-1 rounded-full bg-indigo-600" />
                    </div>
                  )}

                  {isDropSubAfter && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-[1.5px] left-6 right-2 z-20 flex items-center sm:left-10"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full bg-indigo-600 ring-2 ring-white" />
                      <span className="h-[2.5px] flex-1 rounded-full bg-indigo-600" />
                    </div>
                  )}

                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-[20px] top-0 w-px bg-slate-200/80 sm:left-[28px]"
                  />

                  {!readOnly && onStartDrag && (
                    <button
                      type="button"
                      onPointerDown={(e) =>
                        beginDrag(
                          e,
                          { kind: 'subtask', taskId: task.id, subtaskId: sub.id },
                          sub.title
                        )
                      }
                      aria-label={`Drag subtask "${sub.title}" to reorder or move`}
                      title="Drag to reorder, move to another task, or drag between cards to make a main task"
                      className="mt-0.5 grid h-7 w-4 sm:h-6 sm:w-4 shrink-0 touch-none cursor-grab place-items-center rounded text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  {readOnly ? (
                    <span
                      aria-label={sub.completed ? 'Completed' : 'Remaining'}
                      className={`mt-1 grid h-[16px] w-[16px] shrink-0 place-items-center rounded border ${
                        sub.completed
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {sub.completed && (
                        <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
                      )}
                    </span>
                  ) : (
                    <label className="mt-0.5 flex h-7 w-7 sm:h-6 sm:w-6 shrink-0 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        checked={sub.completed}
                        onChange={() => onToggleSubtask?.(task.id, sub.id)}
                        aria-label={`Mark "${sub.title}" as ${
                          sub.completed ? 'incomplete' : 'complete'
                        }`}
                        className="h-[17px] w-[17px] cursor-pointer rounded border-slate-300 text-indigo-600 accent-indigo-600 focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1"
                      />
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenComments(task.id, sub.id)}
                    className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
                  >
                    <div
                      className={`text-[14px] font-medium leading-snug break-words transition-colors ${
                        sub.completed ? 'text-slate-400 line-through' : 'text-slate-800'
                      }`}
                    >
                      {sub.title}
                    </div>
                    {sub.note && (
                      <p className="mt-0.5 text-[12.5px] leading-snug text-slate-500 break-words">
                        {sub.note}
                      </p>
                    )}
                  </button>

                  <div className="ml-1 flex shrink-0 items-center gap-1 sm:gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenComments(task.id, sub.id)}
                      aria-label={`Open comments for "${sub.title}"`}
                      className={`inline-flex h-9 sm:h-7 min-w-[36px] sm:min-w-0 items-center justify-center gap-1 rounded-md px-2 text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        subOpenComments > 0
                          ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                          : sub.comments.length > 0
                            ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {sub.comments.length > 0 && (
                        <span className="tabular-nums">
                          {subOpenComments > 0 ? subOpenComments : sub.comments.length}
                        </span>
                      )}
                    </button>

                    {!readOnly && onDeleteSubtask && (
                      <button
                        type="button"
                        onClick={() => onDeleteSubtask(task.id, sub.id)}
                        aria-label={`Delete subtask "${sub.title}"`}
                        className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Inline Add Subtask Row */}
            {!readOnly && onAddSubtask && (
              <form
                onSubmit={handleSubtaskSubmit}
                data-drop-surface="task-body"
                data-task-id={task.id}
                className={`relative flex items-center gap-2 border-t border-slate-100 py-2 pl-7 pr-3 sm:pl-11 sm:pr-4 transition-colors ${
                  isDropTaskInto ? 'bg-indigo-50/70' : 'bg-slate-50/50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-[20px] top-0 w-px bg-slate-200/80 sm:left-[28px]"
                />
                <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <input
                  type="text"
                  value={subtaskDraft}
                  onChange={(e) => setSubtaskDraft(e.target.value)}
                  placeholder="Add subtask (optional ':: note')..."
                  aria-label={`Add subtask to "${task.title}"`}
                  className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-[13.5px] text-slate-800 placeholder:text-slate-400 transition-colors hover:border-slate-200 hover:bg-white focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
                {subtaskDraft.trim() && (
                  <button
                    type="submit"
                    className="shrink-0 whitespace-nowrap rounded-md bg-indigo-600 px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    Add
                  </button>
                )}
              </form>
            )}
          </div>
        )}
      </article>

      {/* Drop line BELOW task card */}
      {isDropTaskAfter && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2 left-0 right-0 z-20 flex items-center"
        >
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-600 ring-2 ring-white" />
          <span className="h-[3px] flex-1 rounded-full bg-indigo-600" />
        </div>
      )}
    </div>
  );
}
