// Optional Vercel Serverless Function for Server-Side Permanent Account Deletion
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const SUBCOLLECTIONS = [
  'goals',
  'tasks',
  'events',
  'reminders',
  'habits',
  'habitLogs',
  'dailyRecords',
  'fixedTasks',
  'fixedTaskLogs',
  'achievements',
  'focusSessions',
  'pushSubscriptions',
  'notificationLogs',
  'journal',
  'notifications',
  'settings'
];

function getAdmin() {
  if (!process.env.FIREBASE_ADMIN_PROJECT_ID || !process.env.FIREBASE_ADMIN_CLIENT_EMAIL || !process.env.FIREBASE_ADMIN_PRIVATE_KEY) {
    return null;
  }
  if (!getApps().length) {
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
        clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY.replace(/\\n/g, '\n')
      })
    });
  }
  return { auth: getAuth(), db: getFirestore() };
}

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const ipHits = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const prev = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, prev);
    return true;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  return false;
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const { hostname } = new URL(origin);
    return hostname === 'vyratrack.vercel.app' || hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAllowedOrigin(req)) return res.status(403).json({ error: 'Origin not allowed' });

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  if (isRateLimited(clientIp)) {
    res.setHeader('Retry-After', '600');
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }

  const admin = getAdmin();
  if (!admin) return res.status(501).json({ error: 'Server-side Admin SDK not configured.' });

  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: 'Missing Bearer ID token.' });

  try {
    const decoded = await admin.auth.verifyIdToken(match[1], true);
    const uid = decoded.uid;

    for (const col of SUBCOLLECTIONS) {
      const colRef = admin.db.collection('users').doc(uid).collection(col);
      let snap = await colRef.limit(400).get();
      while (!snap.empty) {
        const batch = admin.db.batch();
        snap.docs.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
        snap = await colRef.limit(400).get();
      }
    }

    await admin.db.collection('users').doc(uid).delete();
    await admin.auth.deleteUser(uid);
    return res.status(200).json({ deleted: true });
  } catch {
    return res.status(403).json({ error: 'Authentication verification or account deletion failed.' });
  }
}
