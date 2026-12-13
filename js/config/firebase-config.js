// Centralized Firebase Configuration (Spark Free Tier Compatible)
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore,
  enableIndexedDbPersistence
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCLLW_IjpN-BUc-Xt25HEOUccGOMdnwBpg',
  authDomain: 'vrya-track.firebaseapp.com',
  projectId: 'vrya-track',
  storageBucket: 'vrya-track.firebasestorage.app',
  messagingSenderId: '799578453224',
  appId: '1:799578453224:web:cc270ada1f055c9032855d',
  measurementId: 'G-MXVHN548SR'
};

export function getFirebaseConfig() {
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return {
        ...DEFAULT_FIREBASE_CONFIG,
        authDomain: window.location.host
      };
    }
  }
  return DEFAULT_FIREBASE_CONFIG;
}

export function isFirebaseConfigured() {
  const cfg = getFirebaseConfig();
  return Boolean(
    cfg &&
    cfg.apiKey &&
    cfg.projectId &&
    cfg.authDomain &&
    !cfg.apiKey.startsWith('YOUR_') &&
    !cfg.projectId.startsWith('YOUR_')
  );
}

let appInstance = null;
let authInstance = null;
let dbInstance = null;

export function initFirebase() {
  if (!isFirebaseConfigured()) {
    return { configured: false, app: null, auth: null, db: null };
  }

  if (!appInstance) {
    const existing = getApps();
    appInstance = existing.length ? existing[0] : initializeApp(getFirebaseConfig());
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance);

    enableIndexedDbPersistence(dbInstance).catch(() => {});

    if (getFirebaseConfig().measurementId) {
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-analytics.js')
        .then(async ({ getAnalytics, isSupported }) => {
          if (await isSupported()) getAnalytics(appInstance);
        })
        .catch(() => {});
    }
  }

  return {
    configured: true,
    app: appInstance,
    auth: authInstance,
    db: dbInstance
  };
}
