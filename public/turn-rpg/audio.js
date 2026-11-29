// Web Audio Synthesizer for Turn-Based RPG
window.TurnRpgAudio = (() => {
  let ctx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur, type = 'triangle', vol = 0.14, slideTo = null, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  return {
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    click() {
      tone(520, 0.06, 'sine', 0.08, 660);
    },
    attack() {
      tone(240, 0.12, 'sawtooth', 0.12, 90);
      tone(440, 0.07, 'triangle', 0.08, 220, 0.03);
    },
    skill() {
      tone(392, 0.11, 'triangle', 0.12, 784);
      tone(587, 0.15, 'sine', 0.12, 880, 0.08);
    },
    heal() {
      tone(523, 0.12, 'sine', 0.11);
      tone(659, 0.14, 'sine', 0.11, null, 0.08);
      tone(784, 0.2, 'sine', 0.11, null, 0.16);
    },
    reflect() {
      tone(980, 0.14, 'square', 0.1, 490);
    },
    gacha(isRare) {
      tone(392, 0.1, 'triangle', 0.12);
      tone(523, 0.1, 'triangle', 0.12, null, 0.09);
      tone(659, 0.12, 'triangle', 0.12, null, 0.18);
      if (isRare) {
        tone(784, 0.25, 'sine', 0.16, null, 0.28);
        tone(1046, 0.35, 'sine', 0.16, null, 0.38);
      }
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.13, null, i * 0.1));
    },
    lose() {
      [392, 349, 311, 261].forEach((f, i) => tone(f, 0.22, 'sawtooth', 0.09, null, i * 0.12));
    },
  };
})();
