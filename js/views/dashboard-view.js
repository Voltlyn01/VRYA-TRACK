// Dashboard Overview — Interactive Control Center (Tasks, Alarms, Events, Weekly Progress)
import {
  toLocalDateKey,
  toLocalTimeKey,
  getGreeting,
  formatDisplayDate,
  addDays,
  getNextRecurrenceDate
} from '../utils/dates.js';
import { classifyTaskAccountability, formatOverdueDuration, MISSED_WARNING_MESSAGES } from '../utils/accountability.js';
import { getFixedTaskCycleDateKey, computeFixedTaskProgress, computeTaskMeters } from '../utils/fixed-tasks.js';
import { escapeHtml, sanitizeText } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import {
  createItem,
  updateItem,
  deleteItem,
  completeTaskWithStreakTransaction,
  toggleFixedTaskCompletion,
  convertTaskToFixedTask,
  syncUnlockedAchievements
} from '../services/db.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { renderRecoveryPanel } from '../components/recovery-panel.js';
import { showToast } from '../components/toast.js';
import { renderEmptyState } from '../components/empty-state.js';
import {
  getMotivationalMessage,
  getTaskCompletionEncouragement,
  computeAchievements,
  computeFixedTaskStreak
} from '../utils/motivation.js';

// Animation rate-limiting timestamps (prevents repetitive motion & DOM particle spam)
const DASH_ENTRANCE_COOLDOWN_MS = 30000;
const CELEBRATION_COOLDOWN_MS = 4000;
const TOGGLE_FEEDBACK_COOLDOWN_MS = 600;
let lastEntranceAnimAt = 0;
let lastCelebrationAt = 0;
let lastToggleFeedbackAt = 0;

function animateCounter(el, targetValue, suffix = '') {
  if (!el) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = `${targetValue}${suffix}`;
    return;
  }
  const duration = 360;
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = `${Math.round(targetValue * eased)}${suffix}`;
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function triggerCompletionCelebration(anchorEl) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const now = Date.now();
  if (now - lastCelebrationAt < CELEBRATION_COOLDOWN_MS) return;
  lastCelebrationAt = now;

  document.querySelectorAll('.vyra-particle-burst').forEach((node) => node.remove());

  const rect = anchorEl?.getBoundingClientRect() || {
    left: window.innerWidth / 2,
    top: window.innerHeight / 3,
    width: 0,
    height: 0
  };
  const burst = document.createElement('div');
  burst.className = 'vyra-particle-burst';
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;

  const count = 12;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = `vyra-particle ${i % 2 === 0 ? '' : 'soft'}`;
    const angle = (Math.PI * 2 * i) / count;
    const dist = 28 + (i % 3) * 14;
    p.style.setProperty('--tx', `${Math.round(Math.cos(angle) * dist)}px`);
    p.style.setProperty('--ty', `${Math.round(Math.sin(angle) * dist - 10)}px`);
    burst.appendChild(p);
  }
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 680);
}

async function loadBrandLogoImage() {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/assets/logo.jpg';
  });
}

async function buildAchievementPngBlob(ach, userName) {
  try {
    const logoImg = await loadBrandLogoImage();
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return null;

    // Deep obsidian background + subtle radial glow
    ctx2d.fillStyle = '#080A0F';
    ctx2d.fillRect(0, 0, 960, 540);
    const redGlow = ctx2d.createRadialGradient(160, 90, 20, 160, 90, 420);
    redGlow.addColorStop(0, 'rgba(165, 31, 53, 0.24)');
    redGlow.addColorStop(1, 'rgba(8, 10, 15, 0)');
    ctx2d.fillStyle = redGlow;
    ctx2d.fillRect(0, 0, 960, 540);

    const goldGlow = ctx2d.createRadialGradient(820, 460, 20, 820, 460, 380);
    goldGlow.addColorStop(0, 'rgba(214, 170, 66, 0.16)');
    goldGlow.addColorStop(1, 'rgba(8, 10, 15, 0)');
    ctx2d.fillStyle = goldGlow;
    ctx2d.fillRect(0, 0, 960, 540);

    // Rounded card surface
    const rx = 36;
    const ry = 36;
    const rw = 888;
    const rh = 468;
    const rr = 24;
    ctx2d.beginPath();
    ctx2d.roundRect(rx, ry, rw, rh, rr);
    ctx2d.fillStyle = '#141822';
    ctx2d.fill();
    ctx2d.lineWidth = 2;
    ctx2d.strokeStyle = 'rgba(214, 170, 66, 0.45)';
    ctx2d.stroke();

    // Clip to card for watermark
    ctx2d.save();
    ctx2d.beginPath();
    ctx2d.roundRect(rx, ry, rw, rh, rr);
    ctx2d.clip();

    if (logoImg) {
      ctx2d.save();
      ctx2d.globalAlpha = 0.08;
      ctx2d.drawImage(logoImg, 590, 110, 290, 290);
      ctx2d.restore();
    }

    // Subtle watermark text
    ctx2d.save();
    ctx2d.globalAlpha = 0.05;
    ctx2d.fillStyle = '#F5E5B5';
    ctx2d.font = 'bold 72px sans-serif';
    ctx2d.fillText('VYRA TRACK', 430, 445);
    ctx2d.restore();

    // Top accent bar
    const barGrad = ctx2d.createLinearGradient(rx, ry, rx + rw, ry);
    barGrad.addColorStop(0, '#A51F35');
    barGrad.addColorStop(0.55, '#D6AA42');
    barGrad.addColorStop(1, '#245A91');
    ctx2d.fillStyle = barGrad;
    ctx2d.fillRect(rx, ry, rw, 5);

    // Brand logo badge + VYRA TRACK label
    if (logoImg) {
      ctx2d.save();
      ctx2d.beginPath();
      ctx2d.roundRect(76, 76, 46, 46, 12);
      ctx2d.clip();
      ctx2d.drawImage(logoImg, 76, 76, 46, 46);
      ctx2d.restore();
    }

    ctx2d.fillStyle = '#F7F4EF';
    ctx2d.font = 'bold 20px sans-serif';
    ctx2d.fillText('VYRA TRACK', 136, 98);
    ctx2d.fillStyle = '#D6AA42';
    ctx2d.font = 'bold 12px sans-serif';
    ctx2d.fillText('ACHIEVEMENT UNLOCKED', 136, 117);

    // Title & description
    ctx2d.fillStyle = '#F5E5B5';
    ctx2d.font = 'bold 46px sans-serif';
    ctx2d.fillText(ach.title, 76, 225);

    ctx2d.fillStyle = '#C2C0C0';
    ctx2d.font = '22px sans-serif';
    ctx2d.fillText(ach.description, 76, 272);

    // Divider
    ctx2d.strokeStyle = 'rgba(214, 170, 66, 0.22)';
    ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    ctx2d.moveTo(76, 384);
    ctx2d.lineTo(884, 384);
    ctx2d.stroke();

    // Footer user & date
    ctx2d.fillStyle = '#E8C875';
    ctx2d.font = 'bold 20px sans-serif';
    ctx2d.fillText(userName || 'VYRA TRACK Member', 76, 440);

    ctx2d.fillStyle = '#9296A1';
    ctx2d.font = '16px monospace';
    ctx2d.fillText(`${new Date().toLocaleDateString('en-GB')} · VYRATRACK`, 650, 440);

    ctx2d.restore();
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  } catch {
    return null;
  }
}

function shareAchievementCard(ach, userName) {
  const shareText = `I unlocked "${ach.title}" (${ach.description}) on VYRA TRACK!`;
  const todayStr = new Date().toLocaleDateString('en-GB');

  openModal({
    title: 'Share Achievement',
    maxWidth: '540px',
    bodyHtml: `
      <div class="vyra-share-preview-card">
        <img src="/assets/logo.jpg" alt="" class="vyra-share-watermark" aria-hidden="true" />
        <div class="vyra-share-top-bar"></div>
        <div class="flex items-center gap-3 mb-4" style="position: relative; z-index: 1;">
          <img src="/assets/logo.jpg" alt="VYRA TRACK" style="width: 38px; height: 38px; border-radius: 10px; object-fit: cover; border: 1px solid var(--gold-border);" />
          <div>
            <div style="font-size: var(--text-sm); font-weight: 700; letter-spacing: 0.04em; color: var(--text-primary);">VYRA TRACK</div>
            <div style="font-size: 11px; font-weight: 600; letter-spacing: 0.06em; color: var(--gold-primary);">ACHIEVEMENT UNLOCKED</div>
          </div>
        </div>

        <div style="position: relative; z-index: 1; padding: 10px 0 18px;">
          <div style="font-size: 1.6rem; font-weight: 700; letter-spacing: -0.02em; color: var(--gold-pale); margin-bottom: 6px;">
            ${escapeHtml(ach.title)}
          </div>
          <div class="text-secondary" style="font-size: var(--text-sm); line-height: 1.5;">
            ${escapeHtml(ach.description)}
          </div>
        </div>

        <div class="flex items-center justify-between pt-3" style="position: relative; z-index: 1; border-top: 1px solid rgba(214, 170, 66, 0.22); font-size: var(--text-xs);">
          <span style="color: var(--gold-soft); font-weight: 600;">${escapeHtml(userName || 'VYRA TRACK Member')}</span>
          <span class="mono text-muted">${escapeHtml(todayStr)} · VYRA TRACK</span>
        </div>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="ach-copy-btn">Copy Text</button>
      <button type="button" class="btn btn-gold btn-sm" id="ach-download-btn">${icon('download', 14)} Download Card</button>
      <button type="button" class="btn btn-primary btn-sm" id="ach-native-share-btn">${icon('share-2', 14)} Share</button>
    `,
    onMount: (el) => {
      el.querySelector('#ach-copy-btn')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard?.writeText(shareText);
          showToast('Achievement text copied', 'success');
        } catch {
          showToast('Could not copy text', 'warning');
        }
      });

      el.querySelector('#ach-download-btn')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const blob = await buildAchievementPngBlob(ach, userName);
          if (blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `vyra-track-${ach.id}.png`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            showToast('VYRA TRACK card downloaded', 'success');
          }
        } finally {
          btn.disabled = false;
        }
      });

      el.querySelector('#ach-native-share-btn')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const blob = await buildAchievementPngBlob(ach, userName);
          if (navigator.share) {
            if (blob) {
              const file = new File([blob], `vyra-track-${ach.id}.png`, { type: 'image/png' });
              if (!navigator.canShare || navigator.canShare({ files: [file] })) {
                await navigator.share({ title: `VYRA TRACK — ${ach.title}`, text: shareText, files: [file] });
                return;
              }
            }
            await navigator.share({ title: `VYRA TRACK — ${ach.title}`, text: shareText });
            return;
          }
          if (blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `vyra-track-${ach.id}.png`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            showToast('Card downloaded (Web Share not supported in this browser)', 'info');
          }
        } catch (err) {
          if (err?.name !== 'AbortError') showToast('Share cancelled or unavailable', 'info');
        } finally {
          btn.disabled = false;
        }
      });
    }
  });
}

function buildWeeklyProgressInnerHtml(tasks, fixedTaskLogs, todayKey, dateFmt) {
  const doneList = tasks.filter((t) => t.status === 'completed');
  const logMap = new Map((fixedTaskLogs || []).map((l) => [l.date || l.id, l]));
  const bars = [];
  let maxBar = 1;
  for (let i = 6; i >= 0; i--) {
    const dk = addDays(todayKey, -i);
    const sameDayCount = doneList.filter((t) => (t.completedDate || t.dueDate) === dk).length;
    const log = logMap.get(dk);
    const fixedCount = log
      ? (Array.isArray(log.completedIds) ? log.completedIds.length : Number(log.completedCount || 0))
      : 0;
    const total = sameDayCount + fixedCount;
    if (total > maxBar) maxBar = total;
    bars.push({
      dateKey: dk,
      label: new Date(dk + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }),
      total,
      fixedCount,
      sameDayCount
    });
  }
  const bestDayTotal = Math.max(0, ...bars.map((b) => b.total));
  const bestDay = bestDayTotal > 0 ? bars.find((b) => b.total === bestDayTotal) : null;
  const weekTotal = bars.reduce((s, b) => s + b.total, 0);
  return `
    <div class="vyra-share-top-bar"></div>
    <div class="card-header" style="position: relative; z-index: 1;">
      <div>
        <h3 class="card-title">${icon('bar-chart-2', 15)} Weekly Progress</h3>
        <p class="text-muted" style="font-size: var(--text-xs); margin-top: 2px;">Fixed + Same Day completions (7 days)</p>
      </div>
      <div class="flex items-center gap-2">
        <span class="badge mono">${weekTotal} total</span>
        ${bestDay ? `<span class="badge badge-gold mono">${icon('crown', 11)} Best: ${escapeHtml(bestDay.label)} (${bestDay.total})</span>` : ''}
      </div>
    </div>
    <div class="weekly-chart-grid">
      ${bars.map((b) => {
        const hPct = Math.max(8, Math.round((b.total / maxBar) * 100));
        const isBest = bestDayTotal > 0 && b.total === bestDayTotal;
        const isToday = b.dateKey === todayKey;
        return `
          <div class="chart-bar-wrap ${isBest ? 'is-best' : ''}" tabindex="0" style="display: flex; flex-direction: column; align-items: center; gap: 5px; height: 100%; justify-content: flex-end;">
            <div class="chart-tooltip mono">${escapeHtml(b.label)} (${escapeHtml(formatDisplayDate(b.dateKey, dateFmt))}): ${b.total} done (${b.fixedCount} fixed · ${b.sameDayCount} plan)</div>
            <span class="mono text-muted" style="font-size: 10px; ${isToday && b.total > 0 ? 'color: var(--gold-pale); font-weight: 600;' : ''}">${b.total}</span>
            <div class="chart-bar-fill" style="width: 100%; max-width: 26px; height: ${hPct}%; background: ${isToday ? 'linear-gradient(180deg, #E11D48 0%, #9F1239 100%)' : 'linear-gradient(180deg, #3B82F6 0%, #1D4ED8 100%)'}; border-radius: 6px 6px 4px 4px; ${isToday && b.total > 0 ? 'box-shadow: 0 4px 14px rgba(225, 29, 72, 0.35);' : ''}"></div>
            <span class="text-muted" style="font-size: 10px; ${isToday ? 'color: var(--gold-soft); font-weight: 700;' : ''}">${escapeHtml(b.label)}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export function renderDashboardView(container, ctx) {
  const { user, profile, preferences, data, refreshData } = ctx;
  const todayKey = getFixedTaskCycleDateKey() || toLocalDateKey();
  const dateFmt = preferences?.dateFormat || 'DD/MM/YYYY';
  const displayName = profile?.displayName || user?.displayName || 'there';

  const tasks = data.tasks || [];
  const reminders = data.reminders || [];
  const events = data.events || [];
  const fixedTasks = [...(data.fixedTasks || [])].sort((a, b) => Number(b.enabled !== false) - Number(a.enabled !== false));
  const fixedTaskLogs = data.fixedTaskLogs || [];
  const savedAchievements = data.achievements || [];
  const meters = computeTaskMeters({ fixedTasks, fixedTaskLogs, tasks, cycleDateKey: todayKey });
  const fixedProgress = meters.fixed;
  const fixedDoneSet = new Set(fixedProgress.completedIds);

  const pendingTasks = tasks.filter((t) => t.status === 'not_started' || t.status === 'in_progress');
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const completedLateTasks = completedTasks.filter((t) => t.completedLate);
  const missedOrOverdueTasks = tasks.filter((t) => {
    const acc = classifyTaskAccountability(t);
    return acc.status === 'missed' || acc.status === 'overdue';
  });
  const dailyTasks = [...meters.sameDay.tasks]
    .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'));
  const dailyTasksDone = meters.sameDay.completed;
  const combinedDailyTotal = meters.overall.total;
  const combinedDailyDone = meters.overall.completedCount;
  const dailyCompletionPct = meters.overall.pct;

  const ringRadius = 26;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (dailyCompletionPct / 100) * ringCirc;

  const upcomingReminders = reminders
    .filter((r) => r.status !== 'completed')
    .sort((a, b) => `${a.date} ${a.time || '09:00'}`.localeCompare(`${b.date} ${b.time || '09:00'}`))
    .slice(0, 6);

  const upcomingEvents = events
    .filter((ev) => ev.date >= todayKey)
    .sort((a, b) => `${a.date} ${a.startTime || '00:00'}`.localeCompare(`${b.date} ${b.startTime || '00:00'}`))
    .slice(0, 6);

  const overdueCount = tasks.filter(
    (t) => t.dueDate && t.dueDate < todayKey && t.status !== 'completed' && t.status !== 'cancelled'
  ).length;
  const motivationText = getMotivationalMessage({
    dailyTotal: dailyTasks.length,
    dailyDone: dailyTasksDone.length,
    overdueCount
  });
  const streak = computeFixedTaskStreak({
    tasks,
    fixedTasks,
    fixedTaskLogs,
    cycleDateKey: todayKey,
    savedLongestStreak: profile?.longestStreak || 0
  });
  const achievements = computeAchievements({
    tasks,
    fixedTasks,
    fixedTaskLogs,
    savedAchievements,
    streak,
    todayKey
  });
  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const dailyRecords = data.dailyRecords || [];
  const recentActiveDays = dailyRecords
    .filter((r) => (r.date || r.id) && Number(r.completedTasksCount) > 0)
    .sort((a, b) => String(b.date || b.id).localeCompare(String(a.date || a.id)))
    .slice(0, 7);

  const shouldAnimateEntrance = Date.now() - lastEntranceAnimAt > DASH_ENTRANCE_COOLDOWN_MS;
  if (shouldAnimateEntrance) lastEntranceAnimAt = Date.now();

  container.innerHTML = `
    <div class="${shouldAnimateEntrance ? 'dash-animate-in' : ''}">
    <div class="royal-hero-card mb-4">
      <div class="vyra-share-top-bar"></div>
      <div class="flex items-center justify-between gap-4" style="flex-wrap: wrap; position: relative; z-index: 1;">
        <div class="flex items-center gap-4">
          <div class="royal-crown-emblem">${icon('flame', 28)}</div>
          <div>
            <div class="flex items-center gap-2 text-secondary" style="font-size: var(--text-xs);">
              <span>Fixed Task Streak</span>
              <span class="text-muted">·</span>
              <span style="color: var(--gold-soft); font-weight: 600;">Resets 12:30 AM</span>
            </div>
            <div id="dash-streak-hero-val" style="font-size: 1.75rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; margin: 2px 0;">
              <span style="color: var(--red-light);">${streak.currentStreak}</span> ${streak.currentStreak === 1 ? 'Day' : 'Days'}
            </div>
            <div class="text-muted mono" id="dash-streak-hero-meta" style="font-size: var(--text-xs);">
              ${streak.currentStreak} / ${streak.nextMilestone} days to ${streak.nextMilestone}-Day Streak
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <span class="badge badge-gold mono" style="padding: 6px 12px; font-size: var(--text-sm);" id="dash-best-streak-badge">
            ${icon('crown', 13)} Best: ${streak.longestStreak} Days
          </span>
        </div>
      </div>

      <div class="progress-track mt-4" style="height: 7px;">
        <div class="progress-fill" id="dash-streak-bar" style="width: ${streak.milestonePct}%"></div>
      </div>
    </div>

    <div class="dash-focus-banner">
      <div>
        <div class="flex items-center gap-2 flex-wrap mb-1" style="font-size: var(--text-xs);">
          <span class="badge badge-accent mono" id="dash-live-time">
            ${icon('clock', 12)} ${escapeHtml(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))}
          </span>
          <span class="text-secondary mono">
            ${escapeHtml(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }))}
          </span>
        </div>
        <h2 class="page-heading">${escapeHtml(getGreeting())}, ${escapeHtml(displayName)}</h2>
        <p class="page-subtitle" id="dash-hero-subtitle" style="margin-top: 4px;">
          ${combinedDailyTotal > 0 ? `${combinedDailyDone} of ${combinedDailyTotal} daily tasks completed.` : 'Add a daily task, start Focus Mode, or schedule an event below.'}
        </p>
      </div>

      <div class="flex items-center gap-4 flex-wrap">
        <div class="dash-ring-wrap">
          <svg class="dash-ring-svg" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="${ringRadius}" fill="none" stroke="var(--border-default)" stroke-width="5"></circle>
            <circle id="dash-ring-progress" class="dash-ring-progress" cx="32" cy="32" r="${ringRadius}" fill="none" stroke="var(--gold-primary)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${ringCirc.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}"></circle>
          </svg>
          <div>
            <div class="mono" id="dash-ring-pct" style="font-size: var(--text-xl); font-weight: 700; line-height: 1.1;">${dailyCompletionPct}%</div>
            <div class="text-muted" style="font-size: var(--text-xs);">Daily Tasks</div>
          </div>
        </div>

        <div class="dash-quick-bar">
          <button type="button" class="btn btn-primary btn-sm" id="qa-task">${icon('plus', 14)} Task</button>
          <a href="#/focus" class="btn btn-info btn-sm">${icon('target', 14)} Focus Mode</a>
          <button type="button" class="btn btn-gold btn-sm" id="qa-event">${icon('calendar', 14)} Event</button>
        </div>
      </div>
    </div>

    <form class="dash-inline-task-bar mb-4" id="inline-daily-task-form">
      ${icon('plus', 16)}
      <input type="text" id="inline-daily-task-input" maxlength="240" placeholder="Add a task and press Enter..." autocomplete="off" style="flex: 1; background: transparent; border: none; outline: none; font-size: var(--text-sm); color: var(--text-primary); min-width: 0;" />
      <select class="select" id="inline-task-section" aria-label="Task section" style="width: auto; height: 32px; font-size: var(--text-xs); flex-shrink: 0;">
        <option value="fixed">Fixed Task</option>
        <option value="same_day" selected>Same Day Plan</option>
      </select>
      <button type="submit" class="btn btn-primary btn-sm">Add Task</button>
    </form>

    <div class="motivation-pill mb-4">
      <div class="motivation-pill-text">
        ${icon('flame', 14)}
        <span id="dash-motivation-text">${escapeHtml(motivationText)}</span>
      </div>
    </div>

    <div id="dash-recovery-slot"></div>

    <section class="card vyra-premium-card mb-4">
      <div class="vyra-share-top-bar"></div>
      <div class="card-header" style="position: relative; z-index: 1;">
        <div>
          <h3 class="card-title">${icon('bar-chart-2', 15)} Daily Progress</h3>
          <p class="text-muted" style="font-size: var(--text-xs); margin-top: 2px;">Complete daily tasks to build and keep your streak alive.</p>
        </div>
        <span class="badge mono">${icon('calendar', 12)} ${escapeHtml(formatDisplayDate(todayKey, dateFmt))}</span>
      </div>
      <div class="royal-daily-metrics">
        <div class="royal-metric-item">
          <span class="stat-icon-pill">${icon('check', 15)}</span>
          <div>
            <div class="text-muted" style="font-size: 11px;">Completed Tasks</div>
            <div class="mono" id="dash-daily-frac" style="font-size: var(--text-lg); font-weight: 700;">${combinedDailyDone} / ${combinedDailyTotal}</div>
            <div class="text-muted" id="dash-meter-meta" style="font-size: 11px;">${combinedDailyTotal ? `${combinedDailyDone} of ${combinedDailyTotal} done (${dailyTasksDone.length}/${dailyTasks.length} tasks · ${fixedProgress.completedCount}/${fixedProgress.total} fixed)` : 'No tasks completed today'}</div>
          </div>
        </div>
        <div class="royal-metric-item">
          <span class="stat-icon-pill" style="color: var(--gold-primary); border-color: var(--gold-border); background: var(--gold-soft-bg);">${icon('target', 15)}</span>
          <div>
            <div class="text-muted" style="font-size: 11px;">Weekly Consistency</div>
            <div class="mono" id="dash-consistency-val" style="font-size: var(--text-lg); font-weight: 700; color: var(--gold-pale);">${streak.weeklyConsistency}%</div>
            <div class="text-muted" id="dash-consistency-sub" style="font-size: 11px;">${streak.activeLast7} of 7 days active</div>
          </div>
        </div>
        <div class="royal-metric-item">
          <span class="stat-icon-pill">${icon('flame', 15)}</span>
          <div>
            <div class="text-muted" style="font-size: 11px;">Total Active Days</div>
            <div class="mono" id="dash-streak-val" style="font-size: var(--text-lg); font-weight: 700;">${streak.totalActiveDays} Days</div>
            <div class="text-muted" id="dash-streak-meta" style="font-size: 11px;">Best streak: ${streak.longestStreak} days</div>
          </div>
        </div>
      </div>
      <div class="flex items-center justify-between gap-2 mt-3 flex-wrap" style="padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.06); font-size: var(--text-xs);">
        <span class="text-muted">Fixed Tasks: <strong class="mono" id="dash-fixed-summary" style="color: var(--gold-pale);">${fixedProgress.completedCount} / ${fixedProgress.total} (${fixedProgress.pct}%)</strong></span>
        <span class="text-muted">Same Day Plan: <strong class="mono" id="dash-sameday-summary" style="color: var(--text-primary);">${meters.sameDay.completedCount} / ${meters.sameDay.total} (${meters.sameDay.pct}%)</strong></span>
        <span class="text-muted">30-Day Rate: <strong class="mono" id="dash-monthly-summary" style="color: var(--blue-soft);">${streak.monthlyConsistency}% (${streak.activeLast30}/30d)</strong></span>
      </div>
    </section>

    <section class="card vyra-premium-card mb-4">
      <div class="vyra-share-top-bar"></div>
      <div class="card-header" style="position: relative; z-index: 1;">
        <h3 class="card-title" style="color: var(--gold-pale);">${icon('award', 15)} Streak Milestone</h3>
      </div>
      <div class="royal-level-split">
        <div>
          <div class="text-muted" style="font-size: var(--text-xs); margin-bottom: 4px;">Current Streak</div>
          <div class="mono" style="font-size: var(--text-xl); font-weight: 700; margin-bottom: 8px;">
            <span style="color: var(--red-light);" id="dash-cur-streak">${streak.currentStreak}</span> / ${streak.nextMilestone} Days
          </div>
          <div class="progress-track" style="height: 7px;">
            <div class="progress-fill" id="dash-streak-bar-2" style="width: ${streak.milestonePct}%"></div>
          </div>
        </div>
        <div class="royal-next-level-box">
          <div class="text-muted" style="font-size: 11px;">Next Milestone</div>
          <div class="flex items-center justify-center gap-1 mt-1" style="font-weight: 700; color: var(--gold-pale);" id="dash-next-milestone-label">
            ${icon('crown', 14)} ${streak.nextMilestone}-Day Streak
          </div>
          <div class="text-muted mono" style="font-size: 11px; margin-top: 2px;">Keep going daily</div>
        </div>
      </div>
    </section>

    <div class="grid-4 mb-4" style="display: none;">
      <div class="stat-card">
        <div class="stat-label"><span>Daily Task Meter</span></div>
        <div class="stat-value" id="dash-meter-pct">${dailyCompletionPct}%</div>
        <div class="progress-track"><div class="progress-fill" id="dash-meter-bar" style="width: ${dailyCompletionPct}%"></div></div>
      </div>
      <div class="stat-card"><div class="stat-value" id="dash-pending-val">${pendingTasks.length}</div></div>
      <div class="stat-card"><div class="stat-value" id="dash-completed-val">${completedTasks.length}</div></div>
    </div>

    <section class="card vyra-premium-card mb-4" id="dash-fixed-tasks-card" style="border-color: rgba(212, 168, 83, 0.35);">
      <div class="vyra-share-top-bar"></div>
      <div class="card-header" style="position: relative; z-index: 1; align-items: flex-start;">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="badge badge-gold mono" style="font-size: 10px; letter-spacing: 0.06em;">FIXED TASKS</span>
            <span class="badge badge-accent mono" style="font-size: 10px;">MAIN PRIORITY</span>
          </div>
          <h3 class="card-title" style="color: var(--gold-pale); font-size: var(--text-lg); margin-top: 6px;">${icon('repeat', 16)} Fixed Tasks</h3>
          <p class="text-muted" style="font-size: var(--text-xs); margin-top: 3px;">Recurring daily commitments · Resets automatically at 12:30 AM</p>
        </div>
        <div class="flex items-center gap-2">
          <span class="badge badge-accent mono" id="dash-fixed-frac">${fixedProgress.completedCount}/${fixedProgress.total} (${fixedProgress.pct}%)</span>
          <button type="button" class="btn btn-primary btn-sm" id="dash-add-fixed-btn">${icon('plus', 14)} Fixed Task</button>
        </div>
      </div>
      <div class="progress-track mb-3" style="height: 6px;">
        <div class="progress-fill" id="dash-fixed-bar" style="width: ${fixedProgress.pct}%"></div>
      </div>
      ${fixedTasks.length === 0
        ? renderEmptyState({
            iconName: 'repeat',
            title: 'No fixed tasks yet',
            description: 'Add recurring daily commitments that appear automatically every day and drive your streak.',
            actionId: 'empty-add-fixed',
            actionLabel: 'Add Fixed Task'
          })
        : `<div class="list-stack">
            ${fixedTasks.map((ft) => {
              const isEnabled = ft.enabled !== false;
              const isDone = isEnabled && fixedDoneSet.has(ft.id);
              return `
                <div class="list-row" style="${isEnabled ? '' : 'opacity: 0.58;'}">
                  <label class="list-row-main checkbox-row" style="align-items: center;">
                    <input type="checkbox" class="dash-fixed-toggle-cb" data-id="${escapeHtml(ft.id)}" ${isDone ? 'checked' : ''} ${isEnabled ? '' : 'disabled'} />
                    <div style="min-width: 0;">
                      <div class="list-row-title truncate ${isDone ? 'completed' : ''}">${escapeHtml(ft.title)}</div>
                      <div class="list-row-sub">
                        ${ft.category ? `<span class="badge">${escapeHtml(ft.category)}</span>` : ''}
                        ${ft.reminderTime ? `<span class="badge mono">${icon('clock', 11)} ${escapeHtml(ft.reminderTime)}</span>` : ''}
                        ${!isEnabled ? '<span class="badge">Paused</span>' : ''}
                        ${ft.description ? `<span class="text-muted truncate">${escapeHtml(ft.description)}</span>` : ''}
                      </div>
                    </div>
                  </label>
                  <div class="list-row-actions">
                    <button type="button" class="btn btn-ghost btn-sm dash-fixed-enable" data-id="${escapeHtml(ft.id)}" title="${isEnabled ? 'Pause fixed task' : 'Enable fixed task'}">${isEnabled ? 'Pause' : 'Enable'}</button>
                    <button type="button" class="icon-btn dash-fixed-edit" data-id="${escapeHtml(ft.id)}" title="Edit fixed task" aria-label="Edit fixed task">${icon('edit-2', 14)}</button>
                    <button type="button" class="icon-btn dash-fixed-delete" data-id="${escapeHtml(ft.id)}" title="Delete fixed task" aria-label="Delete fixed task">${icon('trash-2', 14)}</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>`
      }
    </section>

    <div class="dashboard-main-grid">
      <div class="flex-col gap-4">
        <section class="card" id="dash-sameday-card" style="border-color: rgba(165, 31, 53, 0.28);">
          <div class="card-header" style="align-items: flex-start;">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="badge badge-accent mono" style="font-size: 10px; letter-spacing: 0.06em;">SAME DAY TASK</span>
                <span class="badge mono" style="font-size: 10px;">ONE-TIME PLAN</span>
              </div>
              <h3 class="card-title" style="font-size: var(--text-lg); margin-top: 6px;">${icon('check-square', 16)} Same Day Plan</h3>
              <p class="text-muted" style="font-size: var(--text-xs); margin-top: 3px;">One-time tasks for today · Unfinished expire at 12:30 AM</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="badge badge-accent mono" id="dash-tasks-badge">${dailyTasksDone.length}/${dailyTasks.length} (${meters.sameDay.pct}%)</span>
              <a href="#/tasks" class="btn btn-ghost btn-sm">All tasks</a>
            </div>
          </div>
          <div class="progress-track mb-3" style="height: 5px;">
            <div class="progress-fill" id="dash-sameday-bar" style="width: ${meters.sameDay.pct}%"></div>
          </div>
          ${dailyTasks.length === 0
            ? renderEmptyState({
                iconName: 'check-square',
                title: 'No daily tasks yet',
                description: 'Add a task above to control and track your day.',
                actionId: 'empty-qa-task',
                actionLabel: 'Add Daily Task'
              })
            : `<div class="list-stack">
                ${dailyTasks.map((t) => {
                  const isDone = t.status === 'completed';
                  return `
                    <div class="list-row">
                      <label class="list-row-main checkbox-row" style="align-items: center;">
                        <input type="checkbox" class="dash-task-toggle" data-id="${escapeHtml(t.id)}" ${isDone ? 'checked' : ''} />
                        <div style="min-width: 0;">
                          <div class="list-row-title truncate ${isDone ? 'completed' : ''}">${escapeHtml(t.title)}</div>
                          <div class="list-row-sub">
                            <span class="badge badge-accent">${escapeHtml(t.priority || 'medium')}</span>
                            ${t.category ? `<span class="badge">${escapeHtml(t.category)}</span>` : ''}
                          </div>
                        </div>
                      </label>
                      <div class="list-row-actions">
                        <button type="button" class="icon-btn dash-task-make-fixed" data-id="${escapeHtml(t.id)}" title="Change to Daily Fixed Task" aria-label="Change to Daily Fixed Task">${icon('repeat', 14)}</button>
                        <button type="button" class="icon-btn dash-task-edit" data-id="${escapeHtml(t.id)}" title="Edit task" aria-label="Edit task">${icon('edit-2', 14)}</button>
                        <button type="button" class="icon-btn dash-task-delete" data-id="${escapeHtml(t.id)}" title="Delete task" aria-label="Delete task">${icon('trash-2', 14)}</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </section>

        <section class="card vyra-premium-card" id="dash-weekly-card">
          ${buildWeeklyProgressInnerHtml(tasks, fixedTaskLogs, todayKey, dateFmt)}
        </section>

        <section class="card vyra-premium-card" id="dash-streak-history-card">
          <div class="vyra-share-top-bar"></div>
          <div class="card-header" style="position: relative; z-index: 1;">
            <div>
              <h3 class="card-title">${icon('history', 15)} Daily Streak History</h3>
              <p class="text-muted" style="font-size: var(--text-xs); margin-top: 2px;">Recent active completion days</p>
            </div>
            <a href="#/records" class="btn btn-ghost btn-sm">All records</a>
          </div>
          ${recentActiveDays.length === 0
            ? `<p class="text-muted" style="font-size: var(--text-xs);">No active streak days yet. Complete a task today to start your streak.</p>`
            : `<div class="list-stack">
                ${recentActiveDays.map((r) => {
                  const dk = r.date || r.id;
                  return `
                    <div class="list-row">
                      <div class="list-row-main">
                        <span class="mono" style="font-size: var(--text-xs); font-weight: 600;">${escapeHtml(formatDisplayDate(dk, dateFmt))}</span>
                        <span class="text-muted" style="font-size: var(--text-xs);">${Number(r.completedTasksCount || 0)} tasks completed</span>
                      </div>
                      <span class="badge badge-gold mono">${icon('flame', 11)} Active</span>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </section>

        <section class="card" id="dash-achievements-card">
          <div class="card-header">
            <h3 class="card-title">${icon('award', 15)} Personal Achievements</h3>
            <span class="badge badge-accent mono">${unlockedCount}/${achievements.length} Unlocked</span>
          </div>
          <div class="achievement-grid">
            ${achievements.map((ach) => {
              const pct = Math.min(100, Math.round((ach.current / ach.target) * 100));
              return `
                <div class="achievement-card ${ach.unlocked ? 'unlocked' : ''}">
                  <div class="flex items-center gap-2">
                    <span class="achievement-badge-icon">${icon(ach.icon, 15)}</span>
                    <div style="min-width: 0;">
                      <div style="font-size: var(--text-xs); font-weight: 600; color: var(--text-primary);">${escapeHtml(ach.title)}</div>
                      <div class="text-muted" style="font-size: 11px;">${ach.unlocked ? 'Unlocked' : `${ach.current}/${ach.target}`}</div>
                    </div>
                  </div>
                  <div class="text-secondary" style="font-size: 11px; line-height: 1.4;">${escapeHtml(ach.description)}</div>
                  <div class="progress-track" style="height: 4px;">
                    <div class="progress-fill" style="width: ${pct}%;"></div>
                  </div>
                  ${ach.unlocked ? `
                    <div class="flex items-center justify-between gap-2 mt-1">
                      <span class="mono text-muted" style="font-size: 10px; letter-spacing: 0.04em;">VYRA TRACK</span>
                      <button type="button" class="btn btn-secondary btn-sm dash-share-ach" data-ach-id="${escapeHtml(ach.id)}" style="height: 26px; padding: 0 8px; font-size: 11px;">
                        ${icon('share-2', 12)} Share
                      </button>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>

      <div class="flex-col gap-4">
        ${missedOrOverdueTasks.length > 0 ? `
          <section class="card" style="border-color: var(--accent-primary); background: rgba(165, 31, 53, 0.08);">
            <div class="card-header">
              <h3 class="card-title text-danger">${icon('alert-triangle', 15)} TASK NOT COMPLETED (${missedOrOverdueTasks.length})</h3>
              <a href="#/tasks" class="btn btn-ghost btn-sm">View All</a>
            </div>
            <p class="text-secondary mb-2" style="font-size: var(--text-xs);">${escapeHtml(MISSED_WARNING_MESSAGES[0])}</p>
            <div class="list-stack">
              ${missedOrOverdueTasks.slice(0, 4).map((t) => {
                const acc = classifyTaskAccountability(t);
                return `
                  <div class="list-row">
                    <div class="list-row-main" style="flex-direction: column; gap: 2px;">
                      <div class="list-row-title">${escapeHtml(t.title)}</div>
                      <div class="list-row-sub">
                        <span class="badge badge-danger">${escapeHtml(formatOverdueDuration(acc.overdueMs))}</span>
                        <span class="mono">Deadline: ${escapeHtml(formatDisplayDate(t.originalDueDate || t.dueDate, dateFmt))}</span>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </section>
        ` : ''}

        <section class="card">
          <div class="card-header" style="padding-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.06);">
            <h3 class="card-title">${icon('bell', 15)} Upcoming Reminders</h3>
            <div class="flex items-center gap-2">
              <button type="button" class="btn btn-ghost btn-sm" id="dash-add-alarm-btn">${icon('plus', 13)} Reminder</button>
              <a href="#/calendar" class="btn btn-ghost btn-sm">Open</a>
            </div>
          </div>
          ${upcomingReminders.length === 0
            ? `<div class="flex items-center justify-between gap-3" style="padding: 10px 12px; border-radius: 10px; background: rgba(255,255,255,0.02); border: 1px dashed rgba(255,255,255,0.08);">
                <div class="flex items-center gap-2 text-muted" style="font-size: var(--text-xs);">
                  ${icon('bell', 14)}
                  <span>No active reminders scheduled.</span>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="dash-empty-rem-btn">${icon('plus', 12)} Add</button>
              </div>`
            : `<div class="list-stack">
                ${upcomingReminders.map((r) => `
                  <div class="list-row">
                    <div class="list-row-main" style="flex-direction: column; gap: 2px;">
                      <div class="list-row-title">${escapeHtml(r.title)}</div>
                      <div class="list-row-sub">
                        <span class="mono">${escapeHtml(formatDisplayDate(r.date, dateFmt))} ${escapeHtml(r.time || '')}</span>
                        <span class="badge badge-accent">${escapeHtml(r.priority || 'medium')}</span>
                      </div>
                    </div>
                    <div class="list-row-actions">
                      <button type="button" class="icon-btn dash-rem-done" data-id="${escapeHtml(r.id)}" title="Complete reminder">${icon('check', 14)}</button>
                      <button type="button" class="icon-btn dash-rem-snooze" data-id="${escapeHtml(r.id)}" title="Snooze 10m">${icon('clock', 14)}</button>
                      <button type="button" class="icon-btn dash-rem-delete" data-id="${escapeHtml(r.id)}" title="Delete reminder">${icon('trash-2', 14)}</button>
                    </div>
                  </div>
                `).join('')}
              </div>`
          }
        </section>

        <section class="card">
          <div class="card-header" style="padding-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.06);">
            <h3 class="card-title">${icon('calendar', 15)} Upcoming Events</h3>
            <div class="flex items-center gap-2">
              <button type="button" class="btn btn-ghost btn-sm" id="dash-add-event-btn">${icon('plus', 13)} Event</button>
              <a href="#/calendar" class="btn btn-ghost btn-sm">Calendar</a>
            </div>
          </div>
          ${upcomingEvents.length === 0
            ? `<div class="flex items-center justify-between gap-3" style="padding: 10px 12px; border-radius: 10px; background: rgba(255,255,255,0.02); border: 1px dashed rgba(255,255,255,0.08);">
                <div class="flex items-center gap-2 text-muted" style="font-size: var(--text-xs);">
                  ${icon('calendar', 14)}
                  <span>No upcoming calendar events.</span>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" id="dash-empty-ev-btn">${icon('plus', 12)} Add</button>
              </div>`
            : `<div class="list-stack">
                ${upcomingEvents.map((ev) => `
                  <div class="list-row">
                    <div class="list-row-main" style="flex-direction: column; gap: 2px;">
                      <div class="list-row-title">${escapeHtml(ev.title)}</div>
                      <div class="list-row-sub">
                        <span class="mono">${escapeHtml(formatDisplayDate(ev.date, dateFmt))}</span>
                        <span>${ev.allDay ? 'All day' : escapeHtml(`${ev.startTime || ''} – ${ev.endTime || ''}`)}</span>
                      </div>
                    </div>
                    <div class="list-row-actions">
                      <button type="button" class="icon-btn dash-ev-edit" data-id="${escapeHtml(ev.id)}" title="Edit event">${icon('edit-2', 14)}</button>
                      <button type="button" class="icon-btn dash-ev-delete" data-id="${escapeHtml(ev.id)}" title="Delete event">${icon('trash-2', 14)}</button>
                    </div>
                  </div>
                `).join('')}
              </div>`
          }
        </section>
      </div>
    </div>
    </div>
  `;

  // Rate-limited stat counters on initial/cooldown entrance
  if (shouldAnimateEntrance) {
    animateCounter(container.querySelector('#dash-ring-pct'), dailyCompletionPct, '%');
    animateCounter(container.querySelector('#dash-consistency-val'), streak.weeklyConsistency, '%');
  }

  const quoteEl = container.querySelector('#dash-motivation-text');
  const rotateMotivation = () => {
    if (!quoteEl || !document.body.contains(quoteEl)) return false;
    quoteEl.style.transition = 'opacity 180ms ease';
    quoteEl.style.opacity = '0';
    setTimeout(() => {
      if (!document.body.contains(quoteEl)) return;
      quoteEl.textContent = getMotivationalMessage({
        dailyTotal: dailyTasks.length,
        dailyDone: dailyTasksDone.length,
        overdueCount,
        rotate: true
      });
      quoteEl.style.opacity = '1';
    }, 180);
    return true;
  };

  const quoteTimerId = setInterval(() => {
    if (!rotateMotivation()) {
      clearInterval(quoteTimerId);
    }
  }, 10000);

  // Render Smart Task Recovery recommendations (if any)
  renderRecoveryPanel(container.querySelector('#dash-recovery-slot'), ctx, { compact: true });

  // Live Dashboard clock ticker (auto-cleans up on route change)
  const dashTimeEl = container.querySelector('#dash-live-time');
  if (dashTimeEl) {
    const tickId = setInterval(() => {
      if (!document.body.contains(dashTimeEl)) {
        clearInterval(tickId);
        return;
      }
      dashTimeEl.innerHTML = `${icon('clock', 12)} ${escapeHtml(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))}`;
    }, 1000);
  }

  // Inline 1-click Task creation (routed to Fixed Tasks or Same Day Plan)
  container.querySelector('#inline-daily-task-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = container.querySelector('#inline-daily-task-input');
    const section = container.querySelector('#inline-task-section')?.value || 'same_day';
    const title = sanitizeText(input.value, 240);
    if (!title) return;
    input.disabled = true;
    try {
      if (section === 'fixed') {
        await createItem(user.uid, 'fixedTasks', {
          title,
          description: '',
          category: 'Personal',
          reminderTime: '',
          enabled: true
        });
        showToast('Added to Fixed Tasks', 'success');
      } else {
        await createItem(user.uid, 'tasks', {
          title,
          description: '',
          dueDate: todayKey,
          priority: 'medium',
          category: 'Personal',
          status: 'not_started'
        });
        showToast('Added to Same Day Plan', 'success');
      }
      await refreshData();
    } finally {
      input.disabled = false;
    }
  });

  function syncDailyMetersInPlace() {
    const updatedDaily = tasks.filter((t) => t.dueDate === todayKey && t.status !== 'cancelled');
    const updatedDone = updatedDaily.filter((t) => t.status === 'completed');
    const enabledIds = new Set(fixedTasks.filter((ft) => ft.enabled !== false).map((ft) => ft.id));
    let fixedDoneCount = 0;
    fixedDoneSet.forEach((id) => { if (enabledIds.has(id)) fixedDoneCount += 1; });
    const fixedTotal = enabledIds.size;
    const fixedPct = fixedTotal > 0 ? Math.round((fixedDoneCount / fixedTotal) * 100) : 0;

    const combinedTotal = updatedDaily.length + fixedTotal;
    const combinedDone = updatedDone.length + fixedDoneCount;
    const pct = combinedTotal > 0 ? Math.round((combinedDone / combinedTotal) * 100) : 0;
    const pendingCnt = tasks.filter((t) => t.status === 'not_started' || t.status === 'in_progress').length;
    const completedCnt = tasks.filter((t) => t.status === 'completed').length;

    const ringEl = container.querySelector('#dash-ring-progress');
    const ringPctEl = container.querySelector('#dash-ring-pct');
    const heroSubEl = container.querySelector('#dash-hero-subtitle');
    const meterPctEl = container.querySelector('#dash-meter-pct');
    const meterBarEl = container.querySelector('#dash-meter-bar');
    const dailyFracEl = container.querySelector('#dash-daily-frac');
    const meterMetaEl = container.querySelector('#dash-meter-meta');
    const badgeEl = container.querySelector('#dash-tasks-badge');
    const pendingEl = container.querySelector('#dash-pending-val');
    const completedEl = container.querySelector('#dash-completed-val');
    const fixedFracEl = container.querySelector('#dash-fixed-frac');
    const fixedBarEl = container.querySelector('#dash-fixed-bar');
    const fixedSummaryEl = container.querySelector('#dash-fixed-summary');
    const sameDaySummaryEl = container.querySelector('#dash-sameday-summary');
    const sameDayBarEl = container.querySelector('#dash-sameday-bar');
    const sameDayPct = updatedDaily.length > 0 ? Math.round((updatedDone.length / updatedDaily.length) * 100) : 0;

    if (ringEl) ringEl.setAttribute('stroke-dashoffset', (ringCirc - (pct / 100) * ringCirc).toFixed(2));
    if (ringPctEl) ringPctEl.textContent = `${pct}%`;
    if (heroSubEl) {
      heroSubEl.textContent = combinedTotal > 0
        ? `${combinedDone} of ${combinedTotal} daily tasks completed.`
        : 'Add a daily task, start Focus Mode, or schedule an event below.';
    }
    if (meterPctEl) meterPctEl.textContent = `${pct}%`;
    if (meterBarEl) meterBarEl.style.width = `${pct}%`;
    if (dailyFracEl) dailyFracEl.textContent = `${combinedDone} / ${combinedTotal}`;
    if (meterMetaEl) {
      meterMetaEl.textContent = combinedTotal > 0
        ? `${combinedDone} of ${combinedTotal} done (${updatedDone.length}/${updatedDaily.length} plan · ${fixedDoneCount}/${fixedTotal} fixed)`
        : 'No tasks completed today';
    }
    if (badgeEl) badgeEl.textContent = `${updatedDone.length}/${updatedDaily.length} (${sameDayPct}%)`;
    if (pendingEl) pendingEl.textContent = String(pendingCnt);
    if (completedEl) completedEl.textContent = String(completedCnt);
    if (fixedFracEl) fixedFracEl.textContent = `${fixedDoneCount}/${fixedTotal} (${fixedPct}%)`;
    if (fixedBarEl) fixedBarEl.style.width = `${fixedPct}%`;
    if (fixedSummaryEl) fixedSummaryEl.textContent = `${fixedDoneCount} / ${fixedTotal} (${fixedPct}%)`;
    if (sameDaySummaryEl) sameDaySummaryEl.textContent = `${updatedDone.length} / ${updatedDaily.length} (${sameDayPct}%)`;
    if (sameDayBarEl) sameDayBarEl.style.width = `${sameDayPct}%`;

    return { updatedDaily, updatedDone, fixedTotal, fixedDoneCount, combinedTotal, combinedDone, ringEl };
  }

  async function syncStreakAndAchievementsInPlace() {
    // Keep local fixedTaskLogs in sync for today's cycle
    const enabledIds = new Set(fixedTasks.filter((ft) => ft.enabled !== false).map((ft) => ft.id));
    const doneIds = Array.from(fixedDoneSet).filter((id) => enabledIds.has(id));
    const logIdx = fixedTaskLogs.findIndex((l) => l.id === todayKey || l.date === todayKey);
    const updatedLog = {
      id: todayKey,
      date: todayKey,
      completedIds: doneIds,
      completedCount: doneIds.length,
      totalEnabled: enabledIds.size,
      success: enabledIds.size > 0 && doneIds.length >= enabledIds.size
    };
    if (logIdx >= 0) fixedTaskLogs[logIdx] = { ...fixedTaskLogs[logIdx], ...updatedLog };
    else fixedTaskLogs.unshift(updatedLog);

    const nextStreak = computeFixedTaskStreak({
      tasks,
      fixedTasks,
      fixedTaskLogs,
      cycleDateKey: todayKey,
      savedLongestStreak: profile?.longestStreak || 0
    });
    if (profile) {
      profile.currentStreak = nextStreak.currentStreak;
      profile.longestStreak = nextStreak.longestStreak;
    }

    const heroValEl = container.querySelector('#dash-streak-hero-val');
    const heroMetaEl = container.querySelector('#dash-streak-hero-meta');
    const bestBadgeEl = container.querySelector('#dash-best-streak-badge');
    const streakBarEl = container.querySelector('#dash-streak-bar');
    const streakBar2El = container.querySelector('#dash-streak-bar-2');
    const streakValEl = container.querySelector('#dash-streak-val');
    const streakMetaEl = container.querySelector('#dash-streak-meta');
    const consValEl = container.querySelector('#dash-consistency-val');
    const consSubEl = container.querySelector('#dash-consistency-sub');
    const monthlyEl = container.querySelector('#dash-monthly-summary');
    const curStreakEl = container.querySelector('#dash-cur-streak');
    const nextMilestoneEl = container.querySelector('#dash-next-milestone-label');

    if (heroValEl) heroValEl.innerHTML = `<span style="color: var(--red-light);">${nextStreak.currentStreak}</span> ${nextStreak.currentStreak === 1 ? 'Day' : 'Days'}`;
    if (heroMetaEl) heroMetaEl.textContent = `${nextStreak.currentStreak} / ${nextStreak.nextMilestone} days to ${nextStreak.nextMilestone}-Day Streak`;
    if (bestBadgeEl) bestBadgeEl.innerHTML = `${icon('crown', 13)} Best: ${nextStreak.longestStreak} Days`;
    if (streakBarEl) streakBarEl.style.width = `${nextStreak.milestonePct}%`;
    if (streakBar2El) streakBar2El.style.width = `${nextStreak.milestonePct}%`;
    if (streakValEl) streakValEl.textContent = `${nextStreak.totalActiveDays} Days`;
    if (streakMetaEl) streakMetaEl.textContent = `Best streak: ${nextStreak.longestStreak} days`;
    if (consValEl) consValEl.textContent = `${nextStreak.weeklyConsistency}%`;
    if (consSubEl) consSubEl.textContent = `${nextStreak.activeLast7} of 7 days active`;
    if (monthlyEl) monthlyEl.textContent = `${nextStreak.monthlyConsistency}% (${nextStreak.activeLast30}/30d)`;
    if (curStreakEl) curStreakEl.textContent = String(nextStreak.currentStreak);
    if (nextMilestoneEl) nextMilestoneEl.innerHTML = `${icon('crown', 14)} ${nextStreak.nextMilestone}-Day Streak`;

    const nextAch = computeAchievements({
      tasks,
      fixedTasks,
      fixedTaskLogs,
      savedAchievements,
      streak: nextStreak,
      todayKey
    });
    try {
      const newlyUnlocked = await syncUnlockedAchievements(user.uid, nextAch, savedAchievements);
      if (newlyUnlocked.length > 0) {
        newlyUnlocked.forEach((a) => {
          savedAchievements.unshift({ ...a, unlockedAt: new Date().toISOString() });
          showToast(`Achievement Unlocked: ${a.title}!`, 'success');
        });
      }
    } catch {
      // ignore offline achievement sync errors; will retry on next load
    }

    const weeklyCard = container.querySelector('#dash-weekly-card');
    if (weeklyCard) {
      weeklyCard.innerHTML = buildWeeklyProgressInnerHtml(tasks, fixedTaskLogs, todayKey, dateFmt);
    }

    const achCard = container.querySelector('#dash-achievements-card');
    if (achCard) {
      const unlocked = nextAch.filter((a) => a.unlocked).length;
      achCard.innerHTML = `
        <div class="card-header">
          <h3 class="card-title">${icon('award', 15)} Personal Achievements</h3>
          <span class="badge badge-accent mono">${unlocked}/${nextAch.length} Unlocked</span>
        </div>
        <div class="achievement-grid">
          ${nextAch.map((ach) => {
            const achPct = Math.min(100, Math.round((ach.current / ach.target) * 100));
            return `
              <div class="achievement-card ${ach.unlocked ? 'unlocked' : ''}">
                <div class="flex items-center gap-2">
                  <span class="achievement-badge-icon">${icon(ach.icon, 15)}</span>
                  <div style="min-width: 0;">
                    <div style="font-size: var(--text-xs); font-weight: 600; color: var(--text-primary);">${escapeHtml(ach.title)}</div>
                    <div class="text-muted" style="font-size: 11px;">${ach.unlocked ? 'Unlocked' : `${ach.current}/${ach.target}`}</div>
                  </div>
                </div>
                <div class="text-secondary" style="font-size: 11px; line-height: 1.4;">${escapeHtml(ach.description)}</div>
                <div class="progress-track" style="height: 4px;">
                  <div class="progress-fill" style="width: ${achPct}%;"></div>
                </div>
                ${ach.unlocked ? `
                  <div class="flex items-center justify-between gap-2 mt-1">
                    <span class="mono text-muted" style="font-size: 10px; letter-spacing: 0.04em;">VYRA TRACK</span>
                    <button type="button" class="btn btn-secondary btn-sm dash-share-ach" data-ach-id="${escapeHtml(ach.id)}" style="height: 26px; padding: 0 8px; font-size: 11px;">
                      ${icon('share-2', 12)} Share
                    </button>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }
  }

  // Daily Task controls — smooth in-place DOM update (zero page blink)
  container.querySelectorAll('.dash-task-toggle').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const taskId = cb.dataset.id;
      const isChecked = cb.checked;
      const titleEl = cb.closest('.list-row')?.querySelector('.list-row-title');
      if (titleEl) titleEl.classList.toggle('completed', isChecked);

      const taskObj = tasks.find((t) => t.id === taskId);
      if (taskObj) {
        taskObj.status = isChecked ? 'completed' : 'not_started';
        taskObj.completedDate = isChecked ? todayKey : '';
      }

      const { updatedDaily, updatedDone, ringEl } = syncDailyMetersInPlace();

      cb.disabled = true;
      try {
        const txRes = await completeTaskWithStreakTransaction(user.uid, taskId, isChecked, todayKey);
        if (taskObj) {
          taskObj.completedAtIso = isChecked ? (taskObj.completedAtIso || new Date().toISOString()) : '';
        }
        const drIdx = dailyRecords.findIndex((r) => r.id === todayKey || r.date === todayKey);
        if (drIdx >= 0) {
          dailyRecords[drIdx] = {
            ...dailyRecords[drIdx],
            date: todayKey,
            completedTasksCount: txRes.completedTasksCount
          };
        } else {
          dailyRecords.unshift({
            id: todayKey,
            date: todayKey,
            completedTasksCount: txRes.completedTasksCount
          });
        }

        const { combinedTotal, combinedDone } = syncDailyMetersInPlace();
        await syncStreakAndAchievementsInPlace();
        if (dailyFracEl) dailyFracEl.textContent = `${combinedDone} / ${combinedTotal}`;

        if (histCard) {
          const histRows = dailyRecords
            .filter((r) => (r.date || r.id) && Number(r.completedTasksCount) > 0)
            .sort((a, b) => String(b.date || b.id).localeCompare(String(a.date || a.id)))
            .slice(0, 7);
          histCard.innerHTML = `
            <div class="card-header">
              <h3 class="card-title">${icon('history', 15)} Daily Streak History</h3>
              <a href="#/records" class="btn btn-ghost btn-sm">All records</a>
            </div>
            ${histRows.length === 0
              ? `<p class="text-muted" style="font-size: var(--text-xs);">No active streak days yet. Complete a task today to start your streak.</p>`
              : `<div class="list-stack">
                  ${histRows.map((r) => {
                    const dk = r.date || r.id;
                    return `
                      <div class="list-row">
                        <div class="list-row-main">
                          <span class="mono" style="font-size: var(--text-xs); font-weight: 600;">${escapeHtml(formatDisplayDate(dk, dateFmt))}</span>
                          <span class="text-muted" style="font-size: var(--text-xs);">${Number(r.completedTasksCount || 0)} tasks completed</span>
                        </div>
                        <span class="badge badge-gold mono">${icon('flame', 11)} Active</span>
                      </div>
                    `;
                  }).join('')}
                </div>`
            }
          `;
        }

        if (isChecked) {
          const nowMs = Date.now();
          if (nowMs - lastToggleFeedbackAt >= TOGGLE_FEEDBACK_COOLDOWN_MS) {
            lastToggleFeedbackAt = nowMs;
            cb.classList.remove('just-toggled');
            void cb.offsetWidth;
            cb.classList.add('just-toggled');
            if (navigator.vibrate) navigator.vibrate(18);
          }
          const allDailyDone = updatedDaily.length > 0 && updatedDone.length === updatedDaily.length;
          if (allDailyDone) {
            triggerCompletionCelebration(ringEl || cb);
          }
          const msg = getTaskCompletionEncouragement(taskObj, allDailyDone);
          if (msg) showToast(msg, 'success');
        }
      } catch (err) {
        showToast(err.message || 'Failed to save task state', 'danger');
        await refreshData();
      } finally {
        cb.disabled = false;
      }
    });
  });

  container.querySelectorAll('.dash-task-make-fixed').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = tasks.find((t) => t.id === btn.dataset.id);
      if (!task) return;
      confirmDialog({
        title: 'Change to Daily Fixed Task',
        message: `Move "${task.title}" to Daily Fixed Tasks? It will repeat every day and reset automatically at 12:30 AM.`,
        confirmLabel: 'Move to Fixed',
        onConfirm: async () => {
          await convertTaskToFixedTask(user.uid, task, fixedProgress.cycleDateKey, fixedProgress.total);
          showToast('Moved to Daily Fixed Tasks', 'success');
          await refreshData();
        }
      });
    });
  });

  container.querySelectorAll('.dash-task-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = tasks.find((t) => t.id === btn.dataset.id);
      if (task) openQuickTaskModal(user.uid, todayKey, refreshData, task);
    });
  });

  container.querySelectorAll('.dash-task-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Task',
        message: 'Permanently delete this daily task?',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'tasks', btn.dataset.id);
          showToast('Task deleted', 'info');
          await refreshData();
        }
      });
    });
  });

  // Daily Fixed Tasks controls
  const addFixedBtn = container.querySelector('#dash-add-fixed-btn');
  if (addFixedBtn) {
    addFixedBtn.addEventListener('click', () => openFixedTaskModal(user.uid, refreshData));
  }
  const emptyAddFixedBtn = container.querySelector('#empty-add-fixed');
  if (emptyAddFixedBtn) {
    emptyAddFixedBtn.addEventListener('click', () => openFixedTaskModal(user.uid, refreshData));
  }

  container.querySelectorAll('.dash-fixed-toggle-cb').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const ftId = cb.dataset.id;
      const isCompleting = cb.checked;
      const row = cb.closest('.list-row');
      const titleEl = row?.querySelector('.list-row-title');
      if (titleEl) titleEl.classList.toggle('completed', isCompleting);
      if (isCompleting) fixedDoneSet.add(ftId);
      else fixedDoneSet.delete(ftId);

      const { fixedTotal, combinedTotal, combinedDone, ringEl } = syncDailyMetersInPlace();

      try {
        await toggleFixedTaskCompletion(user.uid, fixedProgress.cycleDateKey, ftId, isCompleting, fixedTotal);
        await syncStreakAndAchievementsInPlace();
        if (isCompleting) {
          if (combinedTotal > 0 && combinedDone === combinedTotal) {
            triggerCompletionCelebration(ringEl || cb);
          }
          showToast('Fixed task completed', 'success');
        }
      } catch (err) {
        cb.checked = !isCompleting;
        if (isCompleting) fixedDoneSet.delete(ftId);
        else fixedDoneSet.add(ftId);
        if (titleEl) titleEl.classList.toggle('completed', !isCompleting);
        syncDailyMetersInPlace();
        showToast(err.message || 'Failed to update fixed task', 'error');
      }
    });
  });

  container.querySelectorAll('.dash-fixed-enable').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ft = fixedTasks.find((x) => x.id === btn.dataset.id);
      if (!ft) return;
      const nextEnabled = ft.enabled === false;
      await updateItem(user.uid, 'fixedTasks', ft.id, { enabled: nextEnabled });
      showToast(nextEnabled ? 'Fixed task enabled' : 'Fixed task paused', 'info');
      await refreshData();
    });
  });

  container.querySelectorAll('.dash-fixed-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ft = fixedTasks.find((x) => x.id === btn.dataset.id);
      if (ft) openFixedTaskModal(user.uid, refreshData, ft);
    });
  });

  container.querySelectorAll('.dash-fixed-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Fixed Task',
        message: 'Permanently delete this daily fixed task? Historical completion logs will be preserved.',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'fixedTasks', btn.dataset.id);
          showToast('Fixed task deleted', 'info');
          await refreshData();
        }
      });
    });
  });

  // Alarm controls right from Dashboard
  container.querySelectorAll('.dash-rem-done').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const r = reminders.find((x) => x.id === btn.dataset.id);
      if (!r) return;
      const nextDate = getNextRecurrenceDate(r.date, r.recurrence, r.customIntervalDays, r.recurrenceEndDate);
      if (nextDate) {
        await updateItem(user.uid, 'reminders', r.id, {
          date: nextDate,
          scheduledAt: `${nextDate}T${r.time || '09:00'}`,
          snoozedUntil: ''
        });
        showToast(`Alarm advanced to ${nextDate}`, 'success');
      } else {
        await updateItem(user.uid, 'reminders', r.id, {
          status: 'completed',
          snoozedUntil: '',
          completedAt: new Date().toISOString()
        });
        showToast('Alarm completed', 'success');
      }
      await refreshData();
    });
  });

  container.querySelectorAll('.dash-rem-snooze').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = new Date(Date.now() + 10 * 60000);
      await updateItem(user.uid, 'reminders', btn.dataset.id, {
        date: toLocalDateKey(target),
        time: toLocalTimeKey(target),
        scheduledAt: `${toLocalDateKey(target)}T${toLocalTimeKey(target)}`,
        snoozedUntil: target.toISOString(),
        lastNotifiedOccurrence: ''
      });
      showToast('Alarm snoozed for 10 minutes', 'info');
      await refreshData();
    });
  });

  container.querySelectorAll('.dash-rem-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Alarm',
        message: 'Permanently delete this alarm?',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'reminders', btn.dataset.id);
          showToast('Alarm deleted', 'info');
          await refreshData();
        }
      });
    });
  });

  // Achievement share button (delegated so in-place checkbox updates work immediately)
  container.querySelector('#dash-achievements-card')?.addEventListener('click', (e) => {
    const shareBtn = e.target.closest('.dash-share-ach');
    if (!shareBtn) return;
    const latestAchs = computeAchievements({
      tasks,
      fixedTasks,
      fixedTaskLogs,
      savedAchievements,
      todayKey
    });
    const ach = latestAchs.find((a) => a.id === shareBtn.dataset.achId && a.unlocked);
    if (ach) shareAchievementCard(ach, displayName);
  });

  // Event controls right from Dashboard
  container.querySelectorAll('.dash-ev-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ev = events.find((x) => x.id === btn.dataset.id);
      if (ev) openQuickEventModal(user.uid, todayKey, refreshData, ev);
    });
  });

  container.querySelectorAll('.dash-ev-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Event',
        message: 'Permanently delete this calendar event?',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'events', btn.dataset.id);
          showToast('Event deleted', 'info');
          await refreshData();
        }
      });
    });
  });

  const openQuickTask = () => openQuickTaskModal(user.uid, todayKey, refreshData);
  const openQuickReminder = () => openQuickReminderModal(user.uid, todayKey, refreshData);
  const openQuickEvent = () => openQuickEventModal(user.uid, todayKey, refreshData);

  container.querySelector('#qa-task')?.addEventListener('click', openQuickTask);
  container.querySelector('#empty-qa-task')?.addEventListener('click', openQuickTask);
  container.querySelector('#qa-reminder')?.addEventListener('click', openQuickReminder);
  container.querySelector('#dash-add-alarm-btn')?.addEventListener('click', openQuickReminder);
  container.querySelector('#dash-empty-rem-btn')?.addEventListener('click', openQuickReminder);
  container.querySelector('#qa-event')?.addEventListener('click', openQuickEvent);
  container.querySelector('#dash-add-event-btn')?.addEventListener('click', openQuickEvent);
  container.querySelector('#dash-empty-ev-btn')?.addEventListener('click', openQuickEvent);
}

function openQuickTaskModal(uid, todayKey, refreshData, existing = null) {
  openModal({
    title: existing ? 'Edit Same Day Task' : 'New Task',
    bodyHtml: `
      <form id="qa-task-form">
        ${!existing ? `
          <div class="form-group">
            <label class="form-label">Task Section</label>
            <select class="select" name="taskSection">
              <option value="fixed">Fixed Task (Recurring Daily · Main Priority)</option>
              <option value="same_day" selected>Same Day Plan (One-Time for Today)</option>
            </select>
          </div>
        ` : ''}
        <div class="form-group">
          <label class="form-label">Title</label>
          <input class="input" name="title" required maxlength="240" value="${escapeHtml(existing?.title || '')}" placeholder="What needs to be done?" autofocus />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Due Date</label>
            <input class="input" type="date" name="dueDate" value="${existing?.dueDate || todayKey}" />
          </div>
          <div class="form-group">
            <label class="form-label">Priority</label>
            <select class="select" name="priority">
              ${['low', 'medium', 'high', 'urgent'].map((p) => `
                <option value="${p}" ${(existing?.priority || 'medium') === p ? 'selected' : ''}>${p.charAt(0).toUpperCase() + p.slice(1)}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Category</label>
          <input class="input" name="category" maxlength="40" value="${escapeHtml(existing?.category || 'Personal')}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qa-cancel">Cancel</button>
      <button type="submit" form="qa-task-form" class="btn btn-primary">${existing ? 'Update Task' : 'Save Task'}</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#qa-cancel').addEventListener('click', close);
      el.querySelector('#qa-task-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = sanitizeText(fd.get('title'), 240);
        if (!title) return;
        const category = sanitizeText(fd.get('category'), 40) || 'Personal';
        const section = fd.get('taskSection') || 'same_day';
        if (existing) {
          await updateItem(uid, 'tasks', existing.id, {
            title,
            dueDate: fd.get('dueDate') || todayKey,
            priority: fd.get('priority') || 'medium',
            category
          });
          showToast('Task updated', 'success');
        } else if (section === 'fixed') {
          await createItem(uid, 'fixedTasks', {
            title: title.slice(0, 200),
            description: '',
            category,
            reminderTime: '',
            enabled: true
          });
          showToast('Added to Fixed Tasks', 'success');
        } else {
          await createItem(uid, 'tasks', {
            title,
            dueDate: fd.get('dueDate') || todayKey,
            priority: fd.get('priority') || 'medium',
            category,
            description: '',
            status: 'not_started'
          });
          showToast('Added to Same Day Plan', 'success');
        }
        close();
        await refreshData();
      });
    }
  });
}

function openQuickReminderModal(uid, todayKey, refreshData) {
  openModal({
    title: 'Quick Add Clock Alarm',
    bodyHtml: `
      <form id="qa-rem-form">
        <div class="form-group">
          <label class="form-label">Alarm Title</label>
          <input class="input" name="title" required maxlength="200" placeholder="Remind me to..." autofocus />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Date</label>
            <input class="input" type="date" name="date" value="${todayKey}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Time</label>
            <input class="input" type="time" name="time" value="09:00" required />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Priority</label>
          <select class="select" name="priority">
            <option value="low">Low</option>
            <option value="medium" selected>Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qa-cancel">Cancel</button>
      <button type="submit" form="qa-rem-form" class="btn btn-primary">Save Alarm</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#qa-cancel').addEventListener('click', close);
      el.querySelector('#qa-rem-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = sanitizeText(fd.get('title'), 200);
        if (!title) return;
        const date = fd.get('date');
        const time = fd.get('time');
        await createItem(uid, 'reminders', {
          title,
          description: '',
          date,
          time,
          scheduledAt: `${date}T${time}`,
          priority: fd.get('priority') || 'medium',
          category: 'Personal',
          recurrence: 'none',
          alarmTone: 'chime',
          alarmEnabled: true,
          status: 'active',
          notifyBrowser: true
        });
        close();
        showToast('Alarm scheduled', 'success');
        await refreshData();
      });
    }
  });
}

function openQuickEventModal(uid, todayKey, refreshData, existing = null) {
  openModal({
    title: existing ? 'Edit Calendar Event' : 'Quick Add Calendar Event',
    bodyHtml: `
      <form id="qa-ev-form">
        <div class="form-group">
          <label class="form-label">Event Title</label>
          <input class="input" name="title" required maxlength="200" value="${escapeHtml(existing?.title || '')}" placeholder="Meeting, study block, workout..." autofocus />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Date</label>
            <input class="input" type="date" name="date" value="${existing?.date || todayKey}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Category</label>
            <select class="select" name="category">
              ${['Personal', 'Work', 'Study', 'Fitness'].map((c) => `
                <option value="${c}" ${(existing?.category || 'Personal') === c ? 'selected' : ''}>${c}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Start Time</label>
            <input class="input" type="time" name="startTime" value="${existing?.startTime || '10:00'}" />
          </div>
          <div class="form-group">
            <label class="form-label">End Time</label>
            <input class="input" type="time" name="endTime" value="${existing?.endTime || '11:00'}" />
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qa-cancel">Cancel</button>
      <button type="submit" form="qa-ev-form" class="btn btn-primary">${existing ? 'Update Event' : 'Save Event'}</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#qa-cancel').addEventListener('click', close);
      el.querySelector('#qa-ev-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = sanitizeText(fd.get('title'), 200);
        if (!title) return;
        const payload = {
          title,
          description: existing?.description || '',
          date: fd.get('date') || todayKey,
          startTime: fd.get('startTime') || '10:00',
          endTime: fd.get('endTime') || '11:00',
          allDay: existing?.allDay || false,
          category: fd.get('category') || 'Personal',
          color: existing?.color || '#A51F35',
          recurrence: existing?.recurrence || 'none'
        };
        if (existing) {
          await updateItem(uid, 'events', existing.id, payload);
          showToast('Event updated', 'success');
        } else {
          await createItem(uid, 'events', payload);
          showToast('Event added to calendar', 'success');
        }
        close();
        await refreshData();
      });
    }
  });
}

export function openFixedTaskModal(uid, refreshData, existing = null) {
  openModal({
    title: existing ? 'Edit Fixed Task' : 'New Fixed Task',
    bodyHtml: `
      <form id="qa-fixed-form">
        <div class="form-group">
          <label class="form-label">Task Title</label>
          <input class="input" name="title" required maxlength="200" value="${escapeHtml(existing?.title || '')}" placeholder="e.g., Morning workout, Read 20 pages..." autofocus />
        </div>
        <div class="form-group">
          <label class="form-label">Description (optional)</label>
          <input class="input" name="description" maxlength="300" value="${escapeHtml(existing?.description || '')}" placeholder="Short note or target..." />
        </div>
        <div class="form-group">
          <label class="form-label">Category</label>
          <select class="select" name="category">
            ${['Personal', 'Work', 'Study', 'Fitness', 'Health', 'Other'].map((c) => `
              <option value="${c}" ${(existing?.category || 'Personal') === c ? 'selected' : ''}>${c}</option>
            `).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="checkbox-row" style="opacity: 0.9;">
            <input type="checkbox" name="enabled" checked disabled />
            <span>Enabled (mandatory — appears every day &amp; counts toward streak)</span>
          </label>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qa-fixed-cancel">Cancel</button>
      <button type="submit" form="qa-fixed-form" class="btn btn-primary">${existing ? 'Update Fixed Task' : 'Save Fixed Task'}</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#qa-fixed-cancel').addEventListener('click', close);
      el.querySelector('#qa-fixed-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = sanitizeText(fd.get('title'), 200);
        if (!title) return;
        const payload = {
          title,
          description: sanitizeText(fd.get('description') || '', 300),
          category: fd.get('category') || 'Personal',
          reminderTime: '',
          enabled: true
        };
        if (existing) {
          await updateItem(uid, 'fixedTasks', existing.id, payload);
          showToast('Fixed task updated', 'success');
        } else {
          await createItem(uid, 'fixedTasks', payload);
          showToast('Daily fixed task added', 'success');
        }
        close();
        await refreshData();
      });
    }
  });
}
