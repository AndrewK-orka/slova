// Reads the dict_uk base list and a frequency list, returns Ukrainian noun lemmas.
// freqPath: lines "lemma count" (UberText 2.0 NOUN lemmas). semPath: dict_uk data/sem/noun.csv
import { readFileSync } from 'node:fs';

const LETTERS = /^[абвгґдеєжзиіїйклмнопрстуфхцчшщьюя]+$/;
// tags that mark words we never want in the game
const SKIP = /:(bad|arch|slang|rare|alt|prop|abbr|vulg|obsc|short|subst)\b/;

export function loadWords(dictPath, freqPath, semPath) {
  // words dict_uk marks as insults or negative labels for people
  const negat = new Set();
  for (const line of readFileSync(semPath, 'utf8').split('\n'))
    if (/negat/.test(line)) negat.add(line.split(',')[0]);
  const freq = new Map();
  for (const line of readFileSync(freqPath, 'utf8').split('\n')) {
    const [w, n] = line.trim().split(' ');
    if (w) freq.set(w, +n);
  }
  const nouns = new Map(); // lemma -> frequency (0 if absent)
  for (const raw of readFileSync(dictPath, 'utf8').split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line || raw.startsWith(' ')) continue;
    const [w, flags = ''] = line.split(/\s+/, 2);
    const rest = line.slice(w.length);
    const isNoun = /^\/n/.test(flags) || /^noun:/.test(flags);
    if (!isNoun || SKIP.test(rest) || negat.has(w)) continue;
    if (w.length < 3 || w.length > 8 || !LETTERS.test(w)) continue;
    nouns.set(w, freq.get(w) || 0);
  }
  return nouns;
}
