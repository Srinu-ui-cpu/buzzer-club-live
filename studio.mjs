import { ROUND_MS, ASK_MS, REVEAL_MS, clockAt, gradeVote, puzzleAt, settlePick } from './game.mjs';
import { animateHosts } from './hosts.mjs';
import { createSound } from './sound.mjs';
import { createVoices } from './voices.mjs';
import { HOST_NAMES, hostLines } from './dialogue.mjs';

const get = id => document.getElementById(id);
const letters = ['A', 'B', 'C', 'D'];
const storageKey = 'buzzer-club-score-v1';
const blank = { points: 0, streak: 0, best: 0, played: 0, lastGraded: -1 };
const sound = createSound();
const mode = new URLSearchParams(location.search);
const native = location.hostname === '127.0.0.1' && mode.get('native') === '1';
const audioStatus = [get('audio-status'), get('stage-audio-status')];
const voices = createVoices(sound, state => {
  const deviceVoice = window.speechSynthesis?.getVoices().some(voice => voice.localService && /^en[-_]/i.test(voice.lang));
  for (const status of audioStatus) {
    status.hidden = state === 'ready';
    status.textContent = state === 'loading' ? 'Preparing host voices…' : deviceVoice ? 'Voice model unavailable. Using device voices.' : 'Voices unavailable. Retrying.';
  }
}, native);
const stageAudio = get('stage-audio');
const audioButtons = [get('audio'), stageAudio];
const stage = get('stage');
const board = get('board');
const answers = get('answers');
const viewer = mode.get('play') === '1';
const cleanDelay = value => Math.min(90, Math.max(0, Number.parseInt(value, 10) || 0));
let delay = viewer ? cleanDelay(mode.get('delay')) : 0;
let { stats, pick } = readScore();
let clock;
let question;
let dialogue;
let controlsTimer;
let wakeLock;
let askingForWakeLock = false;
let changingSound = false;

function readScore() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    const cleanStats = Object.entries(blank).every(([key, fallback]) => Number.isSafeInteger(value?.stats?.[key]) && value.stats[key] >= Math.min(0, fallback));
    const cleanPick = Number.isSafeInteger(value?.pick?.round) && value.pick.round >= 0 && Number.isInteger(value.pick.choice) && letters[value.pick.choice];
    return { stats: cleanStats ? value.stats : { ...blank }, pick: cleanPick ? value.pick : null };
  } catch { return { stats: { ...blank }, pick: null }; }
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ stats, pick })); }
  catch { /* The quiz can still be played in memory. */ }
}

function describeGrid(pattern) {
  const rows = pattern.match(/.{4}/g);
  return rows.map(row => [...row].map(cell => cell === '1' ? 'lit' : 'dark').join(', ')).join('; ');
}

function tileGrid(pattern, spoken = true) {
  const grid = document.createElement('span');
  grid.className = 'tile-grid';
  if (spoken) {
    grid.setAttribute('role', 'img');
    grid.setAttribute('aria-label', describeGrid(pattern));
  } else grid.setAttribute('aria-hidden', 'true');
  for (const char of pattern) {
    const tile = document.createElement('i');
    tile.className = char === '1' ? 'on' : '';
    grid.append(tile);
  }
  return grid;
}

function reading(text, extra = '') {
  const cell = document.createElement('span');
  cell.className = `reading ${extra}`;
  cell.textContent = text;
  return cell;
}

function renderDetail(data) {
  const detail = get('detail');
  detail.replaceChildren();
  detail.hidden = !data;
  if (!data) return;
  if (data.type === 'grid') detail.append(tileGrid(data.values[0]));
  if (data.type === 'word') detail.append(reading(data.values[0], 'encoded'));
  if (data.type === 'pulses') data.values.forEach((value, index) => detail.append(reading(`${letters[index]} · ${value}s`)));
  if (data.type === 'sequence') detail.append(...data.values.map(value => reading(value)), reading('?', 'missing'));
  if (data.type === 'chart') {
    const chart = document.createElement('div');
    chart.className = 'chart';
    for (const row of data.values) {
      const cell = reading(`${row.base} ${row.change < 0 ? '−' : '+'} ${Math.abs(row.change)}`);
      const team = document.createElement('small');
      team.textContent = row.label;
      cell.prepend(team);
      chart.append(cell);
    }
    detail.append(chart);
  }
}

function newQuestion(round) {
  question = puzzleAt(round);
  dialogue = hostLines(question);
  get('category').textContent = question.category;
  get('question').textContent = question.prompt;
  get('question').classList.toggle('long', question.prompt.length >= 92);
  const isGrid = question.kind === 'rotate';
  answers.classList.toggle('grid-answers', isGrid);
  answers.replaceChildren();
  question.choices.forEach((choice, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'answer';
    button.dataset.choice = index;
    const letter = document.createElement('span');
    letter.className = 'letter';
    letter.textContent = letters[index];
    const value = document.createElement('span');
    value.className = 'value';
    if (isGrid) {
      button.setAttribute('aria-label', `${letters[index]}: ${describeGrid(choice)}`);
      value.append(tileGrid(choice, false));
    } else value.textContent = choice + (question.unit ? ` ${question.unit}` : '');
    button.append(letter, value);
    answers.append(button);
  });
  renderDetail(question.detail);
  const dayRound = round % (86_400_000 / ROUND_MS) + 1;
  get('round-number').textContent = `ROUND ${String(dayRound).padStart(4, '0')} UTC`;
}

function broadcastMode() { return document.body.classList.contains('broadcast-mode'); }
function currentClock() { return clockAt(Date.now(), broadcastMode() ? 0 : delay); }

function renderScore() {
  get('score').textContent = stats.points.toLocaleString('en');
  get('streak').textContent = stats.streak;
  get('best').textContent = stats.best;
  const selected = pick?.round === clock.round;
  if (!selected) {
    get('pick-status').textContent = clock.phase === 'ask' ? 'Voting opens when the countdown starts.' :
      clock.phase === 'guess' ? 'Choose an answer to play along.' : 'Join in when the next question starts.';
  } else if (clock.phase !== 'reveal') {
    get('pick-status').textContent = `You picked ${letters[pick.choice]}. You can change it before the buzzer.`;
  } else {
    get('pick-status').textContent = question.choices[pick.choice] === question.answer ? 'Correct. You earned 100 points.' : 'Your pick missed. Try the next round.';
  }
}

function renderChoices() {
  const chosen = pick?.round === clock.round ? pick.choice : -1;
  const reveal = clock.phase === 'reveal';
  [...answers.children].forEach((button, index) => {
    const correct = reveal && question.choices[index] === question.answer;
    button.disabled = clock.phase !== 'guess' || broadcastMode();
    button.setAttribute('aria-pressed', String(index === chosen));
    button.classList.toggle('selected', !reveal && index === chosen);
    button.classList.toggle('correct', correct);
    button.classList.toggle('wrong', reveal && index === chosen && !correct);
  });
}

function renderClue() {
  const label = get('clue-label');
  const text = get('explanation');
  if (clock.phase === 'reveal') {
    label.textContent = `THE ANSWER IS ${letters[question.choices.indexOf(question.answer)]}`;
    text.textContent = question.explanation;
  } else {
    label.textContent = clock.phase === 'guess' ? 'MAKE YOUR PICK' : 'THE QUESTION';
    text.textContent = clock.phase === 'guess' ? 'Choose A, B, C or D. You can also answer in chat.' : 'The ten-second timer starts after Daniel reads the question.';
  }
}

function renderCaption(time, active) {
  if (!clock) return;
  const phase = clock.phase;
  const speaker = HOST_NAMES[phase] ?? '';
  let text = 'Lock in your answer before the buzzer.';
  if (phase !== 'guess') {
    const line = dialogue[phase].text;
    const words = line.split(/\s+/);
    const pageCount = Math.ceil(words.length / 14);
    const pageSize = Math.ceil(words.length / pageCount);
    const estimate = Math.min(16, words.length / 2.6);
    const previous = voices.line;
    const known = active?.phase === phase ? active : previous?.id === `${clock.round}:${phase}` ? previous : undefined;
    const spokenFor = known?.startedAt ? (time - known.startedAt) / 1000 :
      Math.max(0, (clock.offset - (phase === 'ask' ? 550 : REVEAL_MS + 630)) / 1000);
    const duration = known?.duration ?? estimate;
    const index = known?.finished ? pageCount - 1 : Math.min(pageCount - 1, Math.floor(Math.max(0, spokenFor) / Math.max(.1, duration) * pageCount));
    text = words.slice(index * pageSize, (index + 1) * pageSize).join(' ');
  }
  const label = get('caption-speaker');
  const line = get('caption-line');
  if (label.textContent !== speaker) label.textContent = speaker;
  if (line.textContent !== text) line.textContent = text;
}

function tick() {
  const prior = clock;
  const next = currentClock();
  clock = next;
  const changedRound = next.round !== prior?.round;
  const changedPhase = changedRound || next.phase !== prior?.phase;
  if (pick && (pick.round < next.round || pick.round === next.round && next.phase === 'reveal')) {
    const updated = settlePick(stats, pick);
    if (updated !== stats) { stats = updated; save(); }
  }
  if (changedRound) newQuestion(next.round);
  if (changedPhase) {
    board.dataset.phase = next.phase;
    stage.dataset.phase = next.phase;
    renderChoices();
    renderScore();
    renderClue();
  }
  const reveal = next.phase === 'reveal';
  const reading = next.phase === 'ask';
  const timer = reveal ? '✓' : reading ? '–' : String(next.seconds).padStart(2, '0');
  if (get('timer').textContent !== timer) get('timer').textContent = timer;
  const timerLabel = reveal ? 'ANSWER' : reading ? 'GET READY' : 'SECONDS LEFT';
  if (get('timer-label').textContent !== timerLabel) get('timer-label').textContent = timerLabel;
  board.classList.toggle('urgent', next.phase === 'guess' && next.seconds <= 5);
  const fraction = reveal ? 1 : reading ? 1 : (REVEAL_MS - next.offset) / (REVEAL_MS - ASK_MS);
  get('progress').style.transform = `scaleX(${fraction})`;
  voices.update(next);
  if (!prior || document.hidden) return;
  if (changedRound && next.offset < 1200) sound.cue('start');
  else if (changedPhase && reveal && next.offset - REVEAL_MS < 1200) sound.cue('reveal');
  else if (next.phase === 'guess' && next.seconds <= 5 && next.seconds !== prior.seconds) sound.cue('tick', next.seconds);
}

function choose(choice) {
  if (broadcastMode() || !gradeVote(clock.round, choice, currentClock())) return;
  pick = { round: clock.round, choice };
  save();
  renderChoices();
  renderScore();
}

async function toggleSound() {
  if (changingSound) return;
  changingSound = true;
  try {
    const enabled = await sound.toggle();
    if (enabled) voices.warm();
    else voices.stop();
    for (const button of audioButtons) {
      button.setAttribute('aria-pressed', String(enabled));
      button.textContent = enabled ? 'Mute sound' : 'Enable voices & sound';
    }
  } catch {
    for (const button of audioButtons) button.textContent = 'Try sound again';
  } finally { changingSound = false; }
}

async function keepAwake() {
  if (!broadcastMode()) {
    wakeLock?.release().catch(() => {});
    wakeLock = undefined;
    return;
  }
  if (document.hidden || wakeLock || askingForWakeLock || !navigator.wakeLock) return;
  askingForWakeLock = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!broadcastMode()) { await lock.release(); return; }
    wakeLock = lock;
    lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = undefined; }, { once: true });
  } catch { /* Unsupported screen wake locks do not stop playback. */ }
  finally { askingForWakeLock = false; }
}

function revealControls() {
  if (!broadcastMode()) return;
  clearTimeout(controlsTimer);
  stage.classList.add('show-controls');
  controlsTimer = setTimeout(() => stage.classList.remove('show-controls'), 2100);
}

function setMode(open, updateAddress) {
  document.body.classList.toggle('broadcast-mode', open);
  get('stage-commands').hidden = !open;
  stage.classList.remove('show-controls');
  clearTimeout(controlsTimer);
  if (updateAddress) {
    const url = new URL(location.href);
    if (open) url.searchParams.set('broadcast', '1');
    else url.searchParams.delete('broadcast');
    history.replaceState(null, '', url);
  }
  keepAwake();
  if (open) voices.warm();
  if (clock) renderChoices();
  if (updateAddress && !open) get('broadcast').focus({ preventScroll: true });
}

answers.addEventListener('click', event => {
  const target = event.target.closest('[data-choice]');
  if (target) choose(Number(target.dataset.choice));
});
document.addEventListener('keydown', event => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.('input, textarea')) return;
  if (event.key === 'Escape' && broadcastMode()) setMode(false, true);
  else if (event.key.toLowerCase() === 'm') toggleSound();
  else if (letters.includes(event.key.toUpperCase())) choose(letters.indexOf(event.key.toUpperCase()));
});
get('audio').addEventListener('click', toggleSound);
stageAudio.addEventListener('click', event => {
  toggleSound();
  if (event.detail > 0) stage.focus({ preventScroll: true });
});
get('broadcast').addEventListener('click', () => setMode(true, true));
get('exit').addEventListener('click', () => setMode(false, true));
stage.addEventListener('click', revealControls);
get('share').addEventListener('click', async () => {
  const link = new URL(location.href);
  link.search = '';
  link.hash = '';
  link.searchParams.set('play', '1');
  const feedback = get('share-feedback');
  feedback.hidden = false;
  try {
    await navigator.clipboard.writeText(link.href);
    feedback.textContent = 'Play link copied.';
  } catch { feedback.textContent = link.href; }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); keepAwake(); } });
if (viewer) {
  get('broadcast').hidden = true;
  get('viewer-sync').hidden = false;
  const input = get('viewer-delay');
  input.value = delay;
  input.addEventListener('change', () => {
    delay = cleanDelay(input.value);
    input.value = delay;
    const url = new URL(location.href);
    if (delay) url.searchParams.set('delay', String(delay));
    else url.searchParams.delete('delay');
    history.replaceState(null, '', url);
    tick();
  });
}
setMode(mode.get('broadcast') === '1', false);
if (!broadcastMode() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  import('https://cdn.jsdelivr.net/npm/@lucasmarkes/hairline@0.5.1/dist/index.js').then(({ terrain }) => {
    const brand = get('brand-mark');
    brand.replaceChildren();
    terrain(brand, { theme: 'light', label: 'Buzzer Club' });
  }).catch(() => { get('brand-mark').textContent = 'BC'; });
}
tick();
setInterval(tick, 100);
animateHosts(get('hosts'), () => clock, voices, renderCaption);
