export interface GoogleTokenClaimsInput {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean;
  name?: string | null;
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

export function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google Sign-In window was closed before completing sign-in.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google Sign-In. Check your connection and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Google Sign-In.';
  }
  if (msg && !msg.includes('Firebase:')) {
    return msg;
  }
  return 'Unable to complete Google Sign-In right now. Please try again.';
}
