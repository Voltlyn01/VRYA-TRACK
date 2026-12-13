// Web Audio API Clock Alarm Synthesizer (Zero external audio files, works offline)
let audioCtx = null;
let alarmIntervalId = null;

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

export function playAlarmTone(tone = 'chime') {
  if (tone === 'silent') return;
  const ctx = getAudioContext();
  if (!ctx) return;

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
    playNote(880, 0.0, 0.12, 'square', 0.09);
    playNote(880, 0.18, 0.12, 'square', 0.09);
    playNote(880, 0.36, 0.12, 'square', 0.09);
  } else if (tone === 'bell') {
    // Soft resonant bell
    playNote(587.33, 0.0, 0.55, 'triangle', 0.2);
    playNote(880, 0.05, 0.45, 'sine', 0.1);
  } else {
    // Default 'chime': pleasant 2-note chime
    playNote(523.25, 0.0, 0.25, 'sine', 0.18);
    playNote(659.25, 0.16, 0.35, 'sine', 0.18);
  }
}

export function startAlarmLoop(tone = 'chime') {
  stopAlarmLoop();
  if (tone === 'silent') return;
  playAlarmTone(tone);
  alarmIntervalId = setInterval(() => {
    playAlarmTone(tone);
  }, 1800);
}

export function stopAlarmLoop() {
  if (alarmIntervalId) {
    clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
}
