import { useEffect, useRef } from 'react';
import { Link2, Lock, Trash2 } from 'lucide-react';

interface ProgressHeaderProps {
  title: string;
  onTitleChange: (title: string) => void;
  completed: number;
  total: number;
  percent: number;
  openComments: number;
  savedLabel: string;
  isDirty?: boolean;
  onCopyClientLink?: () => void;
  onRequestDelete?: () => void;
}

export function ProgressHeader({
  title,
  onTitleChange,
  completed,
  total,
  percent,
  openComments,
  savedLabel,
  isDirty = false,
  onCopyClientLink,
  onRequestDelete,
}: ProgressHeaderProps) {
  const isComplete = total > 0 && completed === total;
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  useEffect(() => {
    const handleResize = () => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <section
      aria-label="Checklist overview"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="mb-5">
        <label htmlFor="checklist-title-input" className="sr-only">
          Checklist title
        </label>
        <textarea
          ref={textareaRef}
          id="checklist-title-input"
          rows={1}
          maxLength={180}
          value={title}
          onChange={(e) => onTitleChange(e.target.value.replace(/\r?\n/g, ' '))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          placeholder="Untitled Client Checklist"
          className="font-display -mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-2 py-1 text-[21px] sm:text-[26px] font-bold leading-snug tracking-tight text-slate-900 transition-colors hover:border-slate-200 hover:bg-slate-50/70 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-3 focus:ring-indigo-500/15"
        />

        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <Lock className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            Private link
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className={isDirty ? 'font-medium text-amber-700' : 'text-emerald-700'}>
            {savedLabel}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="tabular-nums">
            {openComments} {openComments === 1 ? 'open comment' : 'open comments'}
          </span>
          {onCopyClientLink && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <button
                type="button"
                onClick={onCopyClientLink}
                className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                Copy client link
              </button>
            </>
          )}
          {onRequestDelete && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <button
                type="button"
                onClick={onRequestDelete}
                className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 rounded"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                Delete project
              </button>
            </>
          )}
        </div>
      </div>

      <div className="border-t border-slate-100 pt-4">
        <div className="mb-2.5 flex items-baseline justify-between gap-3">
          <p className="text-[13.5px] font-medium text-slate-600 tabular-nums">
            <strong className="font-semibold text-slate-900">{completed}</strong> of{' '}
            <strong className="font-semibold text-slate-900">{total}</strong> items completed
            {isComplete ? ' — All done' : ''}
          </p>
          <span
            className={`font-display text-xl font-bold tracking-tight tabular-nums transition-colors ${
              isComplete ? 'text-emerald-700' : 'text-indigo-600'
            }`}
          >
            {percent}%
          </span>
        </div>

        <div
          className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Checklist completion progress"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-300 ease-out ${
              isComplete ? 'bg-emerald-600' : 'bg-indigo-600'
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </section>
  );
}
