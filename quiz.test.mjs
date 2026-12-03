import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

const moduleUrl = new URL('./dist/game.mjs', import.meta.url);

test('the question is open for ten seconds of countdown before the other host answers', async () => {
  const { EPOCH, ASK_MS, REVEAL_MS, clockAt, gradeVote } = await import(moduleUrl);
  assert.equal(REVEAL_MS - ASK_MS, 10_000);
  assert.equal(clockAt(EPOCH + ASK_MS - 1).phase, 'ask');
  assert.equal(clockAt(EPOCH + ASK_MS).phase, 'guess');
  assert.equal(clockAt(EPOCH + ASK_MS).seconds, 10);
  assert.equal(clockAt(EPOCH + REVEAL_MS - 1).seconds, 1);
  assert.equal(clockAt(EPOCH + REVEAL_MS).phase, 'reveal');
  assert.equal(gradeVote(0, 1, clockAt(EPOCH)), false);
  assert.equal(gradeVote(0, 1, clockAt(EPOCH + ASK_MS)), true);
});

test('hosts read the question and explain its actual answer in spoken English', async () => {
  const { hostLines, fitSpeech } = await import('./dist/dialogue.mjs');
  const { CATALOG_SIZE, puzzleAt } = await import(moduleUrl);
  for (let i = 0; i < CATALOG_SIZE; i++) {
    const question = puzzleAt(i);
    const { ask, reveal } = hostLines(question);
    assert.ok(ask.text.includes(question.prompt), question.id);
    assert.match(reveal.text, /^The answer is [ABCD][.,]/u, question.id);
    assert.ok(reveal.text.length > 45, question.id);
    assert.notEqual(ask.host, reveal.host);
    assert.ok(!/×|\+/u.test(reveal.text), question.id);
    if (question.kind === 'rotate') assert.doesNotMatch(reveal.text, /[01]{10}/u);
  }
  assert.equal(fitSpeech(5, 10), 1);
  assert.equal(fitSpeech(14, 10), 1.4);
  assert.equal(fitSpeech(0, 0), 1);
});

test('a voice model startup error leaves loading and enables the fallback', async () => {
  const { createVoices } = await import('./dist/voices.mjs');
  let instance;
  class WorkerStub {
    constructor() { instance = this; }
    addEventListener() {}
    terminate() { this.terminated = true; }
  }
  const priorWindow = globalThis.window;
  const priorWorker = globalThis.Worker;
  globalThis.window = {};
  globalThis.Worker = WorkerStub;
  try {
    const messages = [];
    createVoices({}, state => messages.push(state)).warm();
    instance.onmessage({ data: { error: 'Model did not load' } });
    assert.deepEqual(messages, ['loading', 'fallback']);
    assert.equal(instance.terminated, true);
  } finally {
    globalThis.window = priorWindow;
    globalThis.Worker = priorWorker;
  }
});

test('the clock stays synchronized and locks answers at the reveal', async () => {
  assert.ok(existsSync(moduleUrl), 'The broadcast clock still needs to be implemented');
  const { ROUND_MS, ASK_MS, REVEAL_MS, EPOCH, clockAt, gradeVote } = await import(moduleUrl);
  const start = EPOCH + ROUND_MS * 424242;
  for (const offset of [0, REVEAL_MS - 1000, REVEAL_MS, ROUND_MS - 1]) {
    assert.equal(clockAt(start + offset).round, 424242);
  }
  assert.equal(clockAt(start + REVEAL_MS - 1).phase, 'guess');
  assert.equal(clockAt(start + REVEAL_MS).phase, 'reveal');
  assert.equal(clockAt(start + ROUND_MS).round, 424243);
  assert.equal(gradeVote(424242, 1, clockAt(start + REVEAL_MS)), false);
  assert.equal(gradeVote(424241, 1, clockAt(start + ASK_MS)), false);
  assert.equal(gradeVote(424242, 1, clockAt(start + ASK_MS)), true);
  assert.equal(clockAt(start + REVEAL_MS + 6000, 7).phase, 'guess');
  assert.equal(clockAt(start + REVEAL_MS + 6000, 6).phase, 'reveal');
});

test('the whole question pool and rolling 48-hour windows have no repeats', async () => {
  assert.ok(existsSync(moduleUrl), 'The question catalog still needs to be implemented');
  const { puzzleAt, CATALOG_SIZE, ROUND_MS } = await import(moduleUrl);
  const { places } = await import('./dist/facts.mjs');
  const northAmerican = new Set(places.filter(([, , region]) => ['North America', 'Central America', 'the Caribbean'].includes(region)).map(([, capital]) => capital));
  const roundsIn48Hours = Math.ceil(48 * 60 * 60 * 1000 / ROUND_MS) + 1;
  assert.ok(CATALOG_SIZE > roundsIn48Hours);
  const keys = new Set();
  const domains = new Set();
  for (let index = 0; index < CATALOG_SIZE; index++) {
    const question = puzzleAt(index);
    assert.ok(!keys.has(question.id), `duplicate ${question.id}`);
    keys.add(question.id);
    domains.add(question.kind);
    assert.ok(question.prompt && question.explanation && question.hint);
    assert.equal(question.choices.length, 4);
    assert.equal(new Set(question.choices).size, 4);
    assert.equal(question.choices.filter(choice => choice === question.answer).length, 1);
    if (question.kind === 'geography-sort' && question.prompt.includes('outside North America')) {
      assert.ok(!northAmerican.has(question.answer), `${question.answer} is in North America`);
      assert.equal(question.choices.filter(choice => northAmerican.has(choice)).length, 3);
    }
  }
  assert.ok(domains.size >= 7);
  for (const start of [10, CATALOG_SIZE - 30, 882491, CATALOG_SIZE * 22 - 9]) {
    const window = new Set();
    for (let index = 0; index < roundsIn48Hours; index++) window.add(puzzleAt(start + index).id);
    assert.equal(window.size, roundsIn48Hours);
  }
});

test('the explanation, score and streak are credited once per played round', async () => {
  assert.ok(existsSync(moduleUrl), 'The scoring rules still need to be implemented');
  const { settlePick, puzzleAt } = await import(moduleUrl);
  const round = 101;
  const correct = puzzleAt(round).choices.indexOf(puzzleAt(round).answer);
  const prior = { points: 0, streak: 0, best: 0, played: 0, lastGraded: 0 };
  const win = settlePick(prior, { round, choice: correct });
  assert.deepEqual(win, { points: 100, streak: 1, best: 1, played: 1, lastGraded: round });
  assert.equal(settlePick(win, { round, choice: correct }), win);
  const later = round + 1;
  const wrong = (puzzleAt(later).choices.indexOf(puzzleAt(later).answer) + 1) % 4;
  assert.deepEqual(settlePick(win, { round: later, choice: wrong }), { points: 100, streak: 0, best: 1, played: 2, lastGraded: later });
});
