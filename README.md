# Cadence — Personal Life Tracker (Black + Purple)

A mobile-first, installable PWA Personal Life Tracker built with **HTML, CSS, Vanilla ES Modules JavaScript, Firebase Authentication (Google Sign-In), and Cloud Firestore** — engineered for a **₹0 initial budget** (Firebase Spark free plan + Vercel Hobby / GitHub Pages).

## Strict Black + Purple Design System
- **Main background:** `#09090D`
- **Secondary background:** `#111016`
- **Card background:** `#191421`
- **Elevated surface:** `#21192B`
- **Primary purple:** `#A855F7` | **Secondary:** `#9333EA` | **Soft:** `#C084FC` | **Light:** `#D8B4FE`
- **Border:** `#30243D`
- **Text:** `#F5F3F7` / `#A49AAF` / `#777080`
- Optional Light Theme uses monochromatic white, grey, and purple tones.

## Features
- **Mobile-First Bottom Navigation**: Home, Goals, Calendar, Reminders, Profile + full drawer menu for Tasks, Habits, Streaks, Daily Records, Personal Journal, Analytics, Settings, and Terms & Conditions.
- **Google Authentication & Multi-User Isolation**: All user data is stored strictly under `users/{uid}/...` and enforced by `firestore.rules`.
- **Dashboard**: Real-time KPIs, Daily Focus ring, Today's Goals, Today's & Pending Tasks, Weekly Progress, Upcoming Reminders & Events, plus 5 Quick Actions (Goal, Task, Reminder, Event, Journal).
- **Goals Hierarchy**: Yearly → Monthly → Daily goals with measurable targets, archiving, and parent progress rollups.
- **Tasks**: Today, Upcoming, Overdue, Completed, All; statuses, priorities, goal linking, search, filters, sorting, and rescheduling.
- **Calendar**: Monthly, Weekly, Daily, and Agenda views; purple-toned events, all-day & recurring events, task deadlines, and time conflict warnings.
- **Reminders & Notifications**: Upcoming, Today, Overdue, Recurring, Completed; snooze (5m, 10m, 30m, 1h, Tomorrow, Custom); recurrence + end dates; in-app Notification Center + Browser Notification API + idempotent delivery.
- **Habits & Streaks**: Daily checklist, weekly grid, monthly calendar with duplicate-proof `{habitId}_{YYYY-MM-DD}` doc IDs; configurable streak qualifying rules and 90-day heatmap.
- **Daily Records & Private Journal**: Historical activity log for any past date + daily notes; strictly private Personal Journal.
- **Analytics & Achievement Sharing**: Chart.js Weekly, Monthly, Yearly, and Custom Range reports; Black + Purple PNG share cards (never exposes journal, email, reminders, or calendar).
- **Terms & Permanent Account Deletion**: Versioned Terms acceptance gate, full JSON export, and verified permanent account deletion.

## Firebase Setup (₹0 Spark Plan)
1. Create a free Firebase project in [Firebase Console](https://console.firebase.google.com/).
2. Enable **Authentication → Sign-in method → Google** and add `localhost` + your production domain to **Authorized domains**.
3. Create **Cloud Firestore** (Production mode) and deploy `firestore.rules` + `firestore.indexes.json`:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
4. Add your Web App config to `js/config/firebase-config.js` (or paste it into the in-app **Configure Firebase Web App** dialog).

## Free-Tier Notification Limitation Note
On the ₹0 Firebase Spark plan, scheduled Cloud Functions require upgrading to Blaze. In-app and browser notifications fire reliably while the app tab or installed PWA is active, with idempotent occurrence tracking. Background push delivery when all browser windows are closed requires a server-side cron + FCM push sender.

## Local Development & Tests
- Start local server: `cmd /c npm run dev` (or visit `http://localhost:3000`)
- Run unit tests: `node --test tests/core.test.js`

## Mobile App Installation (PWA + Future Android APK / iOS)
- **Installable PWA (Immediate)**: Open the deployed HTTPS URL on Android Chrome or iOS Safari and tap **Install App** (or *Add to Home Screen*) to run Cadence as a standalone full-screen mobile app.
- **Android APK / iOS Conversion (Capacitor)**: [capacitor.config.json](capacitor.config.json) is preconfigured (`appId: com.cadence.lifetracker`, `webDir: "."`). To wrap into a native Android/iOS project:
  ```bash
  npm install @capacitor/core @capacitor/cli @capacitor/android
  npx cap add android
  npx cap sync android
  npx cap open android
  ```
