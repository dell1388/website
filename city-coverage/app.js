import { Region } from './core.js?v=1';
import { Finder } from './match.js?v=2';
import { WorldMap, px, py } from './map.js?v=3';

const $ = (id) => document.getElementById(id);
const box = $('box'), say = $('say'), size = $('size'), own = $('own'), list = $('list');
const REGIONS = {
  world: { name: 'World', of: 'the world', hold: 1e7, home: { x0: 0, x1: 1, y0: py(80), y1: py(-57), wrap: true } },
  europe: { name: 'Europe', of: 'Europe', hold: 2.5e6, home: { x0: px(-25.5), x1: px(52.5), y0: py(71.8), y1: py(33.6), wrap: false } },
};
const KEY = 'citycoverage.';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let cities, countries, places, finder, map;
let where = 'world', R = null, G = null;        // the region in play and its game
const made = {};
let tab = 'mine', last = 0, sure = 0, tipOff = 0;

/* ---------------------------------------------------------------- data */
async function open(file) {
  const r = await fetch(`data/${file}`);
  if (!r.ok) { throw new Error(`${file}: ${r.status}`); }
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip')));
}

async function start() {
  if (!('DecompressionStream' in window)) { throw new Error('old browser'); }
  const [d, land] = await Promise.all([open('cities.bin?v=1').then((r) => r.json()), open('land.bin?v=1').then((r) => r.json())]);
  countries = d.countries; places = d.regions;
  cities = { name: d.names.split('\n'), pop: d.pop, lat: d.lat.map((v) => v / 1000), lon: d.lon.map((v) => v / 1000), reg: d.reg, eu: d.eu };
  cities.key = d.lat.map((v, i) => `${v},${d.lon[i]}`);
  cities.at = new Map(cities.key.map((k, i) => [k, i]));
  finder = new Finder(cities, places, countries);
  map = new WorldMap($('map'), cities, land);
  map.onTap = tip;
  window.coverage = { map, get game() { return G; }, get region() { return R; }, cities };      // for looking around in the console
  let first = 'world';
  try { first = localStorage.getItem(`${KEY}region`) || first; } catch (e) { /* private mode */ }
  enter(REGIONS[first] ? first : 'world');
  box.disabled = G.over;
  if (matchMedia('(hover: hover)').matches) { box.focus(); }
  finder.addOthers(await (await open('aliases.bin?v=1')).text());
}

/* ---------------------------------------------------------------- the game */
function enter(name) {
  where = name;
  try { localStorage.setItem(`${KEY}region`, name); } catch (e) { /* private mode */ }
  if (!made[name]) {
    const ids = [];
    for (let i = 0; i < cities.pop.length; i++) { if (name === 'world' || cities.eu[i] === '1') { ids.push(i); } }
    made[name] = new Region(cities, ids);
  }
  R = made[name];
  G = load() || fresh(REGIONS[name].hold);
  document.querySelectorAll('[data-region]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.region === name)));
  map.region([...R.ids], REGIONS[name].home);
  last = 0;
  recount(); paint();
  hint();
}

const fresh = (hold) => ({ hold, typed: [], turns: [], ms: 0, over: false, lit: new Uint8Array(0), people: 0, cities: 0, rows: [] });

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY + where));
    if (!s || !Array.isArray(s.typed)) { return null; }
    const g = fresh(Math.max(1, +s.hold || REGIONS[where].hold));
    for (const t of s.typed) {                         // one guess: the cities it named (older games kept one city, not a list)
      const ids = [...new Set([t].flat().map((k) => cities.at.get(k)))].filter((i) => i !== undefined && R.at.has(i) && !g.typed.includes(i));
      if (ids.length) { g.typed.push(...ids); g.turns.push(ids.length); }
    }
    g.ms = +s.ms || 0; g.over = !!s.over;
    return g;
  } catch (e) { return null; }
}
/** The cities typed, guess by guess. */
function guesses() { let at = 0; return G.turns.map((n) => G.typed.slice(at, at += n)); }
function save() {
  try { localStorage.setItem(KEY + where, JSON.stringify({ hold: G.hold, typed: guesses().map((g) => g.map((i) => cities.key[i])), ms: Math.round(G.ms), over: G.over })); } catch (e) { /* private mode */ }
}

/** Count one city's circle in. Returns { id, km, people, count, added, full, fresh: [[id, km]] }. */
function cover(id) {
  const c = R.circle(R.at.get(id), G.hold), news = [];
  for (let k = 0; k < c.count; k++) {
    const j = c.who[k];
    if (!G.lit[j]) { G.lit[j] = 1; G.people += R.pop[j]; G.cities++; news.push([R.ids[j], c.far[k] / 1000]); }
  }
  const row = { id, km: c.km, people: c.people, count: c.count, added: news.length, full: c.full, news };
  G.rows.push(row);
  return row;
}

/** Work everything out again from the cities typed: after another threshold, an undo or a reload. */
function recount() {
  G.lit = new Uint8Array(R.n); G.people = 0; G.cities = 0; G.rows = [];
  const lit = [];
  for (const id of G.typed) { for (const [i] of cover(id).news) { lit.push(i); } }
  G.rows.forEach((r) => { r.news = null; });
  map.over = G.over;
  map.circles(G.rows, lit, G.turns.at(-1));
}

/** One guess: a circle for every city it named. */
function add(ids, note) {
  G.typed.push(...ids); G.turns.push(ids.length);
  const before = [G.people, G.cities], rows = ids.map(cover), r = rows[0], one = ids.length === 1;
  map.add(rows.map(({ id, km, news }) => ({ id, km, steps: news })), still());
  rows.forEach((o) => { o.news = null; });
  const out = one ? [note, bold(place(ids[0])), '. '] : [note, bold(cities.name[ids[0]]), `: ${ids.length} cities, a circle for each. `];
  if (!r.full) { out.push(`All of ${REGIONS[where].of} is fewer people than that, so the circle takes in everyone.`); }
  else if (!one) { out.push(`${plural(G.cities - before[1], 'new city', 'new cities')}, ${people(G.people - before[0])} people.`); }
  else if (r.count === 1) { out.push(`It has ${people(r.people)} people, enough alone, so it covers only itself.`); }
  else { out.push(`${people(r.people)} people within ${far(r.km)}: ${plural(r.count, 'city', 'cities')}, ${r.added.toLocaleString('en-US')} new.`); }
  tell(...out);
  if (G.cities === R.n) { finish(); }
  paint(); save();
}

function finish() {
  G.over = true; map.over = true; box.disabled = true; tab = 'missed';
  map.whole(); paint(); save();
  if (G.cities === R.n) { tab = 'mine'; paint(); tell(bold('Every city is lit.'), ` ${plural(G.turns.length, 'guess', 'guesses')} in ${clock()}.`); }
  else { tell('Covered ', bold(share(G.people, R.people)), ` of ${REGIONS[where].of}'s city people with ${plural(G.turns.length, 'guess', 'guesses')}. What you missed is red.`); }
}

/* ---------------------------------------------------------------- typing */
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = box.value.trim();
  if (!text || !R || G.over) { return; }
  const inside = (i) => R.at.has(i), { ids, away, guess } = finder.find(text, inside), go = ids.filter((i) => !G.typed.includes(i));
  if (go.length) {
    if (!last) { last = performance.now(); }
    box.value = '';
    add(go, guess ? `Read “${text}” as ` : '');
    return;
  }
  if (ids.length) { tell('Already on the map: ', bold(ids.length > 1 ? cities.name[ids[0]] : place(ids[0])), '.'); map.look(ids); }
  else if (away.length) { tell(bold(place(away[0])), ` is outside ${REGIONS[where].name}.`); }
  else { tell('No city of 10,000 or more found for ', bold(text), '.'); }
  box.classList.remove('no'); void box.offsetWidth; box.classList.add('no');
  box.select();
});
box.addEventListener('animationend', () => box.classList.remove('no'));

/* ---------------------------------------------------------------- threshold */
function pick(n) {
  G.hold = n;
  recount(); paint(); save(); hint();
}
size.addEventListener('change', () => {
  if (size.value === 'other') { own.hidden = false; own.value = G.hold.toLocaleString('en-US'); own.focus(); own.select(); return; }
  own.hidden = true; pick(+size.value); back();
});
own.addEventListener('change', () => {
  const m = own.value.toLowerCase().replace(/[,\s_]/g, '').match(/^(\d+(?:\.\d+)?)(k|m|b|thousand|million|billion)?/);
  const n = m ? Math.round(+m[1] * ({ k: 1e3, t: 1e3, m: 1e6, b: 1e9 }[(m[2] || '')[0]] || 1)) : 0;
  if (n >= 1) { pick(Math.min(n, 1e10)); } else { showHold(); }
});
own.addEventListener('keydown', (e) => { if (e.key === 'Enter') { own.blur(); back(); } });
function showHold() {
  const known = [...size.options].some((o) => +o.value === G.hold);
  size.value = known ? String(G.hold) : 'other';
  own.hidden = known;
  own.value = G.hold.toLocaleString('en-US');
}

/* ---------------------------------------------------------------- buttons */
document.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => { if (R && b.dataset.region !== where) { save(); map.finish(); enter(b.dataset.region); back(); } }));
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; paint(); }));
$('undo').addEventListener('click', () => { const n = G.turns.pop(); if (!n) { return; } const ids = G.typed.splice(-n); recount(); paint(); save(); tell('Took back ', bold(n > 1 ? `${cities.name[ids[0]]} and ${plural(n - 1, 'namesake', 'namesakes')}` : place(ids[0])), '.'); back(); });
$('dots').addEventListener('click', () => {
  map.showDark = !map.showDark; map.redraw();
  $('dots').textContent = map.showDark ? 'Hide unlit' : 'Show unlit';
});
$('quit').addEventListener('click', () => { if (ask($('quit'), 'Show the answers?')) { map.finish(); finish(); } });
$('again').addEventListener('click', () => {
  if (G.typed.length && !G.over && !ask($('again'), 'Clear the map?')) { return; }
  G = fresh(G.hold); last = 0; if (tab === 'missed') { tab = 'mine'; }
  recount(); map.whole(); paint(); save(); hint(); box.value = ''; back();
});
$('in').addEventListener('click', () => map.zoom(1.8));
$('out').addEventListener('click', () => map.zoom(1 / 1.8));
$('all').addEventListener('click', () => map.whole());
$('more').addEventListener('click', () => {
  if (!matchMedia('(max-width: 820px)').matches) { return; }
  const open = document.querySelector('.play').classList.toggle('open');
  $('more').setAttribute('aria-expanded', String(open));
});
list.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) { return; }
  document.querySelector('.play').classList.remove('open'); $('more').setAttribute('aria-expanded', 'false');
  const go = () => {
    if (b.dataset.city) { map.look([+b.dataset.city]); tip(+b.dataset.city); }
    if (b.dataset.land) { map.look([...R.ids].filter((i) => places[cities.reg[i]][0] === b.dataset.land)); }
  };
  requestAnimationFrame(() => requestAnimationFrame(go));      // after the map has its room back
});

/** First press turns the button into a question; a second within 4 s means yes. */
function ask(b, q) {
  if (b.dataset.label) { clearTimeout(sure); calm(b); return true; }
  document.querySelectorAll('[data-label]').forEach(calm);
  b.dataset.label = b.textContent; b.textContent = q;
  clearTimeout(sure); sure = setTimeout(() => calm(b), 4000);
  return false;
}
function calm(b) { if (b.dataset.label) { b.textContent = b.dataset.label; delete b.dataset.label; } }
function back() { if (matchMedia('(hover: hover)').matches && !box.disabled) { box.focus(); } }

/* ---------------------------------------------------------------- words */
function bold(t) { const b = document.createElement('b'); b.textContent = t; return b; }
function tell(...parts) { say.replaceChildren(...parts.filter((p) => p !== undefined && p !== '')); }
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
function people(n) { return n >= 1e9 ? `${(n / 1e9).toFixed(2)} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)} million` : n.toLocaleString('en-US'); }
function far(km) { const r = (v) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('en-US')); return `${r(km / 1.609344)} mi (${r(km)} km)`; }
function share(a, b) { const p = (a / b) * 100; return a === b ? '100%' : p === 0 ? '0%' : p < 0.1 ? '<0.1%' : `${Math.min(99.9, p).toFixed(1)}%`; }
function place(id) {
  const [cc, reg] = places[cities.reg[id]], name = cities.name[id], twin = finder.by.get(finder.keys[id]).length > 1;
  return [name, (twin || cc === 'US') && reg && reg !== name ? reg : '', cc === 'US' && reg ? '' : countries[cc]].filter((s) => s && s !== name).reduce((a, s) => `${a}, ${s}`, name);
}
function clock() {
  const s = Math.floor(G.ms / 1000), h = Math.floor(s / 3600), two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
function hint() {
  if (G.over) { tell(`Finished: ${share(G.people, R.people)} covered with ${plural(G.turns.length, 'guess', 'guesses')}. Start over for a new game.`); return; }
  if (G.hold >= R.people) { tell(`That is more than the ${people(R.people)} people in all of ${REGIONS[where].of}'s cities, so any city covers everything.`); return; }
  tell(G.typed.length ? `Every circle now holds ${people(G.hold)} people.` : `Name any of ${R.n.toLocaleString('en-US')} cities. Its circle grows until ${people(G.hold)} people are inside.`);
}

/* ---------------------------------------------------------------- the panel */
function paint() {
  $('pct').textContent = share(G.people, R.people);
  $('fill').style.width = `${(G.people / R.people) * 100}%`;
  $('people').textContent = people(G.people);
  $('cities').textContent = `${G.cities.toLocaleString('en-US')} / ${R.n.toLocaleString('en-US')} cities`;
  $('clock').textContent = clock();
  $('undo').disabled = !G.typed.length || G.over; $('quit').disabled = G.over;
  box.disabled = G.over; document.querySelector('.go').disabled = G.over;
  showHold();
  if (tab === 'missed' && !G.over) { tab = 'mine'; }
  document.querySelectorAll('[data-tab]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); if (b.dataset.tab === 'missed') { b.hidden = !G.over; } });
  if (tab === 'mine') { mine(); } else if (tab === 'lands') { lands(); } else { missed(); }
}

function item(data, name, right, under, bar) {
  const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('strong'), r = document.createElement('span');
  b.type = 'button'; Object.assign(b.dataset, data); s.textContent = name; r.className = 'r'; r.textContent = right;
  b.append(s, r);
  if (under) { const u = document.createElement('span'); u.textContent = under[0]; const v = document.createElement('span'); v.className = 'r'; v.textContent = under[1]; b.append(u, v); }
  if (bar !== undefined) { const o = document.createElement('span'), i = document.createElement('i'); o.className = 'bar'; i.style.width = `${bar * 100}%`; o.append(i); b.append(o); }
  li.append(b);
  return li;
}
function none(t) { const li = document.createElement('li'); li.className = 'none'; li.textContent = t; return li; }

function mine() {
  list.replaceChildren(...(G.rows.length ? G.rows.map((r) => item({ city: r.id }, place(r.id), r.km ? far(r.km) : 'only itself', [`${people(r.people)} people`, `${r.added.toLocaleString('en-US')} new of ${r.count.toLocaleString('en-US')}`])).reverse() : [none('No circles yet.')]));
}
/** Unfinished countries first, the closest to finished on top; then the finished ones. */
function lands() {
  const by = new Map();
  for (let j = 0; j < R.n; j++) {
    const cc = places[cities.reg[R.ids[j]]][0]; let o = by.get(cc);
    if (!o) { by.set(cc, o = { cc, n: 0, got: 0, all: 0, in: 0 }); }
    o.n++; o.all += R.pop[j]; if (G.lit[j]) { o.got++; o.in += R.pop[j]; }
  }
  const done = (o) => o.got === o.n;
  list.replaceChildren(...[...by.values()].sort((a, b) => done(a) - done(b) || (done(a) ? 0 : b.in / b.all - a.in / a.all) || b.all - a.all).map((o) => item({ land: o.cc }, countries[o.cc], share(o.in, o.all), [`${o.got.toLocaleString('en-US')} of ${plural(o.n, 'city', 'cities')}`, `${people(o.all)}`], o.in / o.all)));
}
function missed() {
  const out = [];
  for (let j = 0; j < R.n && out.length < 50; j++) { if (!G.lit[j]) { out.push(R.ids[j]); } }
  list.replaceChildren(...(out.length ? out.map((i) => item({ city: i }, place(i), people(cities.pop[i]))) : [none('Nothing: every city is lit.')]));
}

/** What a tapped dot is. Only the cities typed show their names while the game is on. */
function tip(id) {
  const t = $('tip');
  clearTimeout(tipOff);
  if (id < 0) { t.hidden = true; return; }
  const lit = G.lit[R.at.get(id)], named = G.typed.includes(id) || G.over;
  t.replaceChildren(...(named ? [bold(place(id)), `: ${cities.pop[id].toLocaleString('en-US')} people`] : [`${lit ? 'Covered' : 'Not covered yet'}: ${cities.pop[id].toLocaleString('en-US')} people, ${countries[places[cities.reg[id]][0]]}`]));
  t.hidden = false;
  tipOff = setTimeout(() => { t.hidden = true; }, 6000);
}

/* ---------------------------------------------------------------- clock: from the first city, still while the page is hidden */
setInterval(() => {
  if (!last || !G || G.over) { return; }
  const now = performance.now();
  if (!document.hidden) { G.ms += Math.min(now - last, 1500); }
  last = now;
  $('clock').textContent = clock();
}, 500);
addEventListener('pagehide', () => { if (G) { save(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && G) { save(); } });

start().catch((e) => {
  console.error(e);
  tell(e.message === 'old browser' ? 'This browser is too old for the map. A newer one will do.' : 'The cities did not load. Reload the page to try again.');
});
