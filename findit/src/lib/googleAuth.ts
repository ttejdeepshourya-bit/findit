export interface GoogleTokenClaimsInput {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean;
  name?: string | null;
}

export interface GoogleAuthErrorContext {
  hostname?: string;
  projectId?: string;
}

export interface GoogleAuthHelp {
  message: string;
  code?: string;
  steps: string[];
}

export function deriveDisplayNameFromGoogle(
  name?: string | null,
  email?: string | null,
): string {
  const trimmedName = (name ?? '').trim();
  if (trimmedName.length >= 2) {
    return trimmedName.slice(0, 80);
  }
  const localPart = (email ?? '').split('@')[0]?.replace(/[._-]+/g, ' ').trim() ?? '';
  if (localPart.length >= 2) {
    return localPart
      .split(/\s+/)
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join(' ')
      .slice(0, 80);
  }
  return 'Campus Member';
}

export function validateGoogleClaims(claims: GoogleTokenClaimsInput): {
  valid: boolean;
  uid: string;
  email: string;
  fullName: string;
  error?: string;
} {
  const uid = (claims.uid ?? '').trim();
  const email = (claims.email ?? '').trim().toLowerCase();

  if (!uid) {
    return {
      valid: false,
      uid: '',
      email: '',
      fullName: '',
      error: 'Google account identifier missing from verification token.',
    };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      valid: false,
      uid,
      email: '',
      fullName: '',
      error: 'A valid Google email address is required.',
    };
  }
  if (claims.emailVerified !== true) {
    return {
      valid: false,
      uid,
      email,
      fullName: '',
      error: 'Your Google email address must be verified before signing in.',
    };
  }

  return {
    valid: true,
    uid,
    email,
    fullName: deriveDisplayNameFromGoogle(claims.name, email),
  };
}

export function buildGoogleAuthHelp(
  err: unknown,
  context: GoogleAuthErrorContext = {},
): GoogleAuthHelp {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status ?? 0)
      : 0;
  const msg = err instanceof Error ? err.message : String(err ?? '');

  const host =
    context.hostname?.trim() ||
    (typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'your-app.vercel.app');
  const projectId = context.projectId?.trim() || 'your-firebase-project';

  if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: `Google Sign-In is blocked because "${host}" is not listed in Firebase Authorized Domains.`,
      steps: [
        `Open Firebase Console (Project: ${projectId}) → Authentication → Settings → Authorized domains.`,
        `Click "Add domain" and add: ${host}`,
        'Save changes, refresh this page, and click Sign in with Google again.',
      ],
    };
  }

  if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
    return {
      code: 'auth/operation-not-allowed',
      message: `Google Sign-In provider is disabled in Firebase Authentication (${projectId}).`,
      steps: [
        `Open Firebase Console (Project: ${projectId}) → Authentication → Sign-in method.`,
        'Enable the Google sign-in provider, set a support email, and click Save.',
      ],
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      message: 'Sign-in popup was blocked by your browser.',
      steps: [
        `Allow popups for "${host}" in your browser address bar, then retry Sign in with Google.`,
      ],
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      message: 'Google Sign-In window was closed before completing sign-in.',
      steps: [],
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      message: 'Network error while connecting to Google Sign-In. Check your connection and try again.',
      steps: [],
    };
  }

  if (code === 'API_UNREACHABLE' || status === 404) {
    return {
      code: code || 'API_UNREACHABLE',
      message: `Google popup completed, but the backend verification route (/api/auth/google) returned 404 on "${host}".`,
      steps: [
        'Redeploy to Vercel from the project root containing vercel.json and api/[...route].ts (or set VITE_API_BASE_URL to your backend URL).',
        'In Vercel Project Settings → Environment Variables, set SESSION_SECRET (min 16 chars) and Node.js 22.x.',
      ],
    };
  }

  if (code.startsWith('auth/')) {
    return {
      code,
      message: `Google Sign-In failed (${code}) on "${host}".`,
      steps: [
        `Verify Firebase Console (Project: ${projectId}) has "${host}" under Authorized domains and Google enabled under Sign-in method.`,
      ],
    };
  }

  if (msg && !msg.includes('Firebase:')) {
    return { code: code || undefined, message: msg, steps: [] };
  }

  return {
    code: code || undefined,
    message: 'Unable to complete Google Sign-In right now. Please try again.',
    steps: [],
  };
}

export function formatGoogleAuthError(
  err: unknown,
  context: GoogleAuthErrorContext = {},
): string {
  return buildGoogleAuthHelp(err, context).message;
}
