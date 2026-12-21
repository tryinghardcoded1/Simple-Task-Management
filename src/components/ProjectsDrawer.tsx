import { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  FolderOpen,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectSummary } from '../types';
import { formatRelativeTime } from '../utils/checklist';

interface ProjectsDrawerProps {
  open: boolean;
  projects: ProjectSummary[];
  activeProjectId: string | null;
  userEmail?: string | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onSelectProject: (project: ProjectSummary) => void;
  onCopyClientLink: (project: ProjectSummary) => void;
  onRequestCreate: () => void;
  onRequestDelete: (project: ProjectSummary) => void;
  onClose: () => void;
}

export function ProjectsDrawer({
  open,
  projects,
  activeProjectId,
  userEmail,
  loading,
  error,
  onRefresh,
  onSelectProject,
  onCopyClientLink,
  onRequestCreate,
  onRequestDelete,
  onClose,
}: ProjectsDrawerProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => p.title.toLowerCase().includes(q));
  }, [projects, query]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Your Projects"
        className="fixed inset-y-0 left-0 z-50 flex w-full max-w-md flex-col border-r border-slate-200 bg-white shadow-2xl shadow-slate-900/15"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-wider text-indigo-600">
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Owner Workspace</span>
            </div>
            <h2 className="mt-1 font-display text-[18px] font-bold text-slate-900 truncate">
              Your Projects
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects drawer"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Actions + Search */}
        <div className="border-b border-slate-100 px-5 py-3.5 space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRequestCreate}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Project
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh projects"
              title="Refresh projects"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="owner-project-search" className="sr-only">
              Search projects
            </label>
            <input
              id="owner-project-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your projects..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-[13px] text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {error && (
            <div
              role="alert"
              className="mx-2 mb-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-[13px] text-red-700"
            >
              <p className="font-medium">Could not load projects</p>
              <p className="mt-1 text-[12.5px] text-red-600">{error}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="mt-2.5 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[12px] font-medium text-red-700 hover:bg-red-50"
              >
                Try Again
              </button>
            </div>
          )}

          {loading && projects.length === 0 ? (
            <div className="space-y-2 px-2" aria-label="Loading projects">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="animate-pulse rounded-xl border border-slate-200/80 bg-slate-50 p-3.5"
                >
                  <div className="h-4 w-2/3 rounded bg-slate-200" />
                  <div className="mt-2 h-3 w-1/3 rounded bg-slate-200/80" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <FileText className="mx-auto mb-3 h-7 w-7 text-slate-300" aria-hidden="true" />
              <h3 className="font-display text-[15px] font-bold text-slate-900">
                {projects.length === 0 ? 'No projects yet' : 'No matching projects'}
              </h3>
              <p className="mt-1 text-[13px] text-slate-500">
                {projects.length === 0
                  ? 'Create a project to get a private, no-login link for your client.'
                  : 'Try a different search term or clear the filter.'}
              </p>
              {projects.length === 0 && (
                <button
                  type="button"
                  onClick={onRequestCreate}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create First Project
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {filtered.map((project) => {
                const isActive = project.id === activeProjectId;
                const percent =
                  project.totalCount === 0
                    ? 0
                    : Math.round((project.completedCount / project.totalCount) * 100);
                return (
                  <li key={project.id}>
                    <div
                      className={`group flex items-start gap-2 rounded-xl border p-2.5 transition-colors ${
                        isActive
                          ? 'border-indigo-200 bg-indigo-50/70'
                          : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectProject(project)}
                        className="min-w-0 flex-1 rounded-lg px-1 py-0.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <div
                          className={`truncate text-[14px] font-semibold ${
                            isActive ? 'text-indigo-900' : 'text-slate-900'
                          }`}
                        >
                          {project.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-slate-500 tabular-nums">
                          <span>{percent}% done</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>Updated {formatRelativeTime(project.updatedAt)}</span>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onCopyClientLink(project)}
                          aria-label={`Copy private client link for ${project.title}`}
                          title="Copy private client link"
                          className="grid h-8 w-8 place-items-center rounded-lg text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDelete(project)}
                          aria-label={`Delete ${project.title}`}
                          title="Delete project"
                          className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="safe-bottom border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[12px] text-slate-500">
          <div className="flex items-center justify-between gap-2">
            <span className="tabular-nums">
              {projects.length} {projects.length === 1 ? 'project' : 'projects'}
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-600">
              <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              <span className="truncate">
                Owner{userEmail ? ` · ${userEmail}` : ' account'}
              </span>
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}
