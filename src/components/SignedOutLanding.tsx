import { CheckSquare, Link2, ShieldCheck } from 'lucide-react';

export function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <span
          className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"
          aria-hidden="true"
        >
          <CheckSquare className="h-5 w-5" strokeWidth={2.25} />
        </span>
        <div
          className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600"
          role="status"
          aria-label="Checking Google account"
        />
        <p className="text-[13.5px] font-medium text-slate-600">
          Loading ClientCheck...
        </p>
      </div>
    </div>
  );
}

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center px-4 sm:px-6">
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
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-9 shadow-sm shadow-slate-900/5">
          <div className="mb-5 grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <Link2 className="h-5 w-5" aria-hidden="true" />
          </div>

          <h1 className="font-display text-[24px] sm:text-[26px] font-bold leading-tight tracking-tight text-slate-900">
            Share live project checklists with zero client login
          </h1>

          <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600">
            Sign in with Google to create, update, and delete your client projects. Each project
            gets its own private link so clients can check progress and leave comments without
            creating an account.
          </p>

          {notice && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700"
            >
              {notice}
            </div>
          )}

          <div className="mt-6">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="gsi-material-button w-full justify-center"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon" aria-hidden="true">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>

          <ul className="mt-7 space-y-3 border-t border-slate-100 pt-6 text-[13px] text-slate-600">
            <li className="flex items-start gap-2.5">
              <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              <span>
                Send each client a unique <strong className="font-semibold text-slate-800">private link</strong> — no sign-in needed to view progress or add comments.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              <span>
                Every client link is isolated so clients can never browse or see other clients'
                projects, and you can back up any project to your Google Drive anytime.
              </span>
            </li>
          </ul>
        </div>
      </main>
    </div>
  );
}
