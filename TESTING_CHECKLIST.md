# Testing Checklist — Cadence Personal Life Tracker

## 1. Two-Account Isolation & Security
- [ ] Sign in with **Google Account A**; verify profile and default settings are created under `users/{uidA}`.
- [ ] Sign in again with **Google Account A**; verify no duplicate profile is created.
- [ ] Sign in with **Google Account B** in an incognito window.
- [ ] Verify Account B has an independent workspace and cannot read/write `users/{uidA}/...` (`PERMISSION_DENIED`).

## 2. Core Modules & Flows
- [ ] **Terms Gate**: Accept Terms v1.0.0 on first login; verify it is not requested again on subsequent logins.
- [ ] **Dashboard**: Verify real counts, Daily Focus ring, and all 5 Quick Actions (Goal, Task, Reminder, Event, Journal).
- [ ] **Goals**: Create Yearly, Monthly (linked to Yearly), and Daily goals; verify parent progress rollups.
- [ ] **Tasks**: Test Today, Upcoming, Overdue, Completed tabs, search, sort, filters, and reschedule.
- [ ] **Calendar**: Test Month, Week, Day, Agenda views, task deadlines, and event overlap conflict warnings.
- [ ] **Reminders**: Test Snooze (5m, 1h, Tomorrow, Custom), recurring completion advancement, and Notification Center.
- [ ] **Habits & Streaks**: Verify `{habitId}_{date}` prevents duplicate completions; verify streak rules and 90-day heatmap.
- [ ] **Daily Records & Journal**: Inspect past dates, save daily notes, and verify Journal entries are excluded from Share Cards.
- [ ] **Analytics & Sharing**: Test Weekly, Monthly, Yearly, and Custom date ranges; download Black + Purple PNG share card.
- [ ] **Themes & Responsiveness**: Test Dark (`#09090D` + `#A855F7`), Light, and System themes on mobile (`375px`) and desktop (`1280px`).
- [ ] **Data Export & Permanent Account Deletion**: Export JSON, then test Delete Account (`DELETE` + Google reauthentication).
