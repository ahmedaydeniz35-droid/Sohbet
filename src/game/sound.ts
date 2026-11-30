let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delaySec = 0,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // ignore audio synthesis failures
  }
}

export function playSoundEffect(
  kind: 'correct' | 'pass' | 'violation' | 'tick' | 'roundEnd' | 'victory',
  isMuted: boolean,
): void {
  if (isMuted) return;
  switch (kind) {
    case 'correct':
      playTone(587.33, 0.1, 'triangle', 0.09, 0);
      playTone(880, 0.16, 'triangle', 0.09, 0.07);
      break;
    case 'pass':
      playTone(392, 0.09, 'sine', 0.06, 0);
      playTone(329.63, 0.1, 'sine', 0.05, 0.06);
      break;
    case 'violation':
      playTone(196, 0.14, 'sawtooth', 0.055, 0);
      playTone(155.56, 0.18, 'sawtooth', 0.05, 0.1);
      break;
    case 'tick':
      playTone(740, 0.05, 'sine', 0.04, 0);
      break;
    case 'roundEnd':
      playTone(523.25, 0.12, 'triangle', 0.08, 0);
      playTone(659.25, 0.12, 'triangle', 0.08, 0.1);
      playTone(783.99, 0.22, 'triangle', 0.08, 0.2);
      break;
    case 'victory':
      playTone(523.25, 0.12, 'triangle', 0.08, 0);
      playTone(659.25, 0.12, 'triangle', 0.08, 0.1);
      playTone(783.99, 0.12, 'triangle', 0.08, 0.2);
      playTone(1046.5, 0.3, 'triangle', 0.09, 0.32);
      break;
  }
}
