/**
 * Turns what someone typed into a subject. Takes Russian or English, with or
 * without the type word ("Омская", "Омская область", "Omsk", "Omsk Oblast").
 */
import { SUBJECTS } from './subjects.js';

const TYPE_WORDS = [
  ['d', /\b(autonomous okrug|okrug)\b|(автономный округ|округ)/],
  ['a', /\bautonomous (oblast|region)\b|автономная область/],
  ['r', /\b(republic of|republic|respublika)\b|республика/],
  ['k', /\b(krai|kray|territory)\b|край/],
  ['o', /\b(oblast|region|province)\b|область|обл$/],
  ['c', /\b(federal city|city of|city)\b|город/],
];

export function norm(s) {
  return s.toLowerCase().replace(/ё/g, 'е').replace(/['’ʹ`".,]/g, '').replace(/[-‐-―()]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** Pull the type word off: { stem, type } (type null when there is none). */
function split(n) {
  for (const [type, re] of TYPE_WORDS) {
    if (re.test(n)) { return { type, stem: n.replace(re, ' ').replace(/\bthe\b/g, ' ').replace(/\s+/g, ' ').trim() }; }
  }
  return { type: null, stem: n };
}

const groupOf = new Map(SUBJECTS.map(([id, g]) => [id, g]));
const keys = new Map();                       // normalised answer -> [subject ids]
function add(key, id) {
  if (!key) { return; }
  const ids = keys.get(key) || [];
  if (!ids.includes(id)) { ids.push(id); }
  keys.set(key, ids);
}
// Russian spelt in Latin letters: tomskaya, bashkortostan
const LATIN = Object.fromEntries('а a,б b,в v,г g,д d,е e,ж zh,з z,и i,й y,к k,л l,м m,н n,о o,п p,р r,с s,т t,у u,ф f,х kh,ц ts,ч ch,ш sh,щ shch,ъ ,ы y,ь ,э e,ю yu,я ya'
  .split(',').map((p) => p.split(' ')));
const latin = (s) => s.replace(/[а-я]/g, (c) => LATIN[c]);

for (const [id, , ru, en, more] of SUBJECTS) {
  for (const name of [ru, en, ...more.split(',')]) {
    const n = norm(name);
    for (const k of [n, split(n).stem]) { add(k, id); add(latin(k), id); }
  }
}
// The bare name goes to the better-known holder first.
keys.set('moscow', ['MOS', 'MOW']);

/** Every subject the text could mean, best first. `loose` forgives a wrong type word and small typos. */
export function match(text, loose = false) {
  const n = norm(text);
  if (n.length < 2) { return []; }
  const { type, stem } = split(n);
  const hits = keys.get(stem) || [];
  if (type) {
    const right = hits.filter((id) => groupOf.get(id) === type);
    if (right.length) { return right; }
  }
  if (keys.has(n)) { return keys.get(n); }
  if (!loose) { return []; }
  if (hits.length) { return hits; }
  return near(stem);
}

/** Could more typing turn this into a different subject? (Саха -> Сахалин) */
export function mayGrow(text) {
  const n = norm(text), mine = keys.get(n) || [];
  for (const [k, ids] of keys) {
    if (k.length > n.length && k.startsWith(n) && ids.some((id) => !mine.includes(id))) { return true; }
  }
  return mine.length > 1;                     // Altai: a type word may follow
}

/** The one subject within a typo or two, or nothing. */
function near(s) {
  const max = s.length >= 10 ? 2 : s.length >= 6 ? 1 : 0;
  if (!max) { return []; }
  let best = max + 1, ids = new Set();
  for (const [k, v] of keys) {
    if (Math.abs(k.length - s.length) > max) { continue; }
    const d = distance(s, k);
    if (d < best) { best = d; ids = new Set(v); } else if (d === best) { v.forEach((id) => ids.add(id)); }
  }
  return best <= max && ids.size === 1 ? [...ids] : [];
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}
