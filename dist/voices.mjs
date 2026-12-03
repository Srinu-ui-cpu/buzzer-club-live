import { fitSpeech, hostLines } from './dialogue.mjs';
import { ASK_MS, REVEAL_MS, ROUND_MS, puzzleAt } from './game.mjs';

const opening = { ask: 550, reveal: REVEAL_MS + 630 };
const closing = { ask: ASK_MS - 360, reveal: ROUND_MS - 3350 };

export function createVoices(sound, statusChanged, native = false) {
  const clips = new Map();
  let worker;
  let state = 'idle';
  let busy;
  let deadline;
  let retryAt = 0;
  let played;
  let active;
  let lastLine;
  let system;
  let clock;

  function setState(next) {
    state = next;
    statusChanged(next);
  }

  function fail() {
    clearTimeout(deadline);
    worker?.terminate();
    worker = undefined;
    busy = undefined;
    retryAt = performance.now() + 60_000;
    setState('fallback');
  }

  function warm() {
    if (state !== 'idle' && (state !== 'fallback' || performance.now() < retryAt)) return;
    setState('loading');
    try {
      const source = native ? './local-voice-worker.mjs' : './voice-worker.mjs';
      worker = new Worker(new URL(source, import.meta.url), { type: 'module' });
      worker.addEventListener('error', fail);
      worker.onmessage = ({ data }) => {
        clearTimeout(deadline);
        if (data.ready) setState('ready');
        else if (busy && data.id === busy) {
          clips.set(data.id, data.error ? null : data);
          busy = undefined;
        } else { fail(); return; }
        if (clock) prefetch(clock);
      };
      deadline = setTimeout(fail, 180_000);
    } catch { fail(); }
  }

  function prefetch(timing) {
    if (state !== 'ready' || busy) return;
    for (const id of clips.keys()) {
      const round = Number(id.split(':', 1)[0]);
      if (round < timing.round - 1 || round > timing.round + 2) clips.delete(id);
    }
    for (let round = timing.round; round <= timing.round + 2; round++) {
      if (round === timing.round && timing.phase === 'reveal') continue;
      for (const phase of ['ask', 'reveal']) {
        if (round === timing.round && phase === 'ask' && timing.phase !== 'ask') continue;
        const id = `${round}:${phase}`;
        if (clips.has(id)) continue;
        busy = id;
        const text = hostLines(puzzleAt(round))[phase].text;
        worker.postMessage({ id, phase, text });
        deadline = setTimeout(fail, native ? 25_000 : 120_000);
        return;
      }
    }
  }

  function stop() {
    if (system) {
      system = undefined;
      speechSynthesis.cancel();
    }
    active?.stop();
    active = undefined;
  }

  function speakSystem(id, phase, text, time) {
    if (!('speechSynthesis' in window)) return false;
    const line = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices().filter(voice => voice.localService && /^en[-_]/i.test(voice.lang));
    if (!voices.length) return false;
    const preferred = phase === 'ask' ? /david|guy|alex|daniel|james|mark|\bmale\b/i : /zira|aria|samantha|jenny|hazel|\bfemale\b/i;
    line.voice = voices.find(voice => preferred.test(voice.name)) ?? voices[phase === 'ask' ? 0 : Math.min(1, voices.length - 1)];
    line.lang = line.voice.lang;
    line.rate = Math.min(1.35, Math.max(.94, text.split(/\s+/).length / (2.38 * time)));
    const playback = { id, text, phase, startedAt: 0, duration: time, stop() {} };
    active = playback;
    lastLine = active;
    system = line;
    line.onstart = () => { if (system === line) playback.startedAt = performance.now(); };
    line.onend = () => { if (system === line) { playback.finished = true; system = undefined; active = undefined; } };
    line.onerror = () => { if (system === line) { system = undefined; active = undefined; } };
    speechSynthesis.speak(line);
    return true;
  }

  function update(timing) {
    clock = timing;
    if (state === 'fallback' && sound.enabled) warm();
    if (state !== 'idle') prefetch(timing);
    const phase = timing.phase;
    const id = `${timing.round}:${phase}`;
    if ((played !== id && active) || !sound.enabled || document.hidden || timing.offset >= closing[phase]) stop();
    if (!sound.enabled || document.hidden || !(phase in opening) || played === id) return;
    const elapsed = timing.offset - opening[phase];
    if (elapsed < 0 || elapsed > 2800) return;
    const clip = clips.get(id);
    const time = (closing[phase] - timing.offset) / 1000;
    const { text } = hostLines(puzzleAt(timing.round))[phase];
    if (clip) {
      const rate = fitSpeech(clip.audio.length / clip.rate, time);
      const playback = sound.playVoice(clip.audio, clip.rate, rate, () => {
        if (active?.id === id) { active.finished = true; active = undefined; }
      });
      if (playback) {
        active = { ...playback, id, text, phase, startedAt: performance.now() };
        lastLine = active;
        played = id;
      }
    } else if ((state === 'fallback' || elapsed > 1950) && speakSystem(id, phase, text, time)) played = id;
  }

  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  return {
    warm,
    update,
    stop,
    get active() { return active; },
    get line() { return lastLine; },
    level() {
      if (!active?.startedAt) return 0;
      const elapsed = (performance.now() - active.startedAt) / 1000;
      if (system) return .35 + .3 * Math.sin(elapsed * 23) ** 2;
      return active.level();
    },
  };
}
