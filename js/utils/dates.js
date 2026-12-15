// Date, Timezone & Recurrence Utilities

export function toLocalDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toLocalTimeKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '09:00';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function parseLocalDate(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return null;
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function combineDateAndTime(dateKey, timeStr = '09:00') {
  const base = parseLocalDate(dateKey);
  if (!base) return null;
  const [hh, mm] = (timeStr || '09:00').split(':').map(Number);
  base.setHours(Number.isNaN(hh) ? 9 : hh, Number.isNaN(mm) ? 0 : mm, 0, 0);
  return base;
}

export function addDays(dateKey, days) {
  const d = parseLocalDate(dateKey);
  if (!d) return '';
  d.setDate(d.getDate() + days);
  return toLocalDateKey(d);
}

export function formatDisplayDate(dateKey, formatPref = 'DD/MM/YYYY') {
  const d = typeof dateKey === 'string' && dateKey.length === 10
    ? parseLocalDate(dateKey)
    : new Date(dateKey);
  if (!d || Number.isNaN(d.getTime())) return '—';

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  if (formatPref === 'YYYY-MM-DD') return `${year}-${month}-${day}`;
  if (formatPref === 'DD/MM/YYYY') return `${day}/${month}/${year}`;
  if (formatPref === 'MM/DD/YYYY') return `${month}/${day}/${year}`;

  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

export function formatDateTime(ts) {
  if (!ts) return '—';
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function getGreeting(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getMonthKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getWeekDates(referenceDateKey = toLocalDateKey(), weekStartsOn = 1) {
  const d = parseLocalDate(referenceDateKey) || new Date();
  const day = d.getDay();
  const diff = (day - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(d);
    cur.setDate(d.getDate() + i);
    days.push(toLocalDateKey(cur));
  }
  return days;
}

export function getMonthGridDates(year, monthIndex, weekStartsOn = 1) {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = (firstDay.getDay() - weekStartsOn + 7) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startOffset);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    cells.push({
      dateKey: toLocalDateKey(d),
      dayNumber: d.getDate(),
      isCurrentMonth: d.getMonth() === monthIndex
    });
  }
  return cells;
}

export function getNextRecurrenceDate(dateKey, recurrence, customIntervalDays = 1, endDate = '') {
  if (!recurrence || recurrence === 'none') return null;
  const d = parseLocalDate(dateKey);
  if (!d) return null;

  switch (recurrence) {
    case 'daily':
      d.setDate(d.getDate() + 1);
      break;
    case 'weekdays': {
      do {
        d.setDate(d.getDate() + 1);
      } while (d.getDay() === 0 || d.getDay() === 6);
      break;
    }
    case 'weekly':
      d.setDate(d.getDate() + 7);
      break;
    case 'monthly':
      d.setMonth(d.getMonth() + 1);
      break;
    case 'yearly':
      d.setFullYear(d.getFullYear() + 1);
      break;
    case 'custom': {
      const interval = Math.max(1, Number(customIntervalDays) || 1);
      d.setDate(d.getDate() + interval);
      break;
    }
    default:
      return null;
  }

  const nextKey = toLocalDateKey(d);
  if (endDate && nextKey > endDate) return null;
  return nextKey;
}

export function getLocalTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const IST_TIMEZONE = 'Asia/Kolkata';

export const DAILY_IST_SCHEDULE = [
  {
    id: 'ist_0700',
    hour: 7,
    minute: 0,
    title: 'START YOUR DAY',
    body: 'Start your day! Set your tasks and plan what you want to accomplish today.'
  },
  {
    id: 'ist_1100',
    hour: 11,
    minute: 0,
    title: 'KEEP GOING',
    body: 'Keep completing your tasks! Stay focused and maintain your momentum.'
  },
  {
    id: 'ist_1600',
    hour: 16,
    minute: 0,
    title: 'PROGRESS CHECK',
    body: "Hope you're completing your tasks on time! Check your pending tasks and keep going."
  },
  {
    id: 'ist_2200',
    hour: 22,
    minute: 0,
    title: 'FINISH STRONG',
    body: "Good work! Complete anything that's still left. Finish strong and prepare for tomorrow."
  }
];

/**
 * Computes date & time in IANA Asia/Kolkata (IST, UTC+05:30),
 * independent of the device's local timezone.
 */
export function getIstDateTimeParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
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
    hour,
    minute,
    totalMinutes: hour * 60 + minute
  };
}
