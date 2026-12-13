// Authentication Service — Firebase Google Sign-In
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  reauthenticateWithPopup
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initFirebase } from '../config/firebase-config.js';
import { ensureUserInitialized } from './db.js';

export const CURRENT_TERMS_VERSION = '1.0.0';

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export function subscribeToAuth(callback) {
  try {
    localStorage.removeItem('cadence_local_test_mode');
    localStorage.removeItem('cadence_local_test_db');
    localStorage.removeItem('cadence_firebase_config');
  } catch {
    // Ignore storage cleanup errors
  }
  const { configured, auth } = initFirebase();
  if (!configured || !auth) {
    callback(null);
    return () => {};
  }
  getRedirectResult(auth)
    .then(async (result) => {
      if (result?.user) {
        await ensureUserInitialized(result.user);
      }
    })
    .catch(() => {});
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
  const { configured, auth } = initFirebase();
  if (!configured || !auth) {
    throw new Error('Firebase is not configured yet.');
  }
  await setPersistence(auth, browserLocalPersistence);
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    await ensureUserInitialized(user);
    return user;
  } catch (err) {
    if (
      err?.code === 'auth/popup-blocked' ||
      err?.code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function reauthenticateWithGoogle() {
  const { auth } = initFirebase();
  if (!auth || !auth.currentUser) {
    throw new Error('No authenticated user session found.');
  }
  const reauthProvider = new GoogleAuthProvider();
  reauthProvider.setCustomParameters({
    login_hint: auth.currentUser.email || '',
    prompt: 'select_account'
  });
  return reauthenticateWithPopup(auth.currentUser, reauthProvider);
}

export async function signOutUser() {
  const { auth } = initFirebase();
  if (!auth) return;
  await firebaseSignOut(auth);
}
