import { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { SAMPLE_TEMPLATE, parseChecklistOutline } from '../utils/checklist';
import type { ParsedTask } from '../types';

interface PasteModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (tasks: ParsedTask[], mode: 'replace' | 'append') => void;
}

export function PasteModal({ open, onClose, onImport }: PasteModalProps) {
  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<'replace' | 'append'>('replace');

  useEffect(() => {
    if (!open) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  const parsed = useMemo(() => parseChecklistOutline(rawText), [rawText]);
  const subtaskCount = useMemo(
    () => parsed.reduce((sum, task) => sum + task.subtasks.length, 0),
    [parsed]
  );

  if (!open) return null;

  const handleImport = () => {
    if (parsed.length === 0) return;
    onImport(parsed, mode);
    setRawText('');
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-modal-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 pointer-events-none"
      >
        <div className="pointer-events-auto flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/15">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <h2
              id="paste-modal-title"
              className="font-display text-[18px] font-bold text-slate-900"
            >
              Paste-to-Generate Checklist
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close paste checklist modal"
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Body */}
          <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="paste-outline-textarea"
                  className="text-[13px] font-semibold text-slate-700"
                >
                  Paste Outline or Markdown
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRawText(SAMPLE_TEMPLATE)}
                    className="rounded-md bg-indigo-50 px-2.5 py-1 text-[12px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    Sample Template
                  </button>
                  <button
                    type="button"
                    onClick={() => setRawText('')}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <textarea
                id="paste-outline-textarea"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`1. Brand Assets\n  - [x] Upload SVG logos :: High-res vector\n  - [ ] Share font licenses`}
                className="min-h-[220px] md:min-h-[300px] flex-1 resize-y rounded-lg border border-slate-200 bg-white p-3 font-mono text-[12.5px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />

              <p className="rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-[12px] leading-relaxed text-slate-600">
                Numbered lines (like{' '}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] border border-slate-200">
                  1. Website Phase
                </code>
                ) become <strong className="text-slate-900">main tasks</strong>, and lines or{' '}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] border border-slate-200">
                  - [ ]
                </code>{' '}
                items beneath them automatically become{' '}
                <strong className="text-slate-900">subtasks</strong> (indented lines work too). Add{' '}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] border border-slate-200">
                  :: note
                </code>{' '}
                for descriptions.
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-slate-700">Live Preview</span>
                <span className="text-[12.5px] text-slate-500 tabular-nums">
                  {parsed.length} {parsed.length === 1 ? 'task' : 'tasks'} · {subtaskCount}{' '}
                  {subtaskCount === 1 ? 'subtask' : 'subtasks'}
                </span>
              </div>

              <div className="min-h-[220px] md:min-h-[300px] max-h-[380px] flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                {parsed.length === 0 ? (
                  <p className="py-12 text-center text-[13px] text-slate-400">
                    Paste an outline on the left or load the sample template to preview.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {parsed.map((task, idx) => (
                      <div key={`${task.title}-${idx}`}>
                        <div className="flex items-start gap-2 text-[13.5px] font-semibold text-slate-900">
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border ${
                              task.completed
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {task.completed && <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                          <div className="min-w-0">
                            <div className={task.completed ? 'line-through text-slate-400' : ''}>
                              {task.title}
                            </div>
                            {task.note && (
                              <div className="text-[12px] font-normal text-slate-500">
                                {task.note}
                              </div>
                            )}
                          </div>
                        </div>

                        {task.subtasks.length > 0 && (
                          <div className="mt-1.5 space-y-1.5 pl-6">
                            {task.subtasks.map((sub, sIdx) => (
                              <div
                                key={`${sub.title}-${sIdx}`}
                                className="flex items-start gap-2 text-[13px] text-slate-700"
                              >
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded border ${
                                    sub.completed
                                      ? 'border-indigo-600 bg-indigo-600 text-white'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {sub.completed && (
                                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <div
                                    className={sub.completed ? 'line-through text-slate-400' : ''}
                                  >
                                    {sub.title}
                                  </div>
                                  {sub.note && (
                                    <div className="text-[11.5px] text-slate-500">{sub.note}</div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="safe-bottom flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5">
            <fieldset className="flex flex-wrap items-center gap-4 text-[13px] text-slate-700">
              <legend className="sr-only">Import mode</legend>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="importMode"
                  value="replace"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                  className="accent-indigo-600"
                />
                Replace current checklist
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="importMode"
                  value="append"
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                  className="accent-indigo-600"
                />
                Append to current checklist
              </label>
            </fieldset>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={parsed.length === 0}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                Import Checklist
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
