import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

function isConfiguredProjectId(projectId: string | undefined): projectId is string {
  return Boolean(projectId && !projectId.startsWith('remixed-'));
}

export function getFirebaseAdminAuth() {
  if (!isConfiguredProjectId(firebaseConfig.projectId)) {
    throw new Error('Firebase Authentication is not configured for this environment.');
  }
  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
  return getAuth(app);
}

export async function verifyFirebaseGoogleIdToken(idToken: string): Promise<DecodedIdToken> {
  const adminAuth = getFirebaseAdminAuth();
  return adminAuth.verifyIdToken(idToken);
}
