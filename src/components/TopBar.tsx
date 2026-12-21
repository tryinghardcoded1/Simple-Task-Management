import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  ClipboardPaste,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Link2,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Save,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface TopBarProps {
  hasActiveProject: boolean;
  isDirty: boolean;
  saving: boolean;
  clientCommentsEnabled?: boolean;
  backingUpDrive?: boolean;
  userEmail?: string | null;
  onOpenProjects: () => void;
  onRequestCreateProject: () => void;
  onRequestSave: () => void;
  onCopyClientLink: () => void;
  onOpenPaste: () => void;
  onToggleClientComments: () => void;
  onRequestRotateLink: () => void;
  onRequestBackupToDrive: () => void;
  onCopyMarkdown: () => void;
  onExportJson: () => void;
  onRequestDeleteProject: () => void;
  onSignOut: () => void;
}

export function TopBar({
  hasActiveProject,
  isDirty,
  saving,
  clientCommentsEnabled = true,
  backingUpDrive = false,
  userEmail,
  onOpenProjects,
  onRequestCreateProject,
  onRequestSave,
  onCopyClientLink,
  onOpenPaste,
  onToggleClientComments,
  onRequestRotateLink,
  onRequestBackupToDrive,
  onCopyMarkdown,
  onExportJson,
  onRequestDeleteProject,
  onSignOut,
}: TopBarProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-2 sm:gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 rounded-md"
          >
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white"
              aria-hidden="true"
            >
              <CheckSquare className="h-[18px] w-[18px]" strokeWidth={2.25} />
            </span>
            <span className="font-display text-[17px] font-bold tracking-tight">
              ClientCheck
            </span>
          </a>

          <button
            type="button"
            onClick={onOpenProjects}
            aria-label="Open projects list"
            className="inline-flex min-h-[38px] sm:min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 sm:px-3 py-1.5 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <FolderOpen className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
            <span className="hidden sm:inline">Projects</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {hasActiveProject && (
            <button
              type="button"
              disabled={saving}
              onClick={onRequestSave}
              aria-label={isDirty ? 'Save project changes' : 'All changes saved'}
              className={`inline-flex min-h-[38px] sm:min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 sm:px-3.5 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${
                isDirty
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50'
              }`}
            >
              {isDirty ? (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {saving ? 'Saving...' : isDirty ? 'Save' : 'Saved'}
              </span>
            </button>
          )}

          {hasActiveProject && (
            <button
              type="button"
              onClick={onCopyClientLink}
              className="inline-flex min-h-[38px] sm:min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Link2 className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              <span className="hidden md:inline">Copy Client Link</span>
              <span className="md:hidden sr-only sm:not-sr-only">Share</span>
            </button>
          )}

          {hasActiveProject && (
            <button
              type="button"
              onClick={onOpenPaste}
              aria-label="Paste checklist outline"
              className="hidden sm:inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              Paste
            </button>
          )}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="More actions and account"
              className="inline-flex h-[38px] w-[38px] sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 origin-top-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/10"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRequestCreateProject();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                >
                  <FolderPlus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  New Project
                </button>

                {hasActiveProject && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenPaste();
                      }}
                      className="flex sm:hidden w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <ClipboardPaste className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      Paste Checklist
                    </button>

                    <div className="my-1 h-px bg-slate-100" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onToggleClientComments();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <MessageSquare className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      {clientCommentsEnabled
                        ? 'Pause client comments'
                        : 'Allow client comments'}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onRequestRotateLink();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <RefreshCw className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      Reset private client link
                    </button>

                    <div className="my-1 h-px bg-slate-100" />
                    <button
                      type="button"
                      role="menuitem"
                      disabled={backingUpDrive}
                      onClick={() => {
                        setMenuOpen(false);
                        onRequestBackupToDrive();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                    >
                      <HardDrive className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                      {backingUpDrive ? 'Backing up...' : 'Back up to Google Drive'}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onCopyMarkdown();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <Copy className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      Copy Markdown
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onExportJson();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <Download className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      Export JSON
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onRequestDeleteProject();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete Project
                    </button>
                  </>
                )}

                {!isInstalled && isInstallable && (
                  <>
                    <div className="my-1 h-px bg-slate-100" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        install();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <Smartphone className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      Install App
                    </button>
                  </>
                )}

                <div className="my-1 h-px bg-slate-100" />
                {userEmail && (
                  <div className="px-3 py-1.5 text-[11.5px] text-slate-500 truncate">
                    {userEmail}
                  </div>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                >
                  <LogOut className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
