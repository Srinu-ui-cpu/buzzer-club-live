import { places, elements, words } from './facts.mjs';
import { quickfire } from './quickfire.mjs';

export const ROUND_MS = 45_000;
export const ASK_MS = 13_000;
export const REVEAL_MS = ASK_MS + 10_000;
export const EPOCH = Date.UTC(2026, 0, 1);

export function clockAt(now, delaySeconds = 0) {
  const elapsed = Math.max(0, now - EPOCH - delaySeconds * 1000);
  const offset = elapsed % ROUND_MS;
  return {
    round: Math.floor(elapsed / ROUND_MS),
    offset,
    phase: offset < ASK_MS ? 'ask' : offset < REVEAL_MS ? 'guess' : 'reveal',
    seconds: Math.min(10, Math.ceil(Math.max(0, REVEAL_MS - offset) / 1000)),
    next: Math.ceil((ROUND_MS - offset) / 1000),
  };
}

export function gradeVote(round, choice, clock) {
  return clock.round === round && clock.phase === 'guess' && Number.isInteger(choice) && choice >= 0 && choice < 4;
}

function rng(seed) {
  let state = seed >>> 0;
  return maximum => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return Math.floor(((value ^ (value >>> 14)) >>> 0) / 4294967296 * maximum);
  };
}

function shuffle(values, pick) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = pick(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function numericOptions(answer, decoys) {
  const values = new Set([answer, ...decoys.filter(value => value > 0)]);
  for (let step = 1; values.size < 4; step++) values.add(answer + step);
  return [...values].slice(0, 4).map(String);
}

function make(id, kind, category, prompt, answer, options, hint, explanation, extra = {}) {
  let seed = 0;
  for (const unit of id) seed = Math.imul(seed, 31) + unit.charCodeAt(0) | 0;
  return { id, kind, category, prompt, answer, choices: shuffle(options, rng(seed ^ 89231)), hint, explanation, ...extra };
}

function collect(count, seed, factory) {
  const entries = new Map();
  const pick = rng(seed);
  for (let attempt = 0; entries.size < count && attempt < count * 100; attempt++) {
    const entry = factory(pick);
    if (entry && !entries.has(entry.id)) entries.set(entry.id, entry);
  }
  if (entries.size !== count) throw new Error(`Expected ${count} distinct questions, got ${entries.size}`);
  return [...entries.values()];
}

const timing = collect(850, 173, pick => {
  const first = pick(44) + 4;
  const second = first + 1 + pick(24);
  let answer = first;
  while (answer % second) answer += first;
  return make(`clock:${first}:${second}`, 'timing', 'Timing Lab',
    `Two lights flash together. One flashes every ${first} seconds and the other every ${second}. When do they next flash together?`,
    String(answer), numericOptions(answer, [first + second, answer - first, answer + second]),
    `Look for the first multiple of ${first} that is also a multiple of ${second}.`,
    `${first} × ${answer / first} and ${second} × ${answer / second} both give ${answer}. That is their first shared flash.`,
    { unit: 'sec', detail: { type: 'pulses', values: [first, second] } });
});

const patterns = collect(1350, 281, pick => {
  const start = pick(32) + 2;
  const a = pick(11) + 2;
  let b = pick(13) + 2;
  const growing = pick(2) === 0;
  if (!growing && a === b) b++;
  const gaps = growing ? [a, a + b, a + 2 * b, a + 3 * b] : [a, b, a, b];
  const sequence = [start];
  for (const gap of gaps) sequence.push(sequence.at(-1) + gap);
  const answer = sequence.pop();
  return make(`number-pattern:${sequence.join('-')}`, 'pattern', 'Pattern Lab', 'Which number comes next?', String(answer),
    numericOptions(answer, [sequence.at(-1) + gaps[2], answer + a, answer - 1]),
    growing ? 'Compare how much the gap grows each time.' : 'The jumps alternate between two numbers.',
    growing ? `The gaps are ${gaps.slice(0, 3).join(', ')} and grow by ${b}. Add ${gaps[3]} to ${sequence.at(-1)} to get ${answer}.`
      : `The jumps alternate between +${a} and +${b}. The next jump is +${b}, so the answer is ${answer}.`,
    { detail: { type: 'sequence', values: sequence } });
});

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const shiftWord = (word, by) => [...word].map(letter => letters[(letters.indexOf(letter) + by + 26) % 26]).join('');
const wordDeck = shuffle(words.flatMap((word, index) => Array.from({ length: 10 }, (_, inset) => {
  const shift = inset + 2;
  const cipher = shiftWord(word, shift);
  const nearby = shuffle(words.filter(other => other.length === word.length && other !== word), rng(index * 19 + inset));
  return make(`word:${word}:${shift}`, 'cipher', 'Word Code',
    `Every letter in this word moved ${shift} places forward through the alphabet. What was the original word?`,
    word, [word, ...nearby.slice(0, 3)], `Move the first letter, ${cipher[0]}, back ${shift} places to get ${word[0]}.`,
    `Move each letter in ${cipher} back ${shift} places. The letters spell ${word}.`,
    { detail: { type: 'word', values: [cipher] } });
})), rng(185)).slice(0, 1550);

function transform(pattern, mapping) {
  return [...pattern].map((_, index) => pattern[mapping(Math.floor(index / 4), index % 4)]).join('');
}
const turn = pattern => transform(pattern, (row, column) => (3 - column) * 4 + row);
const mirror = pattern => transform(pattern, (row, column) => row * 4 + 3 - column);

const visual = collect(1750, 847, pick => {
  const pattern = (pick(65536)).toString(2).padStart(16, '0');
  const count = pattern.replaceAll('0', '').length;
  if (count < 5 || count > 10) return null;
  const right = turn(pattern);
  const half = turn(right);
  const left = turn(half);
  const reflected = mirror(pattern);
  const options = [right, half, left, reflected];
  if (new Set([pattern, ...options]).size !== 5) return null;
  const canonical = [pattern, right, half, left, reflected, mirror(right), mirror(half), mirror(left)].sort()[0];
  return make(`grid:${canonical}`, 'rotate', 'Shape Shift', 'Which grid shows this pattern after a quarter-turn to the right?',
    right, options, 'After turning right, the old top row becomes the new right column.',
    'A clockwise quarter-turn sends the top-left square to the top-right and preserves all the original tile positions relative to one another.',
    { detail: { type: 'grid', values: [pattern] } });
});

const teams = [['Coral', 'Mint', 'Iris', 'Gold'], ['Comet', 'Moon', 'Nova', 'Cloud'], ['Plum', 'Lime', 'Peach', 'Berry']];
const charts = collect(1350, 1287, pick => {
  const labels = teams[pick(teams.length)];
  const rows = labels.map(label => {
    const base = pick(34) + 10;
    const change = pick(17) - 8 || 1;
    return { label, base, change, score: base + change };
  });
  if (new Set(rows.map(row => row.score)).size !== 4) return null;
  const winner = rows.reduce((best, row) => row.score > best.score ? row : best);
  const label = rows.map(row => `${row.base}/${row.change}`).sort().join(':');
  return make(`scores:${label}`, 'chart', 'Data Detective', 'Who finishes with the most points after the corrections?', winner.label, labels,
    'Use the starting score plus the signed correction for each team.',
    `${winner.label} finishes with ${winner.score}. The final scores are ${rows.map(row => `${row.label} ${row.score}`).join(', ')}.`,
    { detail: { type: 'chart', values: rows } });
});

const divisibility = collect(1450, 5189, pick => {
  const divisor = pick(13) + 3;
  const start = pick(30) + 2;
  const a = start * divisor;
  const b = (start + pick(9) + 2) * divisor;
  const c = (start + pick(14) + 12) * divisor;
  const answer = (start + pick(17)) * divisor + pick(divisor - 1) + 1;
  return make(`odd:${[a, b, c, answer].sort((left, right) => left - right).join('-')}`, 'odd', 'Odd One Out',
    `Three of these numbers are exactly divisible by ${divisor}. Which one leaves a remainder?`, String(answer), [a, b, c, answer].map(String),
    `A multiple of ${divisor} has a remainder of zero.`,
    `${answer} leaves a remainder of ${answer % divisor} when divided by ${divisor}. The other three numbers divide evenly.`);
});

const atlas = places.map(([country, capital, region], index) => {
  const pick = rng(587 + index);
  const local = shuffle(places.filter(([name, , area]) => area === region && name !== country), pick);
  const distant = shuffle(places.filter(([, , area]) => area !== region), pick);
  const wrong = [...local, ...distant].slice(0, 3).map(([, city]) => city);
  return make(`capital:${country}`, 'geography', 'Map Sprint', `Which city is the capital of ${country}?`, capital, [capital, ...wrong],
    `Find ${country} on the map in ${region}.`, `${capital} is the capital of ${country}. The other cities belong to different countries.`);
});

const chemistry = elements.map(([element, symbol], index) => {
  const wrong = shuffle(elements.filter(([, alternative]) => alternative !== symbol), rng(723 + index)).slice(0, 3).map(([, mark]) => mark);
  return make(`element:${symbol}`, 'science', 'Science Sprint', `Which chemical symbol belongs to ${element}?`, symbol, [symbol, ...wrong],
    `This element has atomic number ${index + 1}.`, `The chemical symbol for ${element} is ${symbol}. An atom of this element has ${index + 1} protons.`);
});

const mapRegions = places.map(([, capital, region]) => [capital, region === 'the Caribbean' || region === 'Central America' ? 'North America' : region]);
const mapChecks = collect(850, 1127, pick => {
  const [answer, ownRegion] = mapRegions[pick(mapRegions.length)];
  const [, grouping] = mapRegions[pick(mapRegions.length)];
  if (ownRegion === grouping) return null;
  const group = mapRegions.filter(([, region]) => region === grouping);
  if (group.length < 3) return null;
  const wrong = shuffle(group, pick).slice(0, 3).map(([capital]) => capital);
  const key = [answer, ...wrong].sort().join('/');
  return make(`map-groups:${key}`, 'geography-sort', 'Map Sort', `Which capital sits outside ${grouping}?`, answer,
    [answer, ...wrong], `Three of the cities are in ${grouping}. Pick the one in a different region.`,
    `${answer} is in ${ownRegion}. ${wrong.join(', ')} are in ${grouping}.`);
});

const elementRank = collect(380, 5727, pick => {
  const indices = new Set();
  while (indices.size < 4) indices.add(pick(83));
  const order = [...indices].sort((left, right) => left - right);
  const lowest = Boolean(pick(2));
  const winner = lowest ? order.at(0) : order.at(-1);
  const names = order.map(index => elements[index][0]);
  return make(`protons:${order.join('-')}`, 'element-rank', 'Science Sprint', `Which element has the ${lowest ? 'fewest' : 'most'} protons per atom?`,
    elements[winner][0], names, 'An element’s atomic number tells you how many protons it has.',
    `The atomic numbers are ${order.map(index => `${elements[index][1]} ${index + 1}`).join(', ')}. ${elements[winner][0]} has the ${lowest ? 'lowest' : 'highest'} number here.`);
});

const general = quickfire.map(([category, prompt, answer, wrong, hint, explanation], index) =>
  make(`quickfire:${index}:${prompt}`, 'general', category, prompt, answer, [answer, ...wrong], hint, explanation));

const decks = [timing, patterns, wordDeck, visual, charts, divisibility, atlas, chemistry, mapChecks, elementRank, general];
const order = decks.flatMap((deck, slot) => shuffle(deck, rng(4099 + slot)).map((entry, index) => ({
  entry,
  position: (index + (slot + .5) / decks.length) / deck.length,
}))).sort((left, right) => left.position - right.position);

export const CATALOG_SIZE = order.length;

export function puzzleAt(round) {
  return order[((round % CATALOG_SIZE) + CATALOG_SIZE) % CATALOG_SIZE].entry;
}

export function settlePick(previous, vote) {
  if (!vote || vote.round <= previous.lastGraded) return previous;
  const question = puzzleAt(vote.round);
  const won = question.choices[vote.choice] === question.answer;
  const streak = won ? previous.streak + 1 : 0;
  return {
    points: previous.points + (won ? 100 : 0),
    streak,
    best: Math.max(streak, previous.best),
    played: previous.played + 1,
    lastGraded: vote.round,
  };
}
