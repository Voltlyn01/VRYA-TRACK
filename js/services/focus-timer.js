// Focus Mode Timer Service — Timestamp-Based, Tab/Refresh/Close Resilient
import {
  nativeStartTimer,
  nativePauseTimer,
  nativeResumeTimer,
  nativeResetTimer
} from './native-bridge.js';

export const FOCUS_PRESETS_MIN = [15, 25, 30, 45, 60, 90];
export const BREAK_DURATIONS_MIN = {
  short_break: 5,
  long_break: 15
};

const STORAGE_KEY = 'vyra_focus_timer_v1';

let state = {
  sessionId: '',
  mode: 'focus', // 'focus' | 'short_break' | 'long_break'
  status: 'idle', // 'idle' | 'running' | 'paused'
  taskId: '',
  taskTitle: 'General Focus',
  plannedDurationSec: 25 * 60,
  remainingSec: 25 * 60,
  accumulatedFocusSec: 0,
  segmentStartedAtMs: 0,
  segmentEndAtMs: 0,
  sessionStartIso: ''
};

let tickId = null;
const listeners = new Set();
let onSessionFinalize = null;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function playFocusChime() {
  try {
    if (typeof window === 'undefined') return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const note = (freq, offset, dur) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.03);
    };
    note(523.25, 0, 0.25);
    note(659.25, 0.16, 0.28);
    note(783.99, 0.34, 0.45);
  } catch {
    // Ignore audio errors
  }
}

function computeLiveSnapshot(nowMs = Date.now()) {
  if (state.status !== 'running' || !state.segmentEndAtMs) {
    return {
      ...state,
      elapsedFocusSec: Math.min(state.plannedDurationSec, Math.max(0, Math.round(state.accumulatedFocusSec)))
    };
  }
  const remSec = Math.max(0, Math.ceil((state.segmentEndAtMs - nowMs) / 1000));
  const segElapsedSec = state.mode === 'focus'
    ? Math.max(0, (Math.min(nowMs, state.segmentEndAtMs) - state.segmentStartedAtMs) / 1000)
    : 0;
  const totalFocusSec = Math.min(
    state.plannedDurationSec,
    Math.round(state.accumulatedFocusSec + segElapsedSec)
  );
  return {
    ...state,
    remainingSec: remSec,
    elapsedFocusSec: state.mode === 'focus' ? totalFocusSec : 0
  };
}

function notify() {
  const snap = computeLiveSnapshot();
  listeners.forEach((fn) => fn(snap));
}

function stopTicker() {
  if (tickId) {
    clearInterval(tickId);
    tickId = null;
  }
}

function finalizeCompletedSession(nowMs = Date.now()) {
  stopTicker();
  const wasFocus = state.mode === 'focus';
  const completedRecord = wasFocus ? {
    sessionId: state.sessionId || `fs_${nowMs}`,
    startTime: state.sessionStartIso || new Date(nowMs - state.plannedDurationSec * 1000).toISOString(),
    endTime: new Date(Math.min(nowMs, state.segmentEndAtMs || nowMs)).toISOString(),
    plannedDurationSec: state.plannedDurationSec,
    actualFocusedSec: state.plannedDurationSec,
    taskId: state.taskId || '',
    taskTitle: state.taskTitle || 'General Focus',
    status: 'completed'
  } : null;

  const finishedMode = state.mode;
  state = {
    ...state,
    sessionId: '',
    status: 'idle',
    remainingSec: state.plannedDurationSec,
    accumulatedFocusSec: 0,
    segmentStartedAtMs: 0,
    segmentEndAtMs: 0,
    sessionStartIso: ''
  };
  persist();
  playFocusChime();
  notify();
  if (onSessionFinalize) {
    onSessionFinalize({ mode: finishedMode, record: completedRecord });
  }
}

function startTicker() {
  stopTicker();
  tickId = setInterval(() => {
    if (state.status !== 'running') {
      stopTicker();
      return;
    }
    const now = Date.now();
    if (now >= state.segmentEndAtMs) {
      finalizeCompletedSession(now);
    } else {
      notify();
    }
  }, 500);
}

export function initFocusTimer(onComplete) {
  onSessionFinalize = onComplete;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        state = { ...state, ...saved };
      }
    }
  } catch {
    // Ignore parse errors
  }

  if (state.status === 'running' && state.segmentEndAtMs) {
    const now = Date.now();
    if (now >= state.segmentEndAtMs) {
      finalizeCompletedSession(now);
    } else {
      startTicker();
      notify();
    }
  } else {
    notify();
  }
}

export function getFocusTimerState() {
  return computeLiveSnapshot();
}

export function subscribeFocusTimer(fn) {
  listeners.add(fn);
  fn(computeLiveSnapshot());
  return () => listeners.delete(fn);
}

export function setFocusConfig({ minutes, mode, taskId, taskTitle } = {}) {
  if (state.status !== 'idle') return;
  const nextMode = mode || state.mode;
  const nextMin = minutes !== undefined
    ? Math.max(1, Math.min(240, Number(minutes) || 25))
    : nextMode === 'short_break'
      ? BREAK_DURATIONS_MIN.short_break
      : nextMode === 'long_break'
        ? BREAK_DURATIONS_MIN.long_break
        : Math.round(state.plannedDurationSec / 60);
  const nextSec = nextMin * 60;
  state = {
    ...state,
    mode: nextMode,
    taskId: taskId !== undefined ? taskId : state.taskId,
    taskTitle: taskTitle !== undefined ? taskTitle : state.taskTitle,
    plannedDurationSec: nextSec,
    remainingSec: nextSec,
    accumulatedFocusSec: 0
  };
  persist();
  notify();
}

export function startFocusSession({ minutes, mode, taskId, taskTitle } = {}) {
  const now = Date.now();
  const nextMode = mode || state.mode || 'focus';
  const durationMin = minutes !== undefined
    ? Math.max(1, Math.min(240, Number(minutes) || 25))
    : Math.max(1, Math.round(state.plannedDurationSec / 60));
  const totalSec = durationMin * 60;

  state = {
    ...state,
    sessionId: `fs_${now}_${Math.random().toString(36).slice(2, 7)}`,
    mode: nextMode,
    status: 'running',
    taskId: taskId !== undefined ? taskId : state.taskId,
    taskTitle: taskTitle !== undefined ? taskTitle : (state.taskTitle || 'General Focus'),
    plannedDurationSec: totalSec,
    remainingSec: totalSec,
    accumulatedFocusSec: 0,
    segmentStartedAtMs: now,
    segmentEndAtMs: now + totalSec * 1000,
    sessionStartIso: new Date(now).toISOString()
  };
  persist();
  startTicker();
  nativeStartTimer({
    totalMs: totalSec * 1000,
    label: nextMode === 'focus' ? `Focus: ${state.taskTitle}` : nextMode === 'short_break' ? 'Short Break' : 'Long Break',
    tone: 'chime'
  });
  notify();
}

export function pauseFocusSession() {
  if (state.status !== 'running') return;
  const now = Date.now();
  const remSec = Math.max(0, Math.ceil((state.segmentEndAtMs - now) / 1000));
  const segElapsed = state.mode === 'focus'
    ? Math.max(0, (Math.min(now, state.segmentEndAtMs) - state.segmentStartedAtMs) / 1000)
    : 0;
  state = {
    ...state,
    status: 'paused',
    remainingSec: remSec,
    accumulatedFocusSec: Math.min(state.plannedDurationSec, state.accumulatedFocusSec + segElapsed),
    segmentStartedAtMs: 0,
    segmentEndAtMs: 0
  };
  stopTicker();
  persist();
  nativePauseTimer();
  notify();
}

export function resumeFocusSession() {
  if (state.status !== 'paused' || state.remainingSec <= 0) return;
  const now = Date.now();
  state = {
    ...state,
    status: 'running',
    segmentStartedAtMs: now,
    segmentEndAtMs: now + state.remainingSec * 1000
  };
  persist();
  startTicker();
  nativeResumeTimer();
  notify();
}

export function stopFocusSession(statusOverride = 'interrupted') {
  if (state.status === 'idle') return null;
  const snap = computeLiveSnapshot();
  const now = Date.now();
  const record = state.mode === 'focus' && snap.elapsedFocusSec >= 5 ? {
    sessionId: state.sessionId || `fs_${now}`,
    startTime: state.sessionStartIso || new Date(now).toISOString(),
    endTime: new Date(now).toISOString(),
    plannedDurationSec: state.plannedDurationSec,
    actualFocusedSec: snap.elapsedFocusSec,
    taskId: state.taskId || '',
    taskTitle: state.taskTitle || 'General Focus',
    status: statusOverride // 'interrupted' | 'cancelled'
  } : null;

  stopTicker();
  state = {
    ...state,
    sessionId: '',
    status: 'idle',
    remainingSec: state.plannedDurationSec,
    accumulatedFocusSec: 0,
    segmentStartedAtMs: 0,
    segmentEndAtMs: 0,
    sessionStartIso: ''
  };
  persist();
  nativeResetTimer();
  notify();
  return record;
}

export function resetFocusSession() {
  stopTicker();
  state = {
    ...state,
    sessionId: '',
    status: 'idle',
    remainingSec: state.plannedDurationSec,
    accumulatedFocusSec: 0,
    segmentStartedAtMs: 0,
    segmentEndAtMs: 0,
    sessionStartIso: ''
  };
  persist();
  nativeResetTimer();
  notify();
}

export function formatFocusSec(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

export function formatFocusDurationLabel(totalSec) {
  const s = Math.max(0, Math.round(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}
