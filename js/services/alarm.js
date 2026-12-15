// Web Audio API Clock Alarm Synthesizer + Mobile Vibration & Median.co Haptics
let audioCtx = null;
let alarmIntervalId = null;
let alarmStopTimerId = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export async function playAlarmTone(tone = 'chime') {
  if (tone === 'silent') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return;
    }
  }
  if (ctx.state !== 'running') return;

  const now = ctx.currentTime;

  const playNote = (freq, startOffset, duration, type = 'sine', peakGain = 0.18) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  if (tone === 'pulse') {
    // Classic digital clock alarm: 3 crisp beeps
    playNote(880, 0.0, 0.14, 'square', 0.16);
    playNote(880, 0.2, 0.14, 'square', 0.16);
    playNote(880, 0.4, 0.14, 'square', 0.16);
  } else if (tone === 'bell') {
    // Resonant alarm bell
    playNote(587.33, 0.0, 0.6, 'triangle', 0.28);
    playNote(880, 0.05, 0.5, 'sine', 0.18);
  } else {
    // Default 'chime': clear 3-note alarm chime
    playNote(523.25, 0.0, 0.26, 'sine', 0.26);
    playNote(659.25, 0.16, 0.26, 'sine', 0.26);
    playNote(783.99, 0.32, 0.4, 'sine', 0.28);
  }
}

function triggerAlarmVibration() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([350, 150, 350]);
    }
    const haptics = window.median?.haptics || window.gonative?.haptics;
    if (haptics?.impact) haptics.impact({ style: 'heavy' });
  } catch {
    // Ignore vibration errors
  }
}

export function startAlarmLoop(tone = 'chime', durationMs = 60000) {
  stopAlarmLoop();
  if (tone === 'silent') return;
  playAlarmTone(tone);
  triggerAlarmVibration();
  alarmIntervalId = setInterval(() => {
    playAlarmTone(tone);
    triggerAlarmVibration();
  }, 1500);

  if (durationMs > 0) {
    alarmStopTimerId = setTimeout(() => {
      stopAlarmLoop();
    }, durationMs);
  }
}

export function stopAlarmLoop() {
  if (alarmIntervalId) {
    clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
  if (alarmStopTimerId) {
    clearTimeout(alarmStopTimerId);
    alarmStopTimerId = null;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // Ignore
  }
}
