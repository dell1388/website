import { SUBJECTS } from './subjects.js';
import { VIEWBOX, PATHS } from './map.js';
import { match, mayGrow, norm } from './match.js';

const GROUPS = [
  ['r', 'Республики', 'republics'],
  ['k', 'Края', 'krais'],
  ['o', 'Области', 'oblasts'],
  ['c', 'Города федерального значения', 'federal cities'],
  ['a', 'Автономная область', 'autonomous oblast'],
  ['d', 'Автономные округа', 'autonomous okrugs'],
];
const WEST = '0 75 345 345';                  // the crowded half of the map
const KEY = 'russian.subjects';
const TOTAL = SUBJECTS.length;

const $ = (id) => document.getElementById(id);
const box = $('box'), say = $('say'), svgNS = 'http://www.w3.org/2000/svg';
const byId = new Map(SUBJECTS.map(([id, g, ru, en]) => [id, { id, g, ru, en }]));

let state = read() || { got: [], ms: 0, over: false };
let last = 0, waiting = 0, sure = 0;

/* ---------------------------------------------------------------- storage */
function read() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (!s || !Array.isArray(s.got)) { return null; }
    return { got: [...new Set(s.got)].filter((id) => byId.has(id)), ms: +s.ms || 0, over: !!s.over };
  } catch (e) { return null; }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }

/* ---------------------------------------------------------------- drawing */
const svg = document.createElementNS(svgNS, 'svg');
svg.setAttribute('viewBox', VIEWBOX);
svg.setAttribute('role', 'img');
svg.setAttribute('aria-label', 'Map of Russia. Subjects you have named are coloured in.');
const shapes = new Map(), cells = new Map(), tallies = new Map();
for (const [id, d] of Object.entries(PATHS)) {
  const p = document.createElementNS(svgNS, 'path');
  p.setAttribute('d', d);
  p.addEventListener('click', () => { if (p.classList.length) { tell(byId.get(id)); } });
  shapes.set(id, p);
  svg.append(p);
}
// small ones last, so their neighbours never cover their outline
for (const id of ['AD', 'IN', 'SE', 'MOS', 'SPE', 'YEV']) { svg.append(shapes.get(id)); }
$('map').append(svg);

for (const [g, ru, en] of GROUPS) {
  const all = SUBJECTS.filter((s) => s[1] === g).sort((a, b) => a[2].localeCompare(b[2], 'ru'));
  const sec = document.createElement('section');
  sec.className = 'group';
  const h = document.createElement('h2'), small = document.createElement('small'), ol = document.createElement('ol');
  h.lang = 'ru'; h.append(ru, ' ', small); small.lang = 'en';
  tallies.set(g, { el: small, en, n: all.length });
  for (const [id] of all) { const li = document.createElement('li'); cells.set(id, li); ol.append(li); }
  sec.append(h, ol);
  $('groups').append(sec);
}

function mark(id, cls) {
  const s = byId.get(id), li = cells.get(id), small = document.createElement('small');
  li.className = cls; li.lang = 'ru';
  small.lang = 'en'; small.textContent = s.en;
  li.replaceChildren(s.ru, small);
  shapes.get(id).setAttribute('class', cls);
}

function render() {
  for (const id of byId.keys()) {
    if (state.got.includes(id)) { mark(id, 'got'); }
    else if (state.over) { mark(id, 'missed'); }
    else {
      const li = cells.get(id);
      li.className = ''; li.replaceChildren(); li.setAttribute('aria-label', 'not named yet');
      shapes.get(id).removeAttribute('class');
    }
    if (state.got.includes(id) || state.over) { cells.get(id).removeAttribute('aria-label'); }
  }
  counts();
  box.disabled = state.over;
  $('quit').hidden = state.over;
}

function counts() {
  $('count').textContent = `${state.got.length}/${TOTAL}`;
  for (const [g, t] of tallies) {
    t.el.textContent = `${t.en}, ${state.got.filter((id) => byId.get(id).g === g).length}/${t.n}`;
  }
  const s = Math.floor(state.ms / 1000), h = Math.floor(s / 3600), two = (n) => String(n).padStart(2, '0');
  $('clock').textContent = h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

function line(...parts) { say.replaceChildren(...parts); }
function bold(t, lang) { const b = document.createElement('b'); b.textContent = t; if (lang) { b.lang = lang; } return b; }
function tell(s) { line(bold(s.ru, 'ru'), ` · ${s.en}`); }

/* ---------------------------------------------------------------- playing */
function accept(ids) {
  const id = ids.find((i) => !state.got.includes(i));
  box.value = '';
  if (!id) { line('Already named: ', bold(byId.get(ids[0]).ru, 'ru')); return; }
  state.got.push(id);
  mark(id, 'got');
  const p = shapes.get(id);
  p.classList.add('now');
  setTimeout(() => p.classList.remove('now'), 1200);
  tell(byId.get(id));
  if (state.got.length === TOTAL) { finish(); }
  counts();
  save();
}

function finish() {
  state.over = true;
  render(); save();
  if (state.got.length === TOTAL) { line(bold('Все 83!', 'ru'), ` You named every one in ${$('clock').textContent}.`); }
  else { line(`You named ${state.got.length} of ${TOTAL}. The rest are in red.`); }
}

box.addEventListener('input', () => {
  clearTimeout(waiting);
  if (!last && box.value.trim()) { last = performance.now(); }
  if (!match(box.value).length) { return; }
  // take it once the typing pauses; wait longer where the name could still grow
  waiting = setTimeout(() => { const ids = match(box.value); if (ids.length) { accept(ids); } }, mayGrow(box.value) ? 1500 : 450);
});

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(waiting);
  if (state.over || !norm(box.value)) { return; }
  const ids = match(box.value, true);
  if (ids.length) { accept(ids); return; }
  line('Not one of the 83: ', bold(box.value.trim()));
  box.classList.remove('no');
  void box.offsetWidth;                       // restart the shake
  box.classList.add('no');
  box.select();
});
box.addEventListener('animationend', () => box.classList.remove('no'));

$('quit').addEventListener('click', () => { if (ask($('quit'), 'Show the answers?')) { finish(); } });
$('again').addEventListener('click', () => {
  if (state.got.length && !state.over && !ask($('again'), 'Clear your progress?')) { return; }
  state = { got: [], ms: 0, over: false };
  last = 0;
  save(); render(); line();
  box.value = ''; box.focus();
});

/** First tap turns the button into a question, a second within 4 s means yes. */
function ask(btn, q) {
  if (btn.dataset.label) { clearTimeout(sure); reset(btn); return true; }
  btn.dataset.label = btn.textContent;
  btn.textContent = q;
  sure = setTimeout(() => reset(btn), 4000);
  return false;
}
function reset(btn) { if (btn.dataset.label) { btn.textContent = btn.dataset.label; delete btn.dataset.label; } }

$('zoom').addEventListener('click', () => {
  const west = svg.getAttribute('viewBox') === VIEWBOX;
  svg.setAttribute('viewBox', west ? WEST : VIEWBOX);
  $('zoom').textContent = west ? 'Show all of Russia' : 'Zoom to the west';
  $('zoom').setAttribute('aria-pressed', String(west));
});

// The clock starts with the first letter and stands still while the page is hidden.
setInterval(() => {
  if (!last || state.over) { return; }
  const now = performance.now();
  if (!document.hidden) { state.ms += Math.min(now - last, 1500); }
  last = now;
  counts();
}, 500);
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); } });

render();
if (state.over) { line(state.got.length === TOTAL ? 'Finished. ' : '', `${state.got.length} of ${TOTAL} named.`); }
if (matchMedia('(hover: hover)').matches) { box.focus(); }
