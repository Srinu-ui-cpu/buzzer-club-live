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
      volume.gain.setValueAtTime(enabled ? .78 : 0, context.currentTime);
      if (enabled) note(640, 0, .18, .16);
      return enabled;
    },
    playVoice(samples, sampleRate, rate, onEnd) {
      if (!enabled || context.state !== 'running') return undefined;
      const buffer = context.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples, 0);
      const source = context.createBufferSource();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      const waveform = new Float32Array(analyser.fftSize);
      source.buffer = buffer;
      source.playbackRate.value = rate;
      source.connect(analyser).connect(volume);
      let ended = false;
      source.addEventListener('ended', () => {
        ended = true;
        source.disconnect();
        analyser.disconnect();
        onEnd();
      }, { once: true });
      source.start();
      return {
        duration: buffer.duration / rate,
        level() {
          analyser.getFloatTimeDomainData(waveform);
          let squares = 0;
          for (const value of waveform) squares += value * value;
          return Math.min(1, Math.sqrt(squares / waveform.length) * 8.8);
        },
        stop() { if (!ended) source.stop(); },
      };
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
