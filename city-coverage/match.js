/** Turns what someone typed into a city. */

const LETTERS = { 'ß': 'ss', 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ð': 'd', 'ı': 'i', 'æ': 'ae', 'œ': 'oe', 'þ': 'th', 'ə': 'a', 'ħ': 'h', 'ŋ': 'ng' };
const WORDS = { st: 'saint', ste: 'sainte', mt: 'mount', ft: 'fort' };

/** What people call a city when its full name is longer or the map uses the local one. */
const ALSO = {
  newyorkcity: ['newyork', 'nyc', 'brooklyn', 'queens', 'manhattan', 'thebronx', 'bronx', 'statenisland'], losangeles: ['la'],
  kolkata: ['calcutta'], frankfurtammain: ['frankfurt'], rostovondon: ['rostov'], hochiminhcity: ['saigon'], newcastleupontyne: ['newcastle'],
  washington: ['washingtondc', 'dc'], mexicocity: ['cdmx'], chittagong: ['chattogram'], acoruna: ['corunna', 'lacoruna'], stokeontrent: ['stoke'],
};

/** One spelling for all the ways to write a name: no case, accents, spaces or punctuation; "St." is "Saint". */
export function norm(s) {
  return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[ßłøđðıæœþəħŋ]/g, (c) => LETTERS[c])
    .replace(/['’‘ʹ`".]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => WORDS[w] || w).join('');
}

const SHORT = { usa: 'US', us: 'US', america: 'US', uk: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', britain: 'GB', uae: 'AE', holland: 'NL', drc: 'CD', korea: 'KR', burma: 'MM', turkey: 'TR', czechrepublic: 'CZ', ivorycoast: 'CI' };

export class Finder {
  /** `cities`: { name[], pop[], reg[] }, `regions`: [[country code, name]], `countries`: { code: name } */
  constructor(cities, regions, countries) {
    this.c = cities; this.regions = regions; this.countries = countries;
    this.keys = cities.name.map(norm);
    this.by = new Map();
    this.keys.forEach((k, i) => { const l = this.by.get(k); if (l) { l.push(i); } else { this.by.set(k, [i]); } });
    for (const [k, more] of Object.entries(ALSO)) {
      const top = (this.by.get(k) || [])[0];
      if (top === undefined) { continue; }
      for (const m of more) { this.by.set(m, [...(this.by.get(m) || []), top].sort((a, b) => a - b)); }
    }
    this.other = ''; this.starts = [];
  }

  /** Other spellings and languages, one line of |key|key| per city; they come after the page is up. */
  addOthers(text) {
    this.other = text;
    let at = 0;
    while (at !== -1 && at < text.length) { this.starts.push(at); at = text.indexOf('\n', at) + 1 || -1; }
  }

  _others(key) {
    const out = [], want = `|${key}|`;
    for (let at = this.other.indexOf(want); at !== -1; at = this.other.indexOf(want, at + 1)) {
      let lo = 0, hi = this.starts.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.starts[m] <= at) { lo = m; } else { hi = m - 1; } }
      out.push(lo);
    }
    return out;
  }

  /** Every city called that: those listed under the name first, then those that have it as another name, each biggest first. */
  named(key) { return key ? [...new Set([...(this.by.get(key) || []), ...this._others(key)])] : []; }

  /** Is city `i` in the place `q` (a normalised state or country name, or its code)? */
  _in(i, q) {
    const [cc, reg, code] = this.regions[this.c.reg[i]];
    return norm(reg) === q || norm(this.countries[cc]) === q || cc.toLowerCase() === q || SHORT[q] === cc || (code && code.toLowerCase() === q)
      || (q.length > 3 && norm(reg).startsWith(q));
  }

  /** { ids, guess }: cities the text could mean, best first; `guess` when only a typo away. Takes "Springfield, Ohio". */
  find(text, allowed) {
    const cut = text.indexOf(','), key = norm(cut < 0 ? text : text.slice(0, cut)), where = cut < 0 ? '' : norm(text.slice(cut + 1));
    if (key.length < 2 && !this.by.has(key)) { return { ids: [], away: [], guess: false }; }
    let ids = this.named(key);
    if (!ids.length && cut >= 0) { ids = this.named(norm(text)); }
    if (where) { ids = ids.filter((i) => this._in(i, where)); }
    const here = ids.filter(allowed);
    if (here.length || ids.length || where) { return { ids: here, away: ids, guess: false }; }
    const near = this._near(key, allowed);
    return { ids: near < 0 ? [] : [near], away: [], guess: near >= 0 };
  }

  _near(s, allowed) {
    const max = s.length >= 9 ? 2 : s.length >= 5 ? 1 : 0;
    if (!max) { return -1; }
    let best = max + 1, who = -1;
    for (let i = 0; i < this.keys.length; i++) {      // biggest first, so the first at a distance is the biggest
      const k = this.keys[i];
      if (Math.abs(k.length - s.length) >= best || !allowed(i)) { continue; }
      const d = distance(s, k, best);
      if (d < best) { best = d; who = i; if (d === 1) { break; } }
    }
    return who;
  }
}

/** Letters to add, drop, change or swap to get from a to b; gives up at `stop`. */
function distance(a, b, stop) {
  let before = null, row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (before && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) { v = Math.min(v, before[j - 2] + 1); }
      next[j] = v; low = Math.min(low, v);
    }
    if (low >= stop) { return stop; }
    before = row; row = next;
  }
  return row[b.length];
}
