import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

function getFirebaseAuthInstance(): Auth {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

export const firebaseAuth = getFirebaseAuthInstance();
export const firebaseProjectId = firebaseConfig.projectId;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export async function signInWithGooglePopup(): Promise<string> {
  const credential = await signInWithPopup(firebaseAuth, googleProvider);
  return credential.user.getIdToken();
}

export async function signOutFirebase(): Promise<void> {
  try {
    if (firebaseAuth.currentUser) {
      await signOut(firebaseAuth);
    }
  } catch {
    // Ignore client sign-out errors during session cleanup
  }
}
