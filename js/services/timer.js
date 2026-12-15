// Global Countdown Timer Service (persists across route navigation + native Android ForegroundService)
import {
  nativeStartTimer,
  nativePauseTimer,
  nativeResumeTimer,
  nativeResetTimer,
  nativeGetTimerState
} from './native-bridge.js';

let timerState = {
  running: false,
  paused: false,
  totalMs: 15 * 60 * 1000,
  remainingMs: 15 * 60 * 1000,
  endAt: 0,
  label: 'Timer',
  tone: 'chime'
};

let tickId = null;
const listeners = new Set();
let completeHandler = null;

function notify() {
  const snapshot = getTimerState();
  listeners.forEach((fn) => fn(snapshot));
}

function stopTicker() {
  if (tickId) {
    clearInterval(tickId);
    tickId = null;
  }
}

function startTicker() {
  stopTicker();
  tickId = setInterval(() => {
    if (!timerState.running) {
      stopTicker();
      return;
    }
    const left = Math.max(0, timerState.endAt - Date.now());
    timerState.remainingMs = left;
    notify();

    if (left <= 0) {
      stopTicker();
      timerState.running = false;
      timerState.paused = false;
      const finished = getTimerState();
      notify();
      if (completeHandler) completeHandler(finished);
    }
  }, 250);
}

export function getTimerState() {
  const native = nativeGetTimerState();
  if (native && (native.running || native.paused)) {
    return {
      running: Boolean(native.running),
      paused: Boolean(native.paused),
      totalMs: Number(native.totalMs) || timerState.totalMs,
      remainingMs: Math.max(0, Number(native.remainingMs) || 0),
      endAt: Number(native.endAt) || 0,
      label: native.label || timerState.label,
      tone: native.tone || timerState.tone
    };
  }
  const remainingMs = timerState.running
    ? Math.max(0, timerState.endAt - Date.now())
    : timerState.remainingMs;
  return { ...timerState, remainingMs };
}

export function subscribeTimer(fn) {
  listeners.add(fn);
  fn(getTimerState());
  return () => listeners.delete(fn);
}

export function onTimerComplete(fn) {
  completeHandler = fn;
}

export function startTimer({ minutes = 15, seconds = 0, label = 'Timer', tone = 'chime' } = {}) {
  const totalMs = Math.max(1000, (Number(minutes) * 60 + Number(seconds)) * 1000);
  timerState = {
    running: true,
    paused: false,
    totalMs,
    remainingMs: totalMs,
    endAt: Date.now() + totalMs,
    label: (label || 'Timer').trim() || 'Timer',
    tone: tone || 'chime'
  };
  startTicker();
  nativeStartTimer({ totalMs, label: timerState.label, tone: timerState.tone });
  notify();
}

export function pauseTimer() {
  if (!timerState.running) return;
  timerState.remainingMs = Math.max(0, timerState.endAt - Date.now());
  timerState.running = false;
  timerState.paused = true;
  stopTicker();
  nativePauseTimer();
  notify();
}

export function resumeTimer() {
  if (timerState.running || timerState.remainingMs <= 0) return;
  timerState.endAt = Date.now() + timerState.remainingMs;
  timerState.running = true;
  timerState.paused = false;
  startTicker();
  nativeResumeTimer();
  notify();
}

export function resetTimer(minutes, seconds) {
  stopTicker();
  const nextTotal =
    minutes !== undefined || seconds !== undefined
      ? Math.max(1000, (Number(minutes || 0) * 60 + Number(seconds || 0)) * 1000)
      : timerState.totalMs;
  timerState = {
    ...timerState,
    running: false,
    paused: false,
    totalMs: nextTotal,
    remainingMs: nextTotal,
    endAt: 0
  };
  nativeResetTimer();
  notify();
}

export function formatTimerMs(ms) {
  const totalSec = Math.ceil(Math.max(0, ms) / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
