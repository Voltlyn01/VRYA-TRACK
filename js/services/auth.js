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
import { ensureUserInitialized, LOCAL_TEST_UID } from './db.js';

export const CURRENT_TERMS_VERSION = '1.0.0';
const LOCAL_TEST_FLAG = 'cadence_local_test_mode';

export const LOCAL_TEST_USER = {
  uid: LOCAL_TEST_UID,
  displayName: 'Test User',
  email: 'test@local.dev',
  photoURL: ''
};

let authCallbackRef = null;

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export function isLocalTestMode() {
  return localStorage.getItem(LOCAL_TEST_FLAG) === '1';
}

export async function enterLocalTestMode() {
  localStorage.setItem(LOCAL_TEST_FLAG, '1');
  await ensureUserInitialized(LOCAL_TEST_USER);
  if (authCallbackRef) authCallbackRef(LOCAL_TEST_USER);
}

export function subscribeToAuth(callback) {
  authCallbackRef = callback;
  if (isLocalTestMode()) {
    callback(LOCAL_TEST_USER);
    return () => {};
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
  if (isLocalTestMode()) {
    localStorage.removeItem(LOCAL_TEST_FLAG);
    if (authCallbackRef) authCallbackRef(null);
    return;
  }
  const { auth } = initFirebase();
  if (!auth) return;
  await firebaseSignOut(auth);
}
