// Centralized Cloud Firestore Service (Strictly scoped to users/{uid}/...)
import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { initFirebase } from '../config/firebase-config.js';
import { getLocalTimezone } from '../utils/dates.js';

function getDb() {
  const { db } = initFirebase();
  if (!db) throw new Error('Firestore is not initialized.');
  return db;
}

export const DEFAULT_PREFERENCES = {
  theme: 'dark',
  timezone: getLocalTimezone(),
  dateFormat: 'MMM D, YYYY',
  weekStartsOn: 1,
  defaultCalendarView: 'month',
  notificationsEnabled: true,
  browserNotificationsEnabled: false,
  reminderLeadMinutes: 0,
  streakIncludeDailyGoals: true,
  streakQualifyingHabitIds: []
};

export async function ensureUserInitialized(user) {
  if (!user || !user.uid) return null;

  const db = getDb();
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    const preAuthTerms = localStorage.getItem('cadence_preauth_terms_version');
    await setDoc(userRef, {
      uid: user.uid,
      email: user.email || '',
      fullName: user.displayName || 'User',
      displayName: user.displayName || 'User',
      photoURL: user.photoURL || '',
      bio: '',
      termsAcceptedVersion: preAuthTerms || null,
      termsAcceptedAt: preAuthTerms ? new Date().toISOString() : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } else {
    await updateDoc(userRef, {
      email: user.email || '',
      photoURL: user.photoURL || '',
      updatedAt: serverTimestamp()
    });
  }

  const prefRef = doc(db, 'users', user.uid, 'settings', 'preferences');
  const prefSnap = await getDoc(prefRef);
  if (!prefSnap.exists()) {
    await setDoc(prefRef, {
      uid: user.uid,
      ...DEFAULT_PREFERENCES,
      timezone: getLocalTimezone(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  return (await getDoc(userRef)).data();
}

export async function getUserProfile(uid) {
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function updateUserProfile(uid, data) {
  const db = getDb();
  await updateDoc(doc(db, 'users', uid), {
    ...data,
    uid,
    updatedAt: serverTimestamp()
  });
}

export async function getUserPreferences(uid) {
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', uid, 'settings', 'preferences'));
  return snap.exists() ? { ...DEFAULT_PREFERENCES, ...snap.data() } : { ...DEFAULT_PREFERENCES };
}

export async function updateUserPreferences(uid, data) {
  const db = getDb();
  await setDoc(
    doc(db, 'users', uid, 'settings', 'preferences'),
    { ...data, uid, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function listCollection(uid, colName, orderField = 'createdAt', orderDir = 'desc', maxDocs = 500) {
  const db = getDb();
  const colRef = collection(db, 'users', uid, colName);
  try {
    const q = orderField
      ? query(colRef, orderBy(orderField, orderDir), limit(maxDocs))
      : query(colRef, limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    const snap = await getDocs(query(colRef, limit(maxDocs)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
}

export async function createItem(uid, colName, data) {
  const db = getDb();
  const colRef = collection(db, 'users', uid, colName);
  const payload = {
    ...data,
    uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  const ref = await addDoc(colRef, payload);
  return { id: ref.id, ...payload };
}

export async function setItemWithId(uid, colName, docId, data) {
  const db = getDb();
  const ref = doc(db, 'users', uid, colName, docId);
  await setDoc(
    ref,
    {
      ...data,
      uid,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
  return { id: docId, ...data };
}

export async function updateItem(uid, colName, docId, data) {
  const db = getDb();
  const ref = doc(db, 'users', uid, colName, docId);
  await updateDoc(ref, {
    ...data,
    uid,
    updatedAt: serverTimestamp()
  });
}

export async function deleteItem(uid, colName, docId) {
  const db = getDb();
  await deleteDoc(doc(db, 'users', uid, colName, docId));
}

export async function batchDeleteDocs(uid, colName, docIds) {
  if (!docIds.length) return;
  const db = getDb();
  for (let i = 0; i < docIds.length; i += 400) {
    const batch = writeBatch(db);
    docIds.slice(i, i + 400).forEach((id) => {
      batch.delete(doc(db, 'users', uid, colName, id));
    });
    await batch.commit();
  }
}
