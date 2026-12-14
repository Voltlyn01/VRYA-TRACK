// Privacy Service: Full JSON Data Export & Idempotent Permanent Account Deletion
import {
  collection,
  getDocs,
  deleteDoc,
  doc,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { deleteUser } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initFirebase } from '../config/firebase-config.js';
import { reauthenticateWithGoogle, signOutUser } from './auth.js';
import { getUserProfile, getUserPreferences, listCollection, LOCAL_TEST_UID } from './db.js';

export const USER_SUBCOLLECTIONS = [
  'goals',
  'tasks',
  'events',
  'reminders',
  'habits',
  'habitLogs',
  'dailyRecords',
  'journal',
  'notifications',
  'settings'
];

export async function exportAllUserData(uid) {
  const profile = await getUserProfile(uid);
  const preferences = await getUserPreferences(uid);
  const exported = {
    exportedAt: new Date().toISOString(),
    uid,
    profile,
    preferences,
    collections: {}
  };

  if (uid === LOCAL_TEST_UID) {
    for (const colName of USER_SUBCOLLECTIONS) {
      if (colName === 'settings') continue;
      exported.collections[colName] = await listCollection(uid, colName, null, 'desc', 1000);
    }
  } else {
    const { db } = initFirebase();
    for (const colName of USER_SUBCOLLECTIONS) {
      if (colName === 'settings') continue;
      const snap = await getDocs(collection(db, 'users', uid, colName));
      exported.collections[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
  }

  const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vyra-track-export-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function deleteAccountPermanently(onProgress = () => {}) {
  if (localStorage.getItem('cadence_local_test_mode') === '1') {
    onProgress('Clearing local test data...');
    localStorage.removeItem('cadence_local_test_db');
    await signOutUser();
    onProgress('Local test account deleted.');
    return { method: 'local', deleted: true };
  }

  const { auth, db } = initFirebase();
  const user = auth?.currentUser;
  if (!user) throw new Error('No authenticated user found.');

  onProgress('Reauthenticating with Google...');
  await reauthenticateWithGoogle();

  const idToken = await user.getIdToken(true);
  const uid = user.uid;

  try {
    onProgress('Checking server deletion service...');
    const res = await fetch('/api/delete-account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`
      }
    });
    if (res.ok) {
      const data = await res.json();
      if (data.deleted) {
        onProgress('Account permanently deleted.');
        return { method: 'server', deleted: true };
      }
    }
  } catch {
    // Fallback to verified client-side batch deletion on static hosting
  }

  for (const colName of USER_SUBCOLLECTIONS) {
    onProgress(`Deleting ${colName}...`);
    const snap = await getDocs(collection(db, 'users', uid, colName));
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  onProgress('Deleting user profile...');
  await deleteDoc(doc(db, 'users', uid));

  onProgress('Deleting authentication account...');
  await deleteUser(user);

  onProgress('Account permanently deleted.');
  return { method: 'client', deleted: true };
}
