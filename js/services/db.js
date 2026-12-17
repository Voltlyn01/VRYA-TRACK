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
import { getTaskDeadlineMs } from '../utils/accountability.js';
import { toggleFixedTaskInList } from '../utils/fixed-tasks.js';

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
  dailyMotivationalNotifsEnabled: true,
  floatingOverlayEnabled: false,
  reminderLeadMinutes: 0,
  persistentTimerNotif: true,
  defaultTimerTone: 'chime',
  autoShowFloatingTimer: false,
  taskRemindersEnabled: true,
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
  const fixedRegional = {
    timezone: 'Asia/Kolkata',
    dateFormat: 'DD/MM/YYYY',
    weekStartsOn: 1,
    defaultCalendarView: 'month'
  };
  const db = getDb();
  const snap = await getDoc(doc(db, 'users', uid, 'settings', 'preferences'));
  return snap.exists()
    ? { ...DEFAULT_PREFERENCES, ...snap.data(), ...fixedRegional }
    : { ...DEFAULT_PREFERENCES, ...fixedRegional };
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

/**
 * Atomic transaction for task completion + Daily Record update.
 */
export async function completeTaskWithStreakTransaction(uid, taskId, isCompleting, todayKey) {
  if (!uid || !taskId) throw new Error('Missing user or task ID.');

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
      const deadlineMs = getTaskDeadlineMs(task);
      const isLate = deadlineMs !== null && Date.now() > deadlineMs;
      tx.update(taskRef, {
        status: 'completed',
        completedLate: isLate,
        originalDueDate: task.originalDueDate || task.dueDate || '',
        completedDate: task.completedDate || todayKey,
        completedAtIso: task.completedAtIso || new Date().toISOString(),
        updatedAt: serverTimestamp()
      });
      if (!wasCompleted) newDailyDone += 1;
    } else {
      tx.update(taskRef, {
        status: 'not_started',
        completedLate: false,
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

/**
 * Atomic transaction for Daily Fixed Task completion for a specific cycle date (YYYY-MM-DD).
 * Never mutates the fixedTask definition itself; stores daily completion separately in fixedTaskLogs/{cycleDateKey}.
 */
export async function toggleFixedTaskCompletion(uid, cycleDateKey, taskId, isCompleting, totalEnabled = 0) {
  if (!uid || !cycleDateKey || !taskId) throw new Error('Missing user, date, or fixed task ID.');

  const db = getDb();
  const logRef = doc(db, 'users', uid, 'fixedTaskLogs', cycleDateKey);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(logRef);
    const existing = snap.exists() ? snap.data() : { completedIds: [] };
    const nextIds = toggleFixedTaskInList(existing.completedIds, taskId, isCompleting);
    const pct = totalEnabled > 0 ? Math.round((nextIds.length / totalEnabled) * 100) : 0;
    const payload = {
      uid,
      date: cycleDateKey,
      completedIds: nextIds,
      completedCount: nextIds.length,
      totalEnabled,
      pct,
      success: totalEnabled > 0 && nextIds.length >= totalEnabled,
      updatedAt: serverTimestamp()
    };
    tx.set(logRef, payload, { merge: true });
    return { id: cycleDateKey, ...payload };
  });
}

export async function convertTaskToFixedTask(uid, task, cycleDateKey, currentEnabledCount = 0) {
  if (!task || !task.id) throw new Error('Invalid task');
  const created = await createItem(uid, 'fixedTasks', {
    title: task.title || 'Untitled Task',
    description: task.description || '',
    category: task.category || 'Personal',
    reminderTime: task.reminderTime || '',
    enabled: true
  });
  if (task.status === 'completed' && created?.id && cycleDateKey) {
    await toggleFixedTaskCompletion(uid, cycleDateKey, created.id, true, currentEnabledCount + 1);
  }
  await deleteItem(uid, 'tasks', task.id);
  return created;
}

/**
 * Permanently persists newly unlocked achievements without ever duplicating or revoking.
 * Returns the array of newly unlocked achievement objects.
 */
export async function syncUnlockedAchievements(uid, computedAchievements = [], existingSaved = []) {
  if (!uid) return [];
  const savedSet = new Set((existingSaved || []).map((a) => a.id));
  const toUnlock = computedAchievements.filter((a) => a.unlocked && !savedSet.has(a.id));
  if (!toUnlock.length) return [];

  const now = new Date().toISOString();
  const db = getDb();
  const batch = writeBatch(db);
  for (const ach of toUnlock) {
    const ref = doc(db, 'users', uid, 'achievements', ach.id);
    batch.set(ref, {
      id: ach.id,
      uid,
      title: ach.title,
      description: ach.description,
      unlocked: true,
      unlockedAt: now
    }, { merge: true });
  }
  await batch.commit();
  return toUnlock;
}

/**
 * Expires unfinished Same Day Plan tasks from previous cycle dates (after 12:30 AM reset)
 * while preserving their historical records and original dueDate.
 */
export async function expirePastSameDayTasksBatch(uid, expirableTasks = []) {
  if (!uid || !expirableTasks.length) return 0;
  const now = new Date().toISOString();
  const db = getDb();
  for (let i = 0; i < expirableTasks.length; i += 400) {
    const batch = writeBatch(db);
    expirableTasks.slice(i, i + 400).forEach((t) => {
      batch.update(doc(db, 'users', uid, 'tasks', t.id), {
        status: 'expired',
        originalDueDate: t.originalDueDate || t.dueDate || '',
        expiredAt: now,
        updatedAt: serverTimestamp()
      });
    });
    await batch.commit();
  }
  return expirableTasks.length;
}

/**
 * Non-destructive v2 task-system migration.
 * Preserves all existing tasks, logs, and history; promotes any legacy recurring
 * daily tasks into fixedTasks if not already present.
 */
export async function runTaskSystemMigration(uid, profile, data) {
  if (!uid || (profile?.taskSchemaVersion || 0) >= 2) return false;
  const existingFixedTitles = new Set(
    (data?.fixedTasks || []).map((f) => String(f.title || '').trim().toLowerCase())
  );
  const legacyRecurring = (data?.tasks || []).filter(
    (t) => (t.recurrence === 'daily' || t.recurrence === 'weekdays') && t.status !== 'cancelled'
  );
  for (const lt of legacyRecurring) {
    const norm = String(lt.title || '').trim().toLowerCase();
    if (norm && !existingFixedTitles.has(norm)) {
      const created = await createItem(uid, 'fixedTasks', {
        title: lt.title,
        description: lt.description || '',
        category: lt.category || 'Personal',
        reminderTime: lt.reminderTime || '',
        enabled: true,
        migratedFromTaskId: lt.id
      });
      if (created && Array.isArray(data?.fixedTasks)) {
        data.fixedTasks.unshift(created);
      }
      existingFixedTitles.add(norm);
    }
  }
  await updateUserProfile(uid, { taskSchemaVersion: 2 });
  if (profile) profile.taskSchemaVersion = 2;
  return true;
}
