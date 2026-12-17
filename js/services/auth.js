// Authentication Service — Firebase Google Sign-In
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signInWithCredential,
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

let activeAuthListener = null;
let lastAuthAttemptAt = 0;
let authInFlight = false;
const AUTH_COOLDOWN_MS = 2000;

function assertAuthRateLimit() {
  const now = Date.now();
  if (authInFlight) {
    throw new Error('Sign-in is already in progress. Please wait.');
  }
  if (now - lastAuthAttemptAt < AUTH_COOLDOWN_MS) {
    throw new Error('Too many sign-in attempts. Please wait a moment.');
  }
  lastAuthAttemptAt = now;
}

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export function subscribeToAuth(callback) {
  activeAuthListener = callback;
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
  return onAuthStateChanged(auth, (user) => {
    callback(user);
  });
}

export function isMedianApp() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.median ||
    window.gonative ||
    /gonative|median/i.test(navigator.userAgent || '')
  );
}

async function tryMedianGoogleSignIn(auth) {
  const bridge = window.median?.socialLogin?.google || window.gonative?.socialLogin?.google;
  if (!bridge || typeof bridge.login !== 'function') return null;

  const res = await bridge.login();
  const idToken = res?.idToken || res?.id_token || res?.token;
  if (!idToken) {
    throw new Error('Google Sign-In cancelled or no ID token returned.');
  }
  const credential = GoogleAuthProvider.credential(idToken);
  const result = await signInWithCredential(auth, credential);
  await ensureUserInitialized(result.user);
  return result.user;
}

export async function signInWithGoogle() {
  const { configured, auth } = initFirebase();
  if (!configured || !auth) {
    throw new Error('Firebase is not configured yet.');
  }
  assertAuthRateLimit();
  authInFlight = true;
  try {
    await setPersistence(auth, browserLocalPersistence);

    // Use Median.co native Google Social Login when available inside APK/IPA
    if (isMedianApp()) {
      const medianUser = await tryMedianGoogleSignIn(auth);
      if (medianUser) return medianUser;
    }

    try {
      const result = await signInWithPopup(auth, provider);
      const user = result.user;
      await ensureUserInitialized(user);
      return user;
    } catch (err) {
      if (err?.code === 'auth/unauthorized-domain') {
        throw new Error(`Add "${window.location.hostname}" to Firebase Console → Authentication → Authorized domains.`);
      }
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        throw new Error('Sign-in popup was closed. Please try again.');
      }
      if (
        err?.code === 'auth/popup-blocked' ||
        err?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, provider);
        return null;
      }
      throw err;
    }
  } finally {
    authInFlight = false;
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
  try {
    const medianLogout = window.median?.socialLogin?.google?.logout || window.gonative?.socialLogin?.google?.logout;
    if (typeof medianLogout === 'function') {
      await medianLogout();
    }
  } catch {
    // Ignore Median logout errors
  }

  const { auth } = initFirebase();
  if (auth) {
    try {
      await firebaseSignOut(auth);
    } catch (err) {
      console.error('[auth] signOut error:', err);
    }
  }
  if (typeof activeAuthListener === 'function') {
    activeAuthListener(null);
  }
}
