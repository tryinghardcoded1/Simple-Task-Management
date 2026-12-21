import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Check, MessageSquare, RotateCcw, Trash2, X } from 'lucide-react';
import type { CommentItem } from '../types';
import { formatRelativeTime, getInitials } from '../utils/checklist';

interface CommentDrawerProps {
  open: boolean;
  kicker: string;
  title: string;
  note: string;
  comments: CommentItem[];
  authorName: string;
  onAuthorChange: (name: string) => void;
  onAddComment: (text: string) => void | Promise<void>;
  onToggleResolve?: (commentId: string) => void;
  onDeleteComment?: (commentId: string) => void;
  canModerate?: boolean;
  commentsEnabled?: boolean;
  posting?: boolean;
  onClose: () => void;
}

export function CommentDrawer({
  open,
  kicker,
  title,
  note,
  comments,
  authorName,
  onAuthorChange,
  onAddComment,
  onToggleResolve,
  onDeleteComment,
  canModerate = true,
  commentsEnabled = true,
  posting = false,
  onClose,
}: CommentDrawerProps) {
  const [draft, setDraft] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    const timer = commentsEnabled
      ? window.setTimeout(() => textareaRef.current?.focus(), 180)
      : undefined;
    return () => {
      window.removeEventListener('keydown', handleEsc);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [open, commentsEnabled, onClose]);

  if (!open) return null;

  const submitComment = async () => {
    const trimmed = draft.trim();
    if (!trimmed || posting || !commentsEnabled) return;
    await onAddComment(trimmed);
    setDraft('');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitComment();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void submitComment();
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="comment-drawer-title"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-slate-200 bg-white shadow-2xl shadow-slate-900/15"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-indigo-600">{kicker}</p>
            <h2
              id="comment-drawer-title"
              className="mt-0.5 font-display text-[17px] font-bold leading-snug text-slate-900 break-words"
            >
              {title}
            </h2>
            {note && (
              <p className="mt-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-[13px] text-slate-600 break-words">
                {note}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments drawer"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Thread */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {comments.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-5 py-12 text-center">
              <MessageSquare className="mb-2.5 h-6 w-6 text-slate-300" aria-hidden="true" />
              <p className="text-[14px] font-semibold text-slate-800">No comments yet</p>
              <p className="mt-1 text-[13px] text-slate-500">
                {commentsEnabled
                  ? 'Leave feedback, questions, or approval notes below.'
                  : 'New comments are currently turned off for this project.'}
              </p>
            </div>
          ) : (
            comments.map((comment) => (
              <article
                key={comment.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  comment.resolved
                    ? 'border-slate-200/80 bg-slate-50/80 opacity-80'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                        comment.isOwner
                          ? 'bg-slate-900 text-white'
                          : 'bg-indigo-50 text-indigo-700'
                      }`}
                    >
                      {getInitials(comment.author)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-slate-900">
                        {comment.author}
                        {comment.isOwner && (
                          <span className="ml-1.5 text-[11px] font-medium text-indigo-600">
                            Team
                          </span>
                        )}
                      </p>
                      <p className="text-[11.5px] text-slate-500 tabular-nums">
                        {formatRelativeTime(comment.createdAt)}
                        {comment.resolved && ' · Resolved'}
                      </p>
                    </div>
                  </div>
                </div>

                <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-slate-700">
                  {comment.text}
                </p>

                {canModerate && (onToggleResolve || onDeleteComment) && (
                  <div className="mt-3 flex items-center gap-2">
                    {onToggleResolve && (
                      <button
                        type="button"
                        onClick={() => onToggleResolve(comment.id)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          comment.resolved
                            ? 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                            : 'text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {comment.resolved ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Reopen
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Resolve
                          </>
                        )}
                      </button>
                    )}

                    {onDeleteComment && (
                      <button
                        type="button"
                        onClick={() => onDeleteComment(comment.id)}
                        aria-label={`Delete comment by ${comment.author}`}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[12px] font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))
          )}
        </div>

        {/* Composer */}
        {commentsEnabled ? (
          <form
            onSubmit={handleSubmit}
            className="safe-bottom space-y-2.5 border-t border-slate-200 bg-slate-50/70 px-5 py-4"
          >
            <div>
              <label htmlFor="comment-author-input" className="sr-only">
                Your name
              </label>
              <input
                id="comment-author-input"
                type="text"
                maxLength={60}
                value={authorName}
                onChange={(e) => onAuthorChange(e.target.value)}
                placeholder="Your name (defaults to 'Client')"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>
            <div>
              <label htmlFor="comment-text-input" className="sr-only">
                Comment text
              </label>
              <textarea
                ref={textareaRef}
                id="comment-text-input"
                maxLength={1500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Write feedback, a question, or an approval note..."
                rows={3}
                required
                className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="hidden sm:inline text-[12px] text-slate-500">
                Ctrl/Cmd + Enter to post
              </span>
              <button
                type="submit"
                disabled={!draft.trim() || posting}
                className="ml-auto inline-flex min-h-[40px] sm:min-h-0 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                {posting ? 'Posting...' : 'Post Comment'}
              </button>
            </div>
          </form>
        ) : (
          <div className="safe-bottom border-t border-slate-200 bg-slate-50 px-5 py-4 text-center text-[13px] text-slate-500">
            Comments are paused for this project.
          </div>
        )}
      </aside>
    </>
  );
}
