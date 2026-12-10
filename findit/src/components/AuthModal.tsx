import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, UserCheck, X } from 'lucide-react';
import {
  confirmPasswordReset,
  loginDemoPersona,
  loginWithEmail,
  loginWithGoogle,
  requestPasswordReset,
  signupWithEmail,
} from '../lib/api';
import { buildGoogleAuthHelp } from '../lib/googleAuth';
import type { UserProfile } from '../types/domain';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

type AuthTab = 'login' | 'signup' | 'forgot';

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [campusUnit, setCampusUnit] = useState('Main Campus');
  const [resetCode, setResetCode] = useState('');
  const [issuedCodeHint, setIssuedCodeHint] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorSteps, setErrorSteps] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab('login');
      setError(null);
      setErrorSteps([]);
      setInfo(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorSteps([]);
    setInfo(null);
    setLoading(true);

    try {
      if (tab === 'login') {
        const res = await loginWithEmail(email, password);
        onAuthenticated(res.user);
        onClose();
      } else if (tab === 'signup') {
        const res = await signupWithEmail({ email, password, fullName, campusUnit });
        onAuthenticated(res.user);
        onClose();
      } else {
        if (!issuedCodeHint) {
          const res = await requestPasswordReset(email);
          setInfo(res.message);
          if (res.demoResetCode) {
            setIssuedCodeHint(res.demoResetCode);
            setResetCode(res.demoResetCode);
          }
        } else {
          const res = await confirmPasswordReset(resetCode, newPassword);
          setInfo(res.message);
          setIssuedCodeHint(null);
          setTab('login');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setErrorSteps([]);
    setInfo(null);
    setGoogleLoading(true);
    let projectIdForHelp: string | undefined;
    try {
      const { firebaseProjectId, signInWithGooglePopup } = await import('../lib/firebase');
      projectIdForHelp = firebaseProjectId;
      const idToken = await signInWithGooglePopup();
      const res = await loginWithGoogle(idToken);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      const help = buildGoogleAuthHelp(err, {
        hostname: typeof window !== 'undefined' ? window.location.hostname : undefined,
        projectId: projectIdForHelp,
      });
      setError(help.message);
      setErrorSteps(help.steps);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleDemo = async (persona: 'student' | 'finder' | 'admin') => {
    setError(null);
    setLoading(true);
    try {
      const res = await loginDemoPersona(persona);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enter demo mode.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="auth-modal-title" className="font-display text-lg font-bold text-slate-900">
              {tab === 'login'
                ? 'Sign in to FindIt AI'
                : tab === 'signup'
                  ? 'Create an account'
                  : 'Reset password'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Secure verification and recovery coordination
            </p>
          </div>
          <button
            type="button"
            aria-label="Close sign in dialog"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Segmented Tab Control */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
                setInfo(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md ${
                tab === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setError(null);
                setInfo(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md ${
                tab === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('forgot');
                setError(null);
                setInfo(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md ${
                tab === 'forgot' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Reset Password
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1.5" role="alert">
              <p className="font-medium">{error}</p>
              {errorSteps.length > 0 && (
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-red-700">
                  {errorSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {info && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
              {info}
              {issuedCodeHint && (
                <div className="mt-1 font-mono text-[11px] text-blue-900">
                  Demo reset token: {issuedCodeHint}
                </div>
              )}
            </div>
          )}

          {tab !== 'forgot' && (
            <div className="space-y-4">
              <button
                type="button"
                disabled={loading || googleLoading}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-2xs transition-colors disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {googleLoading
                    ? 'Connecting to Google...'
                    : tab === 'signup'
                      ? 'Sign up with Google'
                      : 'Sign in with Google'}
                </span>
              </button>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-slate-200" />
                <span className="px-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  or continue with email
                </span>
                <div className="flex-1 border-t border-slate-200" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {tab === 'signup' && (
              <>
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Lee"
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="auth-unit" className="block text-xs font-medium text-slate-700 mb-1">
                    Department / Community
                  </label>
                  <input
                    id="auth-unit"
                    type="text"
                    required
                    value={campusUnit}
                    onChange={(e) => setCampusUnit(e.target.value)}
                    placeholder="School of Engineering"
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@university.edu"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {tab !== 'forgot' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {tab === 'forgot' && issuedCodeHint && (
              <>
                <div>
                  <label htmlFor="reset-code" className="block text-xs font-medium text-slate-700 mb-1">
                    Reset Code
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="new-password" className="block text-xs font-medium text-slate-700 mb-1">
                    New Password
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors"
            >
              {loading
                ? 'Processing...'
                : tab === 'login'
                  ? 'Sign In'
                  : tab === 'signup'
                    ? 'Create Account'
                    : issuedCodeHint
                      ? 'Confirm New Password'
                      : 'Request Reset Code'}
            </button>
          </form>

          {/* Clearly Labeled Demo Mode Accounts */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Interactive Demo Mode</span>
              <span className="text-[11px] text-slate-500">Demo Data</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemo('student')}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <UserCheck className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                Demo Student
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemo('admin')}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-slate-700" aria-hidden="true" />
                Demo Admin
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
