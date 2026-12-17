// Service Worker for VYRA TRACK (PWA + Notifications)
const CACHE_NAME = 'vyra-track-pwa-v4';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/logo.jpg',
  '/css/tokens.css',
  '/css/base.css',
  '/css/layout.css',
  '/css/components.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/')) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetRoute = (event.notification.data && event.notification.data.route) || '#/calendar';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NAVIGATE', route: targetRoute });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/' + targetRoute);
      }
    })
  );
});

// Background Daily IST Notifications (Asia/Kolkata, UTC+05:30)
const SW_STATE_CACHE = 'vyra-ist-notif-state';
const SW_DAILY_SLOTS = [
  { id: 'ist_0700', hour: 7, minute: 0, title: 'START YOUR DAY', body: 'Start your day! Set your tasks and plan what you want to accomplish today.' },
  { id: 'ist_1100', hour: 11, minute: 0, title: 'KEEP GOING', body: 'Keep completing your tasks! Stay focused and maintain your momentum.' },
  { id: 'ist_1600', hour: 16, minute: 0, title: 'PROGRESS CHECK', body: "Hope you're completing your tasks on time! Check your pending tasks and keep going." },
  { id: 'ist_2200', hour: 22, minute: 0, title: 'FINISH STRONG', body: "Good work! Complete anything that's still left. Finish strong and prepare for tomorrow." }
];

function getIstPartsSw(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute);
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    totalMinutes: hour * 60 + minute
  };
}

async function readSwNotifState() {
  try {
    const cache = await caches.open(SW_STATE_CACHE);
    const res = await cache.match('/__sw_ist_state');
    if (res) return await res.json();
  } catch {
    // Ignore
  }
  return { enabled: true, sent: [] };
}

async function writeSwNotifState(state) {
  try {
    const cache = await caches.open(SW_STATE_CACHE);
    await cache.put('/__sw_ist_state', new Response(JSON.stringify(state)));
  } catch {
    // Ignore
  }
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'DAILY_IST_PREF') {
    event.waitUntil(
      readSwNotifState().then((st) => writeSwNotifState({ ...st, enabled: Boolean(event.data.enabled) }))
    );
  }
});

async function runSwDailyIstCheck() {
  const st = await readSwNotifState();
  if (!st.enabled) return;

  const ist = getIstPartsSw(new Date());
  const sentSet = new Set(st.sent || []);
  let changed = false;

  for (const slot of SW_DAILY_SLOTS) {
    const slotMin = slot.hour * 60 + slot.minute;
    if (ist.totalMinutes < slotMin || ist.totalMinutes >= slotMin + 59) continue;
    const key = `${slot.id}_${ist.dateKey}`;
    if (sentSet.has(key)) continue;

    sentSet.add(key);
    changed = true;
    await self.registration.showNotification(`VYRA TRACK — ${slot.title}`, {
      body: slot.body,
      icon: '/assets/logo.jpg',
      tag: key,
      data: { route: '#/dashboard' }
    });
  }

  if (changed) {
    await writeSwNotifState({ ...st, sent: Array.from(sentSet).slice(-60) });
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'vyra-daily-ist-notifs') {
    event.waitUntil(runSwDailyIstCheck());
  }
});

self.addEventListener('push', (event) => {
  const data = event.data ? (() => { try { return event.data.json(); } catch { return { title: 'VYRA TRACK', body: event.data.text() }; } })() : null;
  if (data && data.title) {
    event.waitUntil(
      self.registration.showNotification(data.title, {
        body: data.body || '',
        icon: '/assets/logo.jpg',
        tag: data.tag || `vyra_push_${Date.now()}`,
        data: { route: data.route || '#/dashboard' }
      })
    );
  } else {
    event.waitUntil(runSwDailyIstCheck());
  }
});
