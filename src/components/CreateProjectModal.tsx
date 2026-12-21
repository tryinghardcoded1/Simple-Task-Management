import { useEffect, useState, type FormEvent } from 'react';
import { FolderPlus, X } from 'lucide-react';
import { SAMPLE_TEMPLATE, parseChecklistOutline } from '../utils/checklist';
import type { ParsedTask } from '../types';

interface CreateProjectModalProps {
  open: boolean;
  busy?: boolean;
  initialTitle?: string;
  initialTasks?: ParsedTask[];
  onClose: () => void;
  onCreate: (title: string, parsedTasks: ParsedTask[]) => void;
}

export function CreateProjectModal({
  open,
  busy = false,
  initialTitle = '',
  initialTasks,
  onClose,
  onCreate,
}: CreateProjectModalProps) {
  const [title, setTitle] = useState(initialTitle);
  const [mode, setMode] = useState<'blank' | 'outline'>('blank');
  const [outline, setOutline] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setMode('blank');
    setOutline('');
  }, [open, initialTitle]);

  useEffect(() => {
    if (!open || busy) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, busy, onClose]);

  if (!open) return null;

  const hasPrefilledTasks = Boolean(initialTasks && initialTasks.length > 0);
  const parsedFromOutline = mode === 'outline' ? parseChecklistOutline(outline) : [];

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    onCreate(trimmed, hasPrefilledTasks ? initialTasks || [] : parsedFromOutline);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px]"
        onClick={busy ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-project-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
      >
        <form
          onSubmit={handleSubmit}
          className="pointer-events-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/15 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                <FolderPlus className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2
                id="create-project-title"
                className="font-display text-[17px] font-bold text-slate-900"
              >
                New Client Project
              </h2>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Close new project modal"
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-4 p-5">
            <div>
              <label
                htmlFor="new-project-name"
                className="block text-[13px] font-semibold text-slate-700"
              >
                Project Name
              </label>
              <input
                id="new-project-name"
                type="text"
                autoFocus
                required
                maxLength={180}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Acme Corp — Website Launch"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-3 focus:ring-indigo-500/15"
              />
            </div>

            {hasPrefilledTasks ? (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-[13px] text-indigo-800">
                Includes <strong>{initialTasks?.length}</strong> imported{' '}
                {initialTasks?.length === 1 ? 'task' : 'tasks'}.
              </div>
            ) : (
              <div>
                <span className="block text-[13px] font-semibold text-slate-700">
                  Initial Tasks
                </span>
                <div className="mt-1.5 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => setMode('blank')}
                    className={`rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                      mode === 'blank'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Start blank
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('outline')}
                    className={`rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                      mode === 'outline'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Paste outline
                  </button>
                </div>

                {mode === 'outline' && (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="new-project-outline" className="text-[12px] text-slate-500">
                        Paste Markdown or indented outline
                      </label>
                      <button
                        type="button"
                        onClick={() => setOutline(SAMPLE_TEMPLATE)}
                        className="rounded-md bg-indigo-50 px-2 py-1 text-[11.5px] font-medium text-indigo-700 hover:bg-indigo-100"
                      >
                        Load example
                      </button>
                    </div>
                    <textarea
                      id="new-project-outline"
                      value={outline}
                      onChange={(e) => setOutline(e.target.value)}
                      rows={6}
                      placeholder={`1. Design Phase\n- [ ] Homepage and service pages\n- [ ] Contact form`}
                      className="w-full rounded-lg border border-slate-200 bg-white p-3 font-mono text-[12px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                    />
                    <p className="text-[12px] text-slate-500 tabular-nums">
                      Parsed {parsedFromOutline.length}{' '}
                      {parsedFromOutline.length === 1 ? 'main task' : 'main tasks'} ·{' '}
                      {parsedFromOutline.reduce((sum, t) => sum + t.subtasks.length, 0)} subtasks
                    </p>
                  </div>
                )}
              </div>
            )}

            <p className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-[12px] leading-relaxed text-slate-600">
              Automatically generates a private, unguessable share link you can send to your client
              — no client login required.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim() || busy}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              {busy ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
