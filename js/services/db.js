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
  writeBatch,
  runTransaction
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { initFirebase } from '../config/firebase-config.js';
import { getLocalTimezone } from '../utils/dates.js';

export const LOCAL_TEST_UID = 'local-test-user';

function isLocalTest(uid) {
  return uid === LOCAL_TEST_UID;
}

function getLocalStore() {
  try {
    const raw = localStorage.getItem('cadence_local_test_db');
    return raw ? JSON.parse(raw) : { profile: null, preferences: null, collections: {} };
  } catch {
    return { profile: null, preferences: null, collections: {} };
  }
}

function saveLocalStore(store) {
  localStorage.setItem('cadence_local_test_db', JSON.stringify(store));
}

function getDb() {
  const { db } = initFirebase();
  if (!db) throw new Error('Firestore is not initialized.');
  return db;
}

export const DEFAULT_PREFERENCES = {
  theme: 'dark',
  timezone: 'Asia/Kolkata',
  dateFormat: 'DD/MM/YYYY',
  weekStartsOn: 1,
  defaultCalendarView: 'month',
  notificationsEnabled: true,
  browserNotificationsEnabled: false,
  floatingOverlayEnabled: false,
  reminderLeadMinutes: 0,
  streakIncludeDailyGoals: true,
  streakQualifyingHabitIds: []
};

export async function ensureUserInitialized(user) {
  if (!user || !user.uid) return null;
  if (isLocalTest(user.uid)) {
    const store = getLocalStore();
    if (!store.profile) {
      store.profile = {
        uid: user.uid,
        email: user.email || 'test@local.dev',
        fullName: user.displayName || 'Test User',
        displayName: user.displayName || 'Test User',
        photoURL: '',
        bio: '',
        termsAcceptedVersion: '1.0.0',
        termsAcceptedAt: new Date().toISOString(),
        currentStreak: 0,
        longestStreak: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }
    if (!store.preferences) {
      store.preferences = {
        uid: user.uid,
        ...DEFAULT_PREFERENCES
      };
    }
    saveLocalStore(store);
    return store.profile;
  }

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
      currentStreak: 0,
      longestStreak: 0,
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  return (await getDoc(userRef)).data();
}

export async function getUserProfile(uid) {
  if (isLocalTest(uid)) return getLocalStore().profile;
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function updateUserProfile(uid, data) {
  if (isLocalTest(uid)) {
    const store = getLocalStore();
    store.profile = { ...(store.profile || {}), ...data, uid, updatedAt: new Date().toISOString() };
    saveLocalStore(store);
    return;
  }
  const db = getDb();
  await updateDoc(doc(db, 'users', uid), {
    ...data,
    uid,
    updatedAt: serverTimestamp()
  });
}

export async function getUserPreferences(uid) {
  const fixedRegional = {
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    weekStartsOn: 1,
    defaultCalendarView: 'month'
  };
  if (isLocalTest(uid)) {
    return { ...DEFAULT_PREFERENCES, ...(getLocalStore().preferences || {}), ...fixedRegional };
  }
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', uid, 'settings', 'preferences'));
  return snap.exists()
    ? { ...DEFAULT_PREFERENCES, ...snap.data(), ...fixedRegional }
    : { ...DEFAULT_PREFERENCES, ...fixedRegional };
}

export async function updateUserPreferences(uid, data) {
  if (isLocalTest(uid)) {
    const store = getLocalStore();
    store.preferences = { ...(store.preferences || DEFAULT_PREFERENCES), ...data, uid, updatedAt: new Date().toISOString() };
    saveLocalStore(store);
    return;
  }
  const db = getDb();
  await setDoc(
    doc(db, 'users', uid, 'settings', 'preferences'),
    { ...data, uid, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function listCollection(uid, colName, orderField = 'createdAt', orderDir = 'desc', maxDocs = 500) {
  if (isLocalTest(uid)) {
    return (getLocalStore().collections?.[colName] || []).slice(0, maxDocs);
  }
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
  if (isLocalTest(uid)) {
    const store = getLocalStore();
    if (!store.collections[colName]) store.collections[colName] = [];
    const item = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...data,
      uid,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    store.collections[colName].unshift(item);
    saveLocalStore(store);
    return item;
  }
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
  if (isLocalTest(uid)) {
    const store = getLocalStore();
    if (!store.collections[colName]) store.collections[colName] = [];
    const idx = store.collections[colName].findIndex((x) => x.id === docId);
    const item = { ...(idx >= 0 ? store.collections[colName][idx] : {}), id: docId, ...data, uid, updatedAt: new Date().toISOString() };
    if (idx >= 0) store.collections[colName][idx] = item;
    else store.collections[colName].push(item);
    saveLocalStore(store);
    return item;
  }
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
  if (isLocalTest(uid)) {
    const store = getLocalStore();
    const list = store.collections[colName] || [];
    const idx = list.findIndex((x) => x.id === docId);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...data, uid, updatedAt: new Date().toISOString() };
      saveLocalStore(store);
    }
    return;
  }
  const db = getDb();
  const ref = doc(db, 'users', uid, colName, docId);
  await updateDoc(ref, {
    ...data,
    uid,
    updatedAt: serverTimestamp()
  });
}

export async function deleteItem(uid, colName, docId) {
  if (isLocalTest(uid)) {
    const store = getLocalStore();
    if (store.collections[colName]) {
      store.collections[colName] = store.collections[colName].filter((x) => x.id !== docId);
      saveLocalStore(store);
    }
    return;
  }
  const db = getDb();
  await deleteDoc(doc(db, 'users', uid, colName, docId));
}

export async function batchDeleteDocs(uid, colName, docIds) {
  if (!docIds.length) return;
  if (isLocalTest(uid)) {
    const store = getLocalStore();
    if (store.collections[colName]) {
      const drop = new Set(docIds);
      store.collections[colName] = store.collections[colName].filter((x) => !drop.has(x.id));
      saveLocalStore(store);
    }
    return;
  }
  const db = getDb();
  for (let i = 0; i < docIds.length; i += 400) {
    const batch = writeBatch(db);
    docIds.slice(i, i + 400).forEach((id) => {
      batch.delete(doc(db, 'users', uid, colName, id));
    });
    await batch.commit();
  }
}

/**
 * Atomic transaction for task completion + Daily Record update.
 */
export async function completeTaskWithStreakTransaction(uid, taskId, isCompleting, todayKey) {
  if (!uid || !taskId) throw new Error('Missing user or task ID.');

  if (isLocalTest(uid)) {
    const store = getLocalStore();
    const list = store.collections.tasks || [];
    const idx = list.findIndex((x) => x.id === taskId);
    if (idx < 0) throw new Error('Task not found.');

    const task = list[idx];
    const wasCompleted = task.status === 'completed';
    if (!store.collections.dailyRecords) store.collections.dailyRecords = [];
    let dailyRec = store.collections.dailyRecords.find((r) => r.id === todayKey || r.date === todayKey);
    if (!dailyRec) {
      dailyRec = { id: todayKey, date: todayKey, completedTasksCount: 0, uid };
      store.collections.dailyRecords.unshift(dailyRec);
    }

    if (isCompleting) {
      list[idx] = {
        ...task,
        status: 'completed',
        completedDate: task.completedDate || todayKey,
        completedAtIso: task.completedAtIso || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      if (!wasCompleted) {
        dailyRec.completedTasksCount = Math.max(0, (Number(dailyRec.completedTasksCount) || 0) + 1);
      }
    } else {
      list[idx] = {
        ...task,
        status: 'not_started',
        completedDate: '',
        completedAtIso: '',
        updatedAt: new Date().toISOString()
      };
      if (wasCompleted) {
        dailyRec.completedTasksCount = Math.max(0, (Number(dailyRec.completedTasksCount) || 0) - 1);
      }
    }

    saveLocalStore(store);
    return {
      completedTasksCount: dailyRec.completedTasksCount || 0
    };
  }

  const db = getDb();
  const taskRef = doc(db, 'users', uid, 'tasks', taskId);
  const dailyRef = doc(db, 'users', uid, 'dailyRecords', todayKey);

  return runTransaction(db, async (tx) => {
    const [taskSnap, dailySnap] = await Promise.all([
      tx.get(taskRef),
      tx.get(dailyRef)
    ]);

    if (!taskSnap.exists()) throw new Error('Task not found.');
    const task = taskSnap.data();
    const wasCompleted = task.status === 'completed';
    const dailyData = dailySnap.exists() ? dailySnap.data() : { completedTasksCount: 0 };
    let newDailyDone = Math.max(0, Number(dailyData.completedTasksCount) || 0);

    if (isCompleting) {
      tx.update(taskRef, {
        status: 'completed',
        completedDate: task.completedDate || todayKey,
        completedAtIso: task.completedAtIso || new Date().toISOString(),
        updatedAt: serverTimestamp()
      });
      if (!wasCompleted) newDailyDone += 1;
    } else {
      tx.update(taskRef, {
        status: 'not_started',
        completedDate: '',
        completedAtIso: '',
        updatedAt: serverTimestamp()
      });
      if (wasCompleted) newDailyDone = Math.max(0, newDailyDone - 1);
    }

    tx.set(dailyRef, {
      uid,
      date: todayKey,
      completedTasksCount: newDailyDone,
      updatedAt: serverTimestamp()
    }, { merge: true });

    return {
      completedTasksCount: newDailyDone
    };
  });
}
