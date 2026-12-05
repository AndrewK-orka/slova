// Builds levels.json for the game.
// node tools/build-levels.mjs <dict_uk base.lst> <noun freq "lemma count"> <dict_uk sem/noun.csv> [out dir]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { loadWords } from './words.mjs';
import { layout } from './layout.mjs';

const [dictPath, freqPath, semPath, outDir = '.'] = process.argv.slice(2);
const here = new URL('.', import.meta.url).pathname;
const nouns = loadWords(dictPath, freqPath, semPath);

// words a person reviewed out (politics, war, crime, unpleasant, odd lemmas)
const blockPath = here + 'blocklist.txt';
const block = new Set(existsSync(blockPath)
  ? readFileSync(blockPath, 'utf8').split('\n').map(s => s.replace(/#.*/, '').trim()).filter(Boolean) : []);

const TARGET_MIN = 1000;   // a word this common can be a crossword word
const BASE_MIN = 5000;     // the wheel word should be well known
const MINW = { 4: 3, 5: 4, 6: 4, 7: 5, 8: 5 }; // fewest crossword words per wheel size

// the wheel word should be a thing, not an abstract or bureaucratic noun
const abstract = new Set();
for (const line of readFileSync(semPath, 'utf8').split('\n'))
  if (/^[^,]+,1:abst/.test(line)) abstract.add(line.split(',')[0]);
const goodBase = w => !abstract.has(w) && !/(ння|ття|ція|ізм|ість|ство)$/.test(w);
const BONUS_MIN = 30;      // rarer dictionary words still count as bonus words

const cnt = w => { const m = {}; for (const c of w) m[c] = (m[c] || 0) + 1; return m; };
const fits = (m, base) => Object.keys(m).every(c => (base[c] || 0) >= m[c]);
const key = w => [...w].sort().join('');

const all = [...nouns].filter(([w]) => !block.has(w)).map(([w, f]) => ({ w, f, m: cnt(w) }));
const targets = all.filter(x => x.f >= TARGET_MIN);
const bonusPool = all.filter(x => x.f >= BONUS_MIN);
const MAXW = { 4: 4, 5: 5, 6: 6, 7: 7, 8: 8 };
const MAX_ROWS = 7, MAX_COLS = 9;

const seen = new Set(), levels = [];
for (const b of targets.filter(x => x.f >= BASE_MIN && x.w.length >= 4 && goodBase(x.w)).sort((a, c) => c.f - a.f)) {
  const k = key(b.w);
  if (seen.has(k)) continue;
  seen.add(k);
  const subs = targets.filter(x => x.w.length >= 3 && fits(x.m, b.m)).sort((a, c) => c.f - a.f);
  // the base word (or its most common anagram) goes first
  const full = subs.filter(x => x.w.length === b.w.length);
  const rest = subs.filter(x => x.w.length < b.w.length);
  let words = [...full, ...rest].slice(0, MAXW[b.w.length]).map(x => x.w);
  if (words.length < MINW[b.w.length]) continue;
  let L = null;
  // phones have little height: keep crosswords within MAX_ROWS x MAX_COLS, dropping the rarest words if needed
  const tooBig = x => !x || x.rows > MAX_ROWS || x.cols > MAX_COLS;
  while (words.length >= MINW[b.w.length] && tooBig(L = layout([...words].sort((a, c) => c.length - a.length)))) words.pop();
  if (tooBig(L) || words.length < MINW[b.w.length]) continue;
  const bonus = bonusPool.filter(x => x.w.length >= 3 && fits(x.m, b.m) && !words.includes(x.w)).map(x => x.w);
  const rarity = words.reduce((s, w) => s + Math.log10(nouns.get(w)), 0) / words.length;
  levels.push({ letters: full[0].w, words, bonus, rows: L.rows, cols: L.cols,
    grid: L.words.map(p => [p.w, p.r, p.c, p.d]), _score: b.w.length * 10 + words.length - rarity });
}

// gentle start: short wheels first, then growing; within a length, common words first
levels.sort((a, c) => a._score - c._score);
const byLen = {};
for (const l of levels) { (byLen[l.letters.length] ||= []).push(l); delete l._score; }
const PLAN = [[4, 15], [5, 40], [6, 60], [7, 80], [8, 120]];
// pick levels one by one so that nearby levels share as few words as possible:
// cost = position in the easy-first order + a heavy penalty per word seen in the last WINDOW levels
const WINDOW = 30, out = [];
for (const [len, n] of PLAN) {
  const pool = (byLen[len] || []).map((l, rank) => ({ l, rank }));
  for (let k = 0; k < n && pool.length; k++) {
    const recent = new Map();
    out.slice(-WINDOW).forEach(l => l.words.forEach(w => recent.set(w, (recent.get(w) || 0) + 1)));
    let bi = 0, bc = Infinity;
    pool.forEach((c, i) => {
      const cost = c.rank * 0.08 + c.l.words.reduce((s, w) => s + (recent.get(w) || 0) * 4, 0);
      if (cost < bc) { bc = cost; bi = i; }
    });
    out.push(pool.splice(bi, 1)[0].l);
  }
}

writeFileSync(outDir + '/levels.json', '[\n' + out.map(l => JSON.stringify(l)).join(',\n') + '\n]\n');
const used = new Map();
for (const l of out) for (const w of l.words) used.set(w, nouns.get(w));
writeFileSync(here + 'used-words.txt', [...used].sort((a, b) => a[0].localeCompare(b[0], 'uk')).map(([w, f]) => w + ' ' + f).join('\n') + '\n');
console.log('candidates by length', Object.fromEntries(Object.entries(byLen).map(([k, v]) => [k, v.length])));
console.log('levels', out.length, 'distinct crossword words', used.size);
