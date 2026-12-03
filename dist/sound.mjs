export function createSound() {
  let context;
  let volume;
  let enabled = false;

  function note(frequency, offset, duration, level, type = 'triangle') {
    const start = context.currentTime + offset;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + .012);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(envelope).connect(volume);
    oscillator.addEventListener('ended', () => { oscillator.disconnect(); envelope.disconnect(); }, { once: true });
    oscillator.start(start);
    oscillator.stop(start + duration + .02);
  }

  return {
    get enabled() { return enabled; },
    async toggle() {
      if (!context) {
        context = new AudioContext();
        volume = context.createGain();
        volume.connect(context.destination);
      }
      await context.resume();
      enabled = !enabled;
      volume.gain.setValueAtTime(enabled ? .62 : 0, context.currentTime);
      if (enabled) note(640, 0, .18, .16);
      return enabled;
    },
    cue(kind, seconds) {
      if (!enabled || context.state !== 'running') return;
      if (kind === 'start') {
        note(392, 0, .16, .16);
        note(587.33, .105, .22, .15);
      } else if (kind === 'tick') {
        note(seconds > 1 ? 475 : 635, 0, .095, .2, 'sine');
      } else if (kind === 'reveal') {
        note(293.66, 0, .22, .2);
        note(440, .08, .31, .14);
        note(659.25, .18, .46, .13);
      }
    },
  };
}
