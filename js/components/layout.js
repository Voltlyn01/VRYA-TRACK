// Application Shell: Collapsible Sidebar, Compact Topbar, Mobile Bottom Nav & Notification Drawer
import { icon } from '../utils/icons.js';
import { escapeHtml } from '../utils/validators.js';
import { formatDateTime } from '../utils/dates.js';

export const NAV_SECTIONS = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' }
    ]
  },
  {
    title: 'Planning',
    items: [
      { id: 'tasks', label: 'Daily Tasks', icon: 'check-square' },
      { id: 'calendar', label: 'Calendar & Alarms', icon: 'calendar' }
    ]
  },
  {
    title: 'Personal Tracking',
    items: [
      { id: 'records', label: 'Daily Records', icon: 'history' }
    ]
  },
  {
    title: 'Account',
    items: [
      { id: 'profile', label: 'Profile', icon: 'user' },
      { id: 'settings', label: 'Settings', icon: 'settings' },
      { id: 'terms', label: 'Terms & Conditions', icon: 'file-text' }
    ]
  }
];

// Mobile bottom navigation items: Home, Tasks, Calendar, Records, Profile
export const MOBILE_PRIMARY_TABS = [
  { id: 'dashboard', label: 'Home', icon: 'layout-dashboard' },
  { id: 'tasks', label: 'Tasks', icon: 'check-square' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'records', label: 'Records', icon: 'history' },
  { id: 'profile', label: 'Profile', icon: 'user' }
];

export function renderAppShell({
  route,
  profile,
  user,
  notifications = [],
  unreadCount = 0,
  overdueRemindersCount = 0,
  theme = 'dark',
  sidebarCollapsed = false,
  mobileMenuOpen = false,
  notifDrawerOpen = false,
  canInstallPwa = false
}) {
  const displayName = profile?.displayName || user?.displayName || 'User';
  const email = user?.email || '';
  const photoURL = profile?.photoURL || user?.photoURL || '';
  const initials = displayName.slice(0, 2).toUpperCase();

  const currentItem = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.id === route);
  const pageTitle = currentItem ? currentItem.label : 'Dashboard';

  const shellClasses = [
    'app-shell',
    sidebarCollapsed ? 'sidebar-collapsed' : '',
    mobileMenuOpen ? 'mobile-sidebar-open' : ''
  ].filter(Boolean).join(' ');

  return `
    <div class="${shellClasses}" id="app-shell">
      <div class="sidebar-backdrop" id="sidebar-backdrop"></div>

      <aside class="sidebar" aria-label="Primary Navigation">
        <div class="sidebar-header">
          <a href="#/dashboard" class="brand-mark">
            <span class="brand-icon">${icon('check', 15)}</span>
            <span class="brand-text">VYRA TRACK</span>
          </a>
          <button type="button" class="icon-btn desktop-collapse-btn" id="toggle-sidebar-btn" title="Toggle sidebar" aria-label="Toggle sidebar">
            ${icon('panel-left', 16)}
          </button>
        </div>

        <nav class="sidebar-nav">
          ${NAV_SECTIONS.map((section) => `
            <div class="nav-section">
              <div class="nav-section-title">${escapeHtml(section.title)}</div>
              ${section.items.map((item) => {
                const badge = item.id === 'calendar' && overdueRemindersCount > 0
                  ? `<span class="nav-badge">${overdueRemindersCount}</span>`
                  : '';
                return `
                  <a href="#/${item.id}" class="nav-item ${route === item.id ? 'active' : ''}" data-nav="${item.id}" title="${escapeHtml(item.label)}">
                    ${icon(item.icon, 16)}
                    <span class="nav-label">${escapeHtml(item.label)}</span>
                    ${badge}
                  </a>
                `;
              }).join('')}
            </div>
          `).join('')}
        </nav>

        <div class="sidebar-footer">
          <a href="#/profile" class="sidebar-user-btn" title="Profile & Account">
            ${photoURL
              ? `<img src="${escapeHtml(photoURL)}" alt="" class="avatar-sm" referrerpolicy="no-referrer" />`
              : `<span class="avatar-sm">${escapeHtml(initials)}</span>`
            }
            <div class="sidebar-user-meta">
              <div class="sidebar-user-name truncate">${escapeHtml(displayName)}</div>
              <div class="sidebar-user-email truncate">${escapeHtml(email)}</div>
            </div>
          </a>
          <div class="text-muted nav-label" style="font-size: 10px; text-align: center; margin-top: 8px; opacity: 0.75;">
            Developed by Suvajit Saha
          </div>
        </div>
      </aside>

      <div class="main-wrapper">
        <header class="topbar">
          <div class="topbar-left">
            <button type="button" class="icon-btn mobile-menu-btn" id="mobile-menu-btn" aria-label="Open menu">
              ${icon('menu', 18)}
            </button>
            <h1 class="topbar-title truncate">${escapeHtml(pageTitle)}</h1>
          </div>

          <div class="topbar-right">
            ${canInstallPwa ? `<button type="button" class="btn btn-primary btn-sm" id="pwa-install-btn">${icon('download', 14)} Install App</button>` : ''}
            ${user?.uid === 'local-test-user' ? `<span class="badge badge-accent">Local Test</span>` : ''}
            <button type="button" class="icon-btn" id="topbar-notif-btn" title="Notifications" aria-label="Notifications">
              ${icon('bell', 16)}
              ${unreadCount > 0 ? `<span class="unread-dot">${unreadCount > 99 ? '99+' : unreadCount}</span>` : ''}
            </button>
          </div>
        </header>

        <main class="page-content" id="page-content">
          <div class="app-boot-loader" style="min-height: 50vh;"><div class="boot-spinner"></div></div>
        </main>
      </div>

      <nav class="mobile-bottom-nav" aria-label="Mobile Navigation">
        ${MOBILE_PRIMARY_TABS.map((t) => `
          <a href="#/${t.id}" class="mobile-nav-btn ${route === t.id ? 'active' : ''}">
            ${icon(t.icon, 18)}
            <span>${escapeHtml(t.label)}</span>
          </a>
        `).join('')}
      </nav>

      ${notifDrawerOpen ? renderNotificationDrawer(notifications) : ''}
    </div>
  `;
}

function renderNotificationDrawer(notifications) {
  return `
    <aside class="notif-drawer" id="notif-drawer" aria-label="Notification Center">
      <div class="card-header" style="padding: 12px 16px; margin: 0; border-bottom: 1px solid var(--border-subtle);">
        <span class="card-title">${icon('bell', 15)} Notifications</span>
        <div class="flex items-center gap-2">
          ${notifications.some((n) => !n.read)
            ? `<button type="button" class="btn btn-ghost btn-sm" id="notif-mark-all">Mark all read</button>`
            : ''}
          ${notifications.length
            ? `<button type="button" class="btn btn-ghost btn-sm" id="notif-clear-all">Clear</button>`
            : ''}
          <button type="button" class="icon-btn" id="notif-close-btn" aria-label="Close notifications">${icon('x', 15)}</button>
        </div>
      </div>
      <div style="overflow-y: auto; max-height: 400px;">
        ${notifications.length === 0
          ? `<div class="empty-state" style="padding: 32px 16px;">
              <div class="empty-state-title">All caught up</div>
              <div class="empty-state-desc">No notifications right now.</div>
            </div>`
          : `<div class="list-stack">
              ${notifications.slice(0, 30).map((n) => `
                <div class="list-row" style="${n.read ? 'opacity: 0.65;' : ''}">
                  <div class="list-row-main" style="flex-direction: column; gap: 2px;">
                    <div class="flex items-center justify-between w-full gap-2">
                      <span class="list-row-title">${escapeHtml(n.title)}</span>
                      ${!n.read ? `<span class="badge badge-accent">New</span>` : ''}
                    </div>
                    ${n.body ? `<div class="text-secondary" style="font-size: var(--text-xs);">${escapeHtml(n.body)}</div>` : ''}
                    <div class="list-row-sub">${escapeHtml(formatDateTime(n.createdAt || n.createdAtIso))}</div>
                  </div>
                  ${!n.read
                    ? `<button type="button" class="icon-btn notif-read-one" data-id="${escapeHtml(n.id)}" title="Mark as read">${icon('check', 14)}</button>`
                    : ''}
                </div>
              `).join('')}
            </div>`
        }
      </div>
    </aside>
  `;
}
