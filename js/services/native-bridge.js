// Free Native Android WebView Bridge (window.VyraNative) + Median.co fallback
export function getNativeBridge() {
  if (typeof window === 'undefined') return null;
  return window.VyraNative || null;
}

export function isNativeAndroidApk() {
  return Boolean(getNativeBridge());
}

export function nativeScheduleAlarm(alarm) {
  const b = getNativeBridge();
  if (!b?.scheduleAlarm || !alarm?.id) return false;
  try {
    b.scheduleAlarm(JSON.stringify({
      id: String(alarm.id),
      title: String(alarm.title || 'VYRA TRACK Alarm'),
      date: String(alarm.date || ''),
      time: String(alarm.time || '09:00'),
      snoozedUntil: String(alarm.snoozedUntil || ''),
      tone: String(alarm.alarmTone || 'chime'),
      enabled: alarm.alarmEnabled !== false && alarm.status !== 'completed'
    }));
    return true;
  } catch {
    return false;
  }
}

export function nativeCancelAlarm(alarmId) {
  const b = getNativeBridge();
  if (!b?.cancelAlarm || !alarmId) return false;
  try {
    b.cancelAlarm(String(alarmId));
    return true;
  } catch {
    return false;
  }
}

export function nativeStartTimer({ totalMs, label, tone }) {
  const b = getNativeBridge();
  if (!b?.startTimer) return false;
  try {
    b.startTimer(Number(totalMs) || 0, String(label || 'Timer'), String(tone || 'chime'));
    return true;
  } catch {
    return false;
  }
}

export function nativePauseTimer() {
  const b = getNativeBridge();
  if (!b?.pauseTimer) return false;
  try { b.pauseTimer(); return true; } catch { return false; }
}

export function nativeResumeTimer() {
  const b = getNativeBridge();
  if (!b?.resumeTimer) return false;
  try { b.resumeTimer(); return true; } catch { return false; }
}

export function nativeResetTimer() {
  const b = getNativeBridge();
  if (!b?.resetTimer) return false;
  try { b.resetTimer(); return true; } catch { return false; }
}

export function nativeShowFloatingTimer(label) {
  const b = getNativeBridge();
  if (!b?.showFloatingTimer) return false;
  try { b.showFloatingTimer(String(label || 'Timer')); return true; } catch { return false; }
}

export function nativeHideFloatingTimer() {
  const b = getNativeBridge();
  if (!b?.hideFloatingTimer) return false;
  try { b.hideFloatingTimer(); return true; } catch { return false; }
}

export function nativeGetTimerState() {
  const b = getNativeBridge();
  if (!b?.getTimerState) return null;
  try {
    const raw = b.getTimerState();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
