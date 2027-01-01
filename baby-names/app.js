/**
 * Name Nursery - public head-to-head voting, plus Ben/Sarah's private
 * rankers and dashboard. Talks to server/app.py under /baby-names/api.
 *
 * Every name comes from strangers too, so nothing user-supplied ever goes
 * through innerHTML: the h() helper builds elements with textContent.
 */

const API = '/baby-names/api';
const GENDERS = ['girl', 'boy'];
const LABEL = { girl: 'Girls', boy: 'Boys', unisex: 'Unisex' };
const CUTOFF_MIN = 8;      // below this many sorted names, always do a full binary search
const ADMIN = 'ben';       // the server decides; this only hides the tab from everyone else

let me = null;             // 'ben' | 'sarah' | null
let pub = null;            // { names: [...], votes }
let priv = null;           // { names, rankings, public, sync }
let gender = store('bn.gender') || 'girl';
let sessionVotes = 0;

// ---------------------------------------------------------------- helpers

function store(k, v) {
  try {
    if (v === undefined) { return localStorage.getItem(k); }
    localStorage.setItem(k, v);
  } catch (e) { /* storage blocked: no memory, no harm */ }
  return null;
}

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) { continue; }
    if (k.startsWith('on')) { el.addEventListener(k.slice(2), v); }
    else if (k === 'class') { el.className = v; }
    else { el.setAttribute(k, v === true ? '' : v); }
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) { continue; }
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function svg(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v != null) { el.setAttribute(k, v); } }
  for (const kid of kids.flat()) {
    if (kid == null) { continue; }
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

async function api(path, body) {
  const res = await fetch(API + path, body === undefined ? { credentials: 'same-origin' } : {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* non-JSON error page */ }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Tell the server's private action log about something that only happens in the page. Never matters if it fails. */
function report(what, info) {
  fetch(`${API}/event`, {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ what, ...info }),
  }).catch(() => {});
}

const covers = (g, list) => g === list || g === 'unisex';
const isGone = (n, list) => !!(n.removed && n.removed[list]);    // one of us took it off our list
const onOurs = (n, list) => n.status === 'family' && covers(n.gender, list) && !isGone(n, list);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const shuffle2 = (a, b) => (Math.random() < 0.5 ? [a, b] : [b, a]);
const pts = (n, g) => n.scores[g];   // public { r, w, l }; a unisex name has one per list
const games = (p) => p.w + p.l;

function genderTag(g) { return h('span', { class: `tag ${g}` }, g === 'unisex' ? 'UNISEX' : g.toUpperCase()); }

function metaLine(n) {
  const bits = [n.origin, n.meaning && `“${n.meaning}”`].filter(Boolean);
  return bits.length ? bits.join(' · ') : '';
}

function genderSeg(onChange) {
  const btns = GENDERS.map((g) => h('button', {
    type: 'button',
    onclick: () => {
      if (g !== gender) { report('switch_list', { list: g, page: route() }); }
      gender = g; store('bn.gender', g); mark(); onChange();
    },
  }, LABEL[g]));
  // Not every page rebuilds this toggle when the list changes, so it marks itself.
  const mark = () => btns.forEach((b, i) => {
    b.classList.toggle('on', GENDERS[i] === gender);
    b.setAttribute('aria-pressed', String(GENDERS[i] === gender));
  });
  mark();
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Which list' }, btns);
}

function panel(title, ...kids) {
  return h('section', { class: 'panel' }, title ? h('h2', {}, title) : null, ...kids);
}

function setView(...nodes) {
  const view = document.getElementById('view');
  view.replaceChildren(...nodes);
}

// ---------------------------------------------------------------- data

async function loadPublic() { pub = await api('/names'); }
async function loadPrivate() { priv = await api('/private/state'); }

function myLists(user = me) { return priv.rankings[user]; }

/** Take in the server's copy of my list and of the names removed from it (by either of us). */
function takeList(g, r) {
  myLists()[g].sorted = r.list.sorted;
  for (const n of r.removed ? priv.names : []) {
    const { [g]: _, ...marks } = n.removed || {};
    if (r.removed[n.name]) { marks[g] = r.removed[n.name]; }
    n.removed = marks;
  }
}

/** Score 0-100 for one person's view of a name in one list (null = unranked). */
function scorer(user, g) {
  const S = priv.rankings[user][g].sorted;
  const pos = new Map(S.map((nm, i) => [nm, i]));
  return (nm) => {
    const i = pos.get(nm);
    if (i === undefined) { return null; }
    return { score: S.length > 1 ? 100 * (1 - i / (S.length - 1)) : 100, rank: i + 1 };
  };
}

function publicRanks(g, names) {
  const pool = names.filter((n) => covers(n.gender, g)).map((n) => ({ name: n.name, ...pts(n, g) }))
    .sort((a, b) => b.r - a.r || games(b) - games(a));
  const m = new Map();
  pool.forEach((p, i) => m.set(p.name, { rank: i + 1, of: pool.length, games: games(p) }));
  return m;
}

// ---------------------------------------------------------------- nav

const ROUTES = {
  vote: { label: 'Vote', view: viewVote },
  top: { label: 'Leaderboard', view: viewTop },
  add: { label: 'Add a name', view: viewAdd },
  login: { label: 'Log in', view: viewLogin, hideWhenIn: true },
  rank: { label: 'Rank', view: viewRank, private: true },
  list: { label: 'My list', view: viewList, private: true },
  dash: { label: 'Dashboard', view: viewDash, private: true },
  names: { label: 'Names', view: viewNames, private: true },
  admin: { label: 'Admin', view: viewAdmin, private: true, admin: true },
};
let wanted = null;         // the private page they asked for before logging in

function route() { return (location.hash.replace(/^#\/?/, '') || 'vote').split('?')[0]; }

function renderNav() {
  const cur = route();
  const link = (key) => h('a', {
    href: `#${key}`,
    class: [key === cur ? 'on' : '', ROUTES[key].private ? 'private' : ''].join(' ').trim() || null,
    'aria-current': key === cur ? 'page' : null,
  }, ROUTES[key].label);
  const nav = document.getElementById('nav');
  const kids = ['vote', 'top', 'add'].map(link);
  kids.push(h('span', { class: 'gap' }));
  if (me) {
    kids.push(...['rank', 'list', 'dash', 'names', ...(me === ADMIN ? ['admin'] : [])].map(link));
    kids.push(h('a', { href: '#vote', onclick: logout }, `Log out ${cap(me)}`));
  } else {
    kids.push(link('login'));
  }
  nav.replaceChildren(...kids);
}

async function logout(e) {
  e.preventDefault();
  await api('/logout', {}).catch(() => {});
  me = null;
  priv = null;
  location.hash = '#vote';
  render();
}

async function render() {
  let key = route();
  if (!ROUTES[key]) { key = 'vote'; }
  if (ROUTES[key].private && !me) { wanted = key; location.hash = '#login'; return; }
  if (ROUTES[key].admin && me !== ADMIN) { location.hash = '#rank'; return; }
  if (ROUTES[key].hideWhenIn && me) { location.hash = '#rank'; return; }
  renderNav();
  report('open', { page: key, list: gender });
  try {
    if (ROUTES[key].private && !priv) { await loadPrivate(); }
    await ROUTES[key].view();
  } catch (e) {
    if (e.status === 401) { me = null; priv = null; wanted = key; location.hash = '#login'; return; }
    if ([404, 502, 503, 504].includes(e.status) && !me) {
      setView(panel('Opening soon', h('p', {}, 'The name picker is still being set up. Check back soon!')));
      return;
    }
    setView(panel('Something went wrong', h('p', { class: 'err' }, e.message),
      h('p', {}, h('button', { class: 'btn', onclick: () => render() }, 'Try again'))));
  }
  const foot = document.getElementById('foot');
  foot.textContent = priv && priv.sync && priv.sync.error
    ? `Saving to GitHub is failing: ${priv.sync.error}` : '';
}

// ---------------------------------------------------------------- public: vote

// The server draws the matchups and takes each answer once, by its id: this page only
// says "a" or "b". Nothing changed here can pick the names or make a vote count twice.
const queue = { girl: [], boy: [] };   // open questions, the one on screen first
const EMPTY = 'Not enough names yet.';
const done = new Set();                // ids answered or skipped here

function take(r) {
  queue[r.list] = r.pairs.filter((q) => !done.has(q.id));
  return r;
}

function cardFace(n, key) {
  return [
    h('span', { class: 'nm' }, n.name),
    h('span', { class: 'meta' }, metaLine(n) || ' '),
    h('span', { class: 'row' }, n.new ? h('span', { class: 'tag new' }, 'NEW') : null, genderTag(n.gender)),
    h('kbd', {}, key)];
}

function card(n, onPick, key) {
  return h('button', { type: 'button', class: 'pick', onclick: onPick }, cardFace(n, key));
}

async function viewVote() {
  const g = gender;
  const flash = h('p', { class: 'flash note' }, ' ');
  const stage = h('div');
  let on = null;             // the question on screen
  const say = (msg, bad) => { flash.textContent = msg; flash.className = bad ? 'flash err' : 'flash note'; };

  // Send an answer or a skip. The next pair is usually here already, so it shows at once.
  const answer = async (path, body) => {
    done.add(body.id);
    queue[g] = queue[g].filter((q) => !done.has(q.id));
    draw();
    try {
      const r = take(await api(path, body));
      if (!on) { draw(r.why || EMPTY); }
    } catch (e) {
      done.delete(body.id);    // whether it still stands is for the server to say
      say(e.message, true);
      if (!on) { load().catch((err) => draw(err.message)); }
    }
  };
  const load = async () => { const r = take(await api('/pairs', { list: g })); draw(r.why || EMPTY); };
  const draw = (none) => {
    if (!stage.isConnected) { return; }    // they have moved on to another page or list
    on = queue[g][0] || null;
    keyHandler = null;
    if (!on) {
      stage.replaceChildren(h('p', { class: none ? '' : 'muted' }, none || 'Next pair…'),
        none ? h('p', {}, h('a', { href: '#add' }, 'Add a name'), ' or ', h('a', { href: '#top' }, 'see the leaderboard'), '.') : '');
      return;
    }
    const { id, a, b } = on;
    const vote = (pick) => {
      if (!settled() || !on || on.id !== id) { return; }
      const [win, lose] = pick === 'a' ? [a, b] : [b, a];
      sessionVotes += 1;
      say(`${win.name} over ${lose.name} · ${sessionVotes} vote${sessionVotes === 1 ? '' : 's'} this visit`);
      answer('/vote', { id, pick });
    };
    stage.replaceChildren(
      h('div', { class: 'versus' },
        card(a, () => vote('a'), '← or 1'),
        h('span', { class: 'vs' }, 'OR'),
        card(b, () => vote('b'), '→ or 2')),
      h('div', { class: 'row spread' },
        h('button', { type: 'button', class: 'btn ghost small',
          onclick: () => { if (on && on.id === id) { answer('/skip', { id }); } } }, 'Skip pair'),
        h('a', { href: '#add', class: 'note' }, 'Missing a name? Add it')));
    keyHandler = (e) => {
      if (e.target.closest('input, select, textarea')) { return; }
      if (e.key === 'ArrowLeft' || e.key === '1') { vote('a'); }
      if (e.key === 'ArrowRight' || e.key === '2') { vote('b'); }
    };
    shown();
  };
  setView(panel(null,
    h('div', { class: 'row spread' },
      h('h2', { style: 'margin:0' }, 'Which name do you like more?'),
      genderSeg(viewVote)),
    h('p', { class: 'note' }, 'Tap one. Every pick feeds the public leaderboard.'),
    stage, flash));
  draw();
  if (!on) { await load(); }
}

let keyHandler = null;
document.addEventListener('keydown', (e) => {
  if (e.repeat) { return; }   // a held key must not answer a run of questions
  if (keyHandler && !e.metaKey && !e.ctrlKey && !e.altKey) { keyHandler(e); }
});

// A fast double-click/tap would answer the next question before it was read.
// Picks are ignored for a moment after a new pair appears.
const SETTLE_MS = 350;
let shownAt = 0;
function settled() { return performance.now() - shownAt >= SETTLE_MS; }
function shown() { shownAt = performance.now(); }

// ---------------------------------------------------------------- public: leaderboard

async function viewTop() {
  keyHandler = null;
  await loadPublic();
  const body = h('div');
  const draw = () => {
    const ranks = publicRanks(gender, pub.names);
    const rows = pub.names.filter((n) => ranks.has(n.name))
      .sort((a, b) => ranks.get(a.name).rank - ranks.get(b.name).rank);
    body.replaceChildren(h('div', { class: 'tbl-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { class: 'num' }, '#'), h('th', {}, 'NAME'),
        h('th', { class: 'num' }, 'SCORE'), h('th', { class: 'num' }, 'WON'), h('th', { class: 'num' }, 'LOST'))),
      h('tbody', {}, rows.map((n) => h('tr', {},
        h('td', { class: 'num' }, ranks.get(n.name).rank),
        h('td', {}, n.name, ' ', n.new ? h('span', { class: 'tag new' }, 'NEW') : null,
          n.gender === 'unisex' ? genderTag('unisex') : null),
        h('td', { class: 'num' }, Math.round(pts(n, gender).r)),
        h('td', { class: 'num' }, pts(n, gender).w),
        h('td', { class: 'num' }, pts(n, gender).l)))))));
  };
  setView(panel(null,
    h('div', { class: 'row spread' }, h('h2', { style: 'margin:0' }, 'Public leaderboard'),
      genderSeg(draw)),
    h('p', { class: 'note' }, `${pub.votes} votes so far. Scores start at 1500 and move with every head-to-head. Unisex names are scored separately for girls and boys.`),
    body));
  draw();
}

// ---------------------------------------------------------------- public: add

async function viewAdd() {
  keyHandler = null;
  const msg = h('p', { class: 'note' }, ' ');
  const name = h('input', { type: 'text', name: 'name', maxlength: '30', autocomplete: 'off', required: true });
  const radios = h('div', { class: 'radios' }, ['girl', 'boy', 'unisex'].map((g) => h('label', {},
    h('input', { type: 'radio', name: 'gender', value: g, checked: g === gender }), LABEL[g].replace(/s$/, ''))));
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    const g = form.querySelector('input[name=gender]:checked').value;
    msg.className = 'note';
    msg.textContent = 'Adding…';
    try {
      const r = await api('/add', { name: name.value, gender: g });
      msg.className = 'ok';
      msg.textContent = r.existed ? `${r.name} is already on the list - thanks!` : `${r.name} added. It's in the voting now.`;
      name.value = '';
      pub = null;
    } catch (err) {
      msg.className = 'err';
      msg.textContent = err.message;
    }
  } },
  h('label', { class: 'f' }, 'Name', name),
  h('div', { class: 'f' }, h('span', { class: 'note' }, 'For a'), radios),
  h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, 'Add name'),
    h('a', { href: '#vote', class: 'note' }, 'Back to voting')),
  msg);
  setView(panel('Suggest a name', h('p', { class: 'note', style: 'margin-bottom:12px' },
    'New names go straight into the public voting.'), form));
  name.focus();
}

// ---------------------------------------------------------------- login

async function viewLogin() {
  keyHandler = null;
  const msg = h('p', { class: 'note' }, ' ');
  const user = h('input', { type: 'text', name: 'username', autocomplete: 'username', autocapitalize: 'none',
    spellcheck: 'false', maxlength: '40', required: true });
  const pass = h('input', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const last = store('bn.user');
  if (last) { user.value = last; }
  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    msg.className = 'note';
    msg.textContent = 'Checking…';
    try {
      const r = await api('/login', { user: user.value.trim().toLowerCase(), password: pass.value });
      me = r.user;
      store('bn.user', me);
      priv = null;
      location.hash = `#${wanted || 'rank'}`;
      wanted = null;
    } catch (err) {
      msg.className = 'err';
      msg.textContent = err.message;
      pass.select();
    }
  } },
  h('label', { class: 'f' }, 'Username', user),
  h('label', { class: 'f' }, 'Password', pass),
  h('div', {}, h('button', { class: 'btn', type: 'submit' }, 'Log in')),
  msg);
  setView(panel('Family log in', h('p', { class: 'note', style: 'margin-bottom:12px' },
    'Family only.'), form));
  (last ? pass : user).focus();
}

// ---------------------------------------------------------------- private: ranker

/**
 * Binary insertion by head-to-head picks, for several names at once. Placing
 * one name takes about seven picks; asked back to back, that name (and the
 * middle of the list) would be on screen every time. So POOL names are placed
 * side by side and each question goes to one that hasn't been seen lately,
 * against a name near the middle of its range that hasn't either.
 *
 * With enough sorted names, a name's first pick is against roughly the
 * bottom-quartile mark: losing it puts the name in the middle of the bottom
 * quartile with no more questions.
 *
 * A name in progress is { name, above, below, comps, bottom? }: it belongs
 * somewhere after `above` and before `below` (null = end of the list). Those
 * are names, not positions, so they stay right while other names are placed.
 * `bottom` means it lost that first pick.
 */
const POOL = 10;           // names being placed side by side
const REST = 6;            // pairs a name sits out after being shown, where possible

const lastShown = new Map();   // name -> number of the pair it was last shown in
let tick = 0;
const age = (nm) => (lastShown.has(nm) ? tick - lastShown.get(nm) : Infinity);
const pickAny = (items) => items[Math.floor(Math.random() * items.length)];

function rangeOf(c, S) {   // where c can still go, as insert positions lo..hi; null = bounds no longer fit
  const lo = c.above == null ? 0 : S.indexOf(c.above) + 1;
  const hi = c.below == null ? S.length : S.indexOf(c.below);
  if ((c.above != null && lo === 0) || hi < lo) { return null; }
  return { lo, hi };
}

/** Insert position in the middle of the bottom quartile (same as low_spot in app.py). */
const lowSpot = (n) => Math.max(0, Math.min(n, Math.floor(0.875 * (n + 1))));

/** The insert position where c goes, or null if it needs more picks. */
function spotFor(c, S) {
  const { lo, hi } = rangeOf(c, S);
  if (c.bottom) { return Math.max(lo, Math.min(hi, lowSpot(S.length))); }
  return lo >= hi ? lo : null;
}

const asksCut = (c, S) => c.comps === 0 && S.length >= CUTOFF_MIN;

function picksLeft(c, S) {
  const { lo, hi } = rangeOf(c, S);
  return Math.ceil(Math.log2(hi - lo + 1));
}

/** The least recently shown name that is a fair next question for c. */
function rivalFor(c, S) {
  let { lo, hi } = rangeOf(c, S);
  if (asksCut(c, S)) {
    const cut = Math.min(S.length - 1, Math.ceil(0.75 * (S.length + 1)) - 1);
    const w = Math.max(2, Math.round(S.length * 0.05));
    lo = Math.max(1, cut - w);
    hi = Math.min(S.length, cut + w + 1);
  } else {
    const n = hi - lo;
    const q = Math.floor(n / 4);
    if (n < 3) { lo = (lo + hi) >> 1; hi = lo + 1; } else { lo += q; hi -= q; }
  }
  const range = S.slice(lo, hi);
  const oldest = Math.max(...range.map(age));
  return pickAny(range.filter((nm) => age(nm) === oldest));
}

/** Next question: { name, rival, cut }. `draining` = nobody is waiting to join. */
function nextQuestion(active, S, draining) {
  const all = active.map((c) => ({ c, name: c.name, rival: rivalFor(c, S) }));
  const rested = (o) => Math.min(age(o.name), age(o.rival));
  let ok = all.filter((o) => rested(o) > REST);
  if (!ok.length) {
    const best = Math.max(...all.map(rested));
    ok = all.filter((o) => rested(o) === best);
  }
  if (draining) {   // even them out, so the last name isn't left to finish alone
    const most = Math.max(...ok.map((o) => picksLeft(o.c, S)));
    ok = ok.filter((o) => picksLeft(o.c, S) === most);
  }
  const { c, name, rival } = pickAny(ok);
  tick += 1;
  lastShown.set(name, tick);
  lastShown.set(rival, tick);
  return { name, rival, cut: asksCut(c, S) };
}

function answered(c, { rival, cut }, wins) {
  const next = { ...c, comps: c.comps + 1 };
  if (wins) { next.below = rival; } else { next.above = rival; }
  if (!wins && cut) { next.bottom = true; }
  return next;
}

function queueFor(g) {
  const placed = new Set(myLists()[g].sorted);
  return priv.names.filter((n) => onOurs(n, g) && !placed.has(n.name));
}

/** Drop names that can't be placed any more, restart ones whose bounds moved, top up at random. */
function refill(active, queue, S) {
  const waiting = new Set(queue.map((n) => n.name));
  const kept = active.filter((c) => waiting.delete(c.name))
    .map((c) => (rangeOf(c, S) ? c : fresh(c.name)));
  const pool = [...waiting];
  while (kept.length < POOL && pool.length) {
    kept.push(fresh(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]));
  }
  return { active: kept, draining: !pool.length };
}

function fresh(name) { return { name, above: null, below: null, comps: 0 }; }

// Names in progress are kept on this device, so closing the page loses no picks.
const progressKey = (user, g) => `bn.progress.${user}.${g}`;

function loadProgress(user, g) {
  try {
    const str = (v) => v == null || typeof v === 'string';
    return JSON.parse(store(progressKey(user, g)) || '[]')
      .filter((c) => c && typeof c.name === 'string' && str(c.above) && str(c.below) && Number.isInteger(c.comps));
  } catch (e) { return []; }
}

/**
 * A name was removed from our list: its own picks are set aside, and names in
 * progress that were measured against it go by its neighbour instead, so they
 * keep their picks. `S` is the sorted list from before.
 */
function dropFromRanker(g, nm, S) {
  const i = S.indexOf(nm);
  const [up, down] = [S[i - 1] ?? null, i < 0 ? null : S[i + 1] ?? null];
  const mend = (c) => ({ ...c, above: c.above === nm ? up : c.above, below: c.below === nm ? down : c.below });
  const clean = (cs) => cs.filter((c) => c.name !== nm).map(mend);
  const saved = loadProgress(me, g);
  const mine = saved.filter((c) => c.name === nm);
  if (mine.length) { store(`${progressKey(me, g)}.aside.${nm}`, JSON.stringify(mine)); }
  store(progressKey(me, g), JSON.stringify(clean(saved)));
  if (ranking && ranking.user === me && ranking.gender === g) {
    ranking.active = clean(ranking.active);
    ranking.hist = ranking.hist.filter((e) => e.before.name !== nm).map((e) => ({ ...e, before: mend(e.before) }));
    if (ranking.question && [ranking.question.name, ranking.question.rival].includes(nm)) { ranking.question = null; }
  }
}

/** It is back: so are the picks it had. */
function backInRanker(g, nm) {
  const key = `${progressKey(me, g)}.aside.${nm}`;
  let mine = [];
  try { mine = JSON.parse(store(key) || '[]'); localStorage.removeItem(key); } catch (e) { /* then it starts over */ }
  if (!mine.length) { return; }
  store(progressKey(me, g), JSON.stringify([...loadProgress(me, g).filter((c) => c.name !== nm), ...mine]));
  if (ranking && ranking.user === me && ranking.gender === g) {
    ranking.active = [...mine, ...ranking.active.filter((c) => c.name !== nm)];
  }
}

// { user, gender, active, question, hist, note }, survives leaving the page and coming back.
// hist has one entry per pick: { before, question, saved? }, `saved` being the
// number of picks sent to the server if that pick got the name placed.
let ranking = null;

async function viewRank() {
  keyHandler = null;
  if (!ranking || ranking.gender !== gender || ranking.user !== me) {
    ranking = { user: me, gender, active: loadProgress(me, gender), question: null, hist: [], note: '' };
  }
  const R = ranking;
  const list = () => priv.rankings[R.user][R.gender];   // looked up each time: a reload replaces it
  const keep = () => store(progressKey(R.user, R.gender), JSON.stringify(R.active.filter((c) => c.comps)));
  const swap = (c) => { R.active = R.active.map((x) => (x.name === c.name ? c : x)); keep(); };
  let sides = [];
  let busy = false;          // a save is under way: ignore picks until it is done

  // Built once and then filled in, so nothing on the page is torn down between
  // questions or while a name is being saved.
  const stage = h('div');
  const msg = h('p', { class: 'flash note' }, ' ');
  const left = h('p', { style: 'margin-top:8px' });
  const cards = ['← or 1', '→ or 2'].map((key, i) => ({
    key, el: h('button', { type: 'button', class: 'pick', onclick: () => choose(i) }) }));
  const undoBtn = h('button', { type: 'button', class: 'btn small', onclick: () => undo() }, 'Undo');
  const count = h('span', { class: 'note' });
  const ask = h('div', {}, left,
    h('div', { class: 'versus' }, cards[0].el, h('span', { class: 'vs' }, 'OR'), cards[1].el),
    h('div', { class: 'row spread' },
      h('div', { class: 'row' }, undoBtn,
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => skip() }, 'Skip pair')),
      count));
  const show = (...nodes) => { if (stage.firstChild !== nodes[0]) { stage.replaceChildren(...nodes); } };
  const say = (text, err) => { msg.textContent = text || ' '; msg.className = `flash ${err ? 'err' : 'note'}`; };
  setView(panel(null, h('div', { class: 'row spread' },
    h('h2', { style: 'margin:0' }, `${cap(me)}'s ranker`), genderSeg(viewRank)), stage, msg));

  /** Save one finished name. The old pair stays up meanwhile. False = it failed, and that is on screen. */
  const place = async (c, spot) => {
    const S = list().sorted;
    const slow = setTimeout(() => say(`Saving ${c.name}…`), 700);
    busy = true;
    try {
      const r = await api('/private/place', {
        gender: R.gender, name: c.name, position: spot, comparisons: c.comps, after: spot === 0 ? null : S[spot - 1],
      });
      // The server's copy wins: it already includes anything another tab did.
      takeList(R.gender, r);
      R.note = `Saved: ${c.name} → #${r.list.sorted.indexOf(c.name) + 1} of ${r.list.sorted.length}`;
      R.active = R.active.filter((x) => x.name !== c.name);
      const last = R.hist.findLast((e) => e.before.name === c.name);
      if (last) { last.saved = c.comps; }
      keep();
      return true;
    } catch (e) {
      if (e.status === 409) {   // removed from our list meanwhile, on another device
        try { await loadPrivate(); R.note = `${c.name} was removed from our list.`; return true; } catch (err) { /* offer a retry */ }
      }
      // Keep the answers: the same save can be retried without re-ranking.
      say('');
      show(
        h('p', { class: 'err', style: 'margin:14px 0' }, `Couldn't save ${c.name}: ${e.message}`),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onclick: () => next() }, 'Try again'),
          h('button', { type: 'button', class: 'btn ghost', onclick: () => {
            report('rank_restart', { name: c.name, list: R.gender });
            swap(fresh(c.name));
            R.hist = R.hist.filter((x) => x.before.name !== c.name);
            next();
          } }, 'Start this name over')));
      return false;
    } finally {
      clearTimeout(slow);
      busy = false;
    }
  };

  const next = async () => {
    let queue, active, draining;
    for (;;) {
      queue = queueFor(R.gender);
      ({ active, draining } = refill(R.active, queue, list().sorted));
      R.active = active;
      // One at a time: a name placed here can land inside another one's range.
      const ready = active.find((c) => spotFor(c, list().sorted) !== null);
      if (!ready) { break; }
      if (!await place(ready, spotFor(ready, list().sorted))) { return; }
      if (!stage.isConnected) { return; }   // they left the page while it saved
    }

    const S = list().sorted;
    say(R.note);
    if (!active.length) {
      show(
        h('p', { style: 'margin:14px 0' }, `Every ${R.gender} name is placed: ${S.length} sorted.`),
        h('div', { class: 'row' }, h('a', { class: 'btn', href: '#list' }, 'See my list'),
          h('a', { class: 'btn', href: '#names' }, 'Add more names'),
          R.hist.length ? h('button', { type: 'button', class: 'btn ghost', onclick: () => undo() }, 'Undo last pick') : null));
      return;
    }

    // Kept as names, never as objects that a data reload replaces, and with
    // fixed sides, so a re-render doesn't swap them.
    let q = R.question;
    if (!q || !active.some((c) => c.name === q.name) || !S.includes(q.rival)) {
      q = nextQuestion(active, S, draining);
      q.sides = shuffle2(q.name, q.rival);
      R.question = q;
    }
    sides = q.sides;
    const byName = new Map(priv.names.map((n) => [n.name, n]));
    cards.forEach(({ el, key }, i) => el.replaceChildren(...cardFace(byName.get(sides[i]) || { name: sides[i], gender }, key)));
    left.replaceChildren('Which do you like more? ',
      h('span', { class: 'note' }, `${queue.length} name${queue.length === 1 ? '' : 's'} left to place`));
    count.textContent = `${S.length} sorted`;
    undoBtn.disabled = !R.hist.length;
    show(ask);
    shown();
  };

  const asking = () => !busy && stage.firstChild === ask;
  const choose = (i) => {
    if (!asking() || !settled()) { return; }
    const q = R.question;
    const cand = R.active.find((c) => c.name === q.name);
    R.hist.push({ before: cand, question: q });
    report('rank_pick', { winner: sides[i], loser: sides[1 - i], name: q.name, list: R.gender });
    R.question = null;
    swap(answered(cand, q, sides[i] === q.name));
    next();
  };
  const undo = async () => {
    const last = R.hist[R.hist.length - 1];
    if (busy || !last) { return; }
    const { name } = last.before;
    if (last.saved) {   // that pick placed the name, so take it back out of the list first
      busy = true;
      try {
        await api('/private/rerank', { gender: R.gender, name, comparisons: last.saved });
      } catch (e) {
        if (e.status === 409) { R.hist = R.hist.filter((x) => x.before.name !== name); }   // removed from our list meanwhile
        say(`Couldn't undo ${name}: ${e.message}`, true);
        return;
      } finally { busy = false; }
      list().sorted = list().sorted.filter((nm) => nm !== name);
      R.note = `Took back ${name}`;
    }
    R.hist.pop();
    report('rank_undo', { name, other: last.question.rival, list: R.gender });
    R.active = [last.before, ...R.active.filter((c) => c.name !== name)];
    keep();
    R.question = last.question;
    if (stage.isConnected) { next(); }
  };
  const skip = () => {
    if (!asking()) { return; }
    report('rank_skip', { name: R.question.name, other: R.question.rival, list: R.gender });
    R.question = null;
    next();
  };
  keyHandler = (e) => {
    if (e.target.closest('input, select, textarea')) { return; }
    if (e.key === 'ArrowLeft' || e.key === '1') { choose(0); }
    if (e.key === 'ArrowRight' || e.key === '2') { choose(1); }
    if (e.key === 'Backspace' || e.key === 'u') { undo(); }
  };
  await next();
}

// ---------------------------------------------------------------- private: my list

async function viewList() {
  keyHandler = null;
  await loadPrivate();       // the other one may have removed or put back names
  const title = h('h2', { style: 'margin:0' });
  const msg = h('p', { class: 'flash note', role: 'status' }, ' ');
  const body = h('div');
  // A long page: the line stays in sight wherever they are on it.
  const say = (text, err) => { msg.textContent = text || ' '; msg.className = `flash ${err ? 'err' : 'note'}${text ? ' stays' : ''}`; };
  let ghosts = [];           // removed just now, newest first: { nm, i, after }. Their rows stay, with Undo.
  let busy = false;
  let disarm = () => {};

  const save = async (fn) => {
    if (busy) { return; }
    busy = true;
    disarm();
    try { say(''); await fn(); } catch (e) { say(e.message, true); } finally { busy = false; }
  };
  const remove = (nm) => save(async () => {
    const g = gender;
    const S = myLists()[g].sorted;
    const i = S.indexOf(nm);
    const r = await api('/private/remove', { gender: g, name: nm });
    dropFromRanker(g, nm, S);
    takeList(g, r);
    if (g !== gender) { return; }
    ghosts.unshift({ nm, i, after: i > 0 ? S[i - 1] : null });
    draw();
    const undo = body.querySelector('li.ghost button[data-new]');
    if (undo) { undo.focus({ preventScroll: true }); }
  });
  const restore = (nm) => save(async () => {
    const g = gender;
    const r = await api('/private/restore', { gender: g, name: nm });
    takeList(g, r);
    backInRanker(g, nm);
    if (g !== gender) { return; }
    ghosts = ghosts.filter((x) => x.nm !== nm);
    draw();
    const at = myLists()[g].sorted.indexOf(nm);
    say(at < 0 ? `${nm} is back, not ranked yet.` : `${nm} is back at #${at + 1}.`);
  });
  const rerank = (nm) => save(async () => {
    await api('/private/rerank', { gender, name: nm });
    const L = myLists()[gender];
    L.sorted = L.sorted.filter((x) => x !== nm);
    draw();
  });

  /** Removing takes two taps on the same button, so one stray tap does nothing. */
  const removeBtn = (nm) => {
    const btn = h('button', { type: 'button', class: 'btn ghost small danger rm', 'aria-label': `Remove ${nm} from our list`, onclick: () => {
      if (btn.classList.contains('armed')) {
        if (settled()) { remove(nm); }    // a double tap is still one tap
        return;
      }
      disarm();
      btn.classList.add('armed');
      btn.textContent = 'Sure?';
      btn.setAttribute('aria-label', `Really remove ${nm}? Press again`);
      shown();
      const timer = setTimeout(() => disarm(), 4000);
      disarm = () => {
        clearTimeout(timer);
        btn.classList.remove('armed');
        btn.textContent = 'Remove';
        btn.setAttribute('aria-label', `Remove ${nm} from our list`);
        disarm = () => {};
      };
    } }, 'Remove');
    return btn;
  };
  const ghost = (nm) => h('li', { class: 'ghost' }, h('span', { class: 'n' }), h('span', { class: 'nm' }, h('s', {}, nm), ' removed'),
    h('button', { type: 'button', class: 'btn small', 'data-new': nm === ghosts[0].nm, 'aria-label': `Undo: put ${nm} back`, onclick: () => restore(nm) }, 'Undo'));

  const draw = () => {
    disarm();
    const g = gender;
    const S = myLists()[g].sorted;
    const queue = queueFor(g);
    const gone = priv.names.filter((n) => n.status === 'family' && covers(n.gender, g) && isGone(n, g));
    ghosts = ghosts.filter((x) => gone.some((n) => n.name === x.nm));
    title.textContent = `${cap(me)}'s ${g} list`;

    const rows = S.map((nm, i) => ({ nm, n: i + 1 }));
    for (const x of ghosts.filter((y) => y.i >= 0)) {   // newest first, so each finds the neighbour it had
      const at = x.after == null ? 0 : rows.findIndex((r) => r.nm === x.after) + 1;
      rows.splice(x.after != null && !at ? Math.min(x.i, rows.length) : at, 0, { nm: x.nm });
    }
    const waiting = new Set(queue.map((n) => n.name));
    const missed = new Set(ghosts.filter((x) => x.i < 0).map((x) => x.nm));

    body.replaceChildren(
      h('h3', {}, `Sorted (${S.length})`),
      rows.length ? h('ol', { class: 'names' }, rows.map(({ nm, n }) => (n ? h('li', {}, h('span', { class: 'n' }, `#${n}`), h('span', { class: 'nm' }, nm),
        h('span', { class: 'acts' },
          h('button', { type: 'button', class: 'btn ghost small', onclick: () => rerank(nm), title: 'Take it out and rank it again' }, 'Re-rank'),
          removeBtn(nm))) : ghost(nm))))
        : h('p', { class: 'note' }, 'Nothing yet - ', h('a', { href: '#rank' }, 'start ranking'), '.'),
      h('h3', {}, `Not ranked yet (${queue.length})`),
      queue.length ? h('p', {}, h('a', { href: '#rank' }, 'Rank them')) : h('p', { class: 'note' }, 'All done.'),
      waiting.size + missed.size ? h('ul', { class: 'names' }, priv.names.filter((n) => waiting.has(n.name) || missed.has(n.name)).map(({ name: nm }) => (
        missed.has(nm) ? ghost(nm) : h('li', {}, h('span', { class: 'n' }, '–'), h('span', { class: 'nm' }, nm), removeBtn(nm))))) : '',
      gone.length ? h('h3', {}, `Removed (${gone.length})`) : '',
      gone.length ? h('p', { class: 'note' }, 'Off the list for both of you. Put back, a name returns to its old place in each ranking.') : '',
      gone.length ? h('ul', { class: 'names' }, gone.map((n) => h('li', {}, h('span', { class: 'n' }),
        h('span', { class: 'nm' }, n.name, h('span', { class: 'note' }, ` · by ${cap(String(n.removed[g].by || '?'))}`)),
        h('button', { type: 'button', class: 'btn small', 'aria-label': `Put ${n.name} back`, onclick: () => restore(n.name) }, 'Put back')))) : '');
  };
  setView(panel(null, h('div', { class: 'row spread' }, title, genderSeg(() => { ghosts = []; say(''); draw(); })),
    h('p', { class: 'note' }, 'Remove takes a name off this list for both of you. The public voting keeps it.'), msg, body));
  draw();
}

// ---------------------------------------------------------------- private: dashboard

function spearman(pairs) {
  // Pearson on the 0-100 scores, which are evenly spaced ranks.
  const n = pairs.length;
  if (n < 3) { return null; }
  const mx = pairs.reduce((s, p) => s + p[0], 0) / n;
  const my = pairs.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pairs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

function tile(k, v, s, frac) {
  return h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v),
    s ? h('div', { class: 's' }, s) : null,
    frac != null ? h('div', { class: 'meter' }, h('i', { style: `width:${Math.round(frac * 100)}%` })) : null);
}

function scatter(rows, g) {
  // Ben (x) vs Sarah (y), 0-100 where 100 = top of their list.
  const W = 640, H = 400, P = { l: 44, r: 16, t: 14, b: 40 };
  const x = (v) => P.l + (v / 100) * (W - P.l - P.r);
  const y = (v) => H - P.b - (v / 100) * (H - P.t - P.b);
  const color = g === 'girl' ? 'var(--girl)' : 'var(--boy)';
  const both = rows.filter((r) => r.ben && r.sarah);
  const grid = svg('g', { class: 'grid' });
  const axis = svg('g', { class: 'axis' });
  for (const t of [0, 25, 50, 75, 100]) {
    grid.append(svg('line', { x1: x(t), x2: x(t), y1: y(0), y2: y(100) }), svg('line', { x1: x(0), x2: x(100), y1: y(t), y2: y(t) }));
    axis.append(svg('text', { x: x(t), y: H - P.b + 18, 'text-anchor': 'middle' }, t),
      svg('text', { x: P.l - 8, y: y(t) + 5, 'text-anchor': 'end' }, t));
  }
  axis.append(svg('text', { x: x(50), y: H - 4, 'text-anchor': 'middle' }, 'Ben → likes more'),
    svg('text', { x: 12, y: y(50), 'text-anchor': 'middle', transform: `rotate(-90 12 ${y(50)})` }, 'Sarah → likes more'));
  const dots = svg('g', {});
  for (const r of both) {
    r.cx = x(r.ben.score); r.cy = y(r.sarah.score);
    dots.append(svg('circle', { class: 'dot', cx: r.cx, cy: r.cy, r: 4.5, fill: color }));
  }
  // Selective labels: the three names you agree on most strongly at the top.
  const labels = svg('g', {});
  const placed = [];
  both.slice().sort((a, b) => b.combined - a.combined).slice(0, 3).forEach((r) => {
    const right = r.cx > W * 0.7;                 // flip labels near the right edge inward
    let ly = r.cy - 8;
    while (placed.some((q) => Math.abs(q - ly) < 16)) { ly += 16; }
    placed.push(ly);
    labels.append(svg('text', { class: 'lbl', x: right ? r.cx - 9 : r.cx + 9, y: ly, 'text-anchor': right ? 'end' : 'start' }, r.name));
  });
  const ring = svg('circle', { class: 'dot hi', r: 7, fill: 'none', visibility: 'hidden' });
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img',
    'aria-label': `Scatter of ${both.length} names: Ben's score against Sarah's. Full numbers are in the table below.` },
  grid, svg('line', { class: 'diag', x1: x(0), y1: y(0), x2: x(100), y2: y(100) }), axis, dots, labels, ring);
  const tip = h('div', { class: 'tip hidden' });
  const wrap = h('div', { class: 'chart' }, root, tip);
  // Nearest-point hover: no need to land on a 9px dot.
  const move = (ev) => {
    const box = root.getBoundingClientRect();
    const sx = ((ev.clientX - box.left) / box.width) * W;
    const sy = ((ev.clientY - box.top) / box.height) * H;
    let best = null, bd = 28 * 28;
    for (const r of both) { const d = (r.cx - sx) ** 2 + (r.cy - sy) ** 2; if (d < bd) { bd = d; best = r; } }
    if (!best) { tip.classList.add('hidden'); ring.setAttribute('visibility', 'hidden'); return; }
    ring.setAttribute('cx', best.cx); ring.setAttribute('cy', best.cy); ring.setAttribute('visibility', 'visible');
    tip.replaceChildren(h('b', {}, best.name), h('br'),
      `Ben #${best.ben.rank} · Sarah #${best.sarah.rank}`);
    tip.style.left = `${(best.cx / W) * 100}%`;
    tip.style.top = `${(best.cy / H) * 100}%`;
    tip.classList.remove('hidden');
  };
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerleave', () => { tip.classList.add('hidden'); ring.setAttribute('visibility', 'hidden'); });
  return { node: wrap, count: both.length };
}

let dashSort = { key: 'combined', dir: -1 };

async function viewDash() {
  keyHandler = null;
  await loadPrivate();
  const body = h('div');
  const draw = () => {
    const g = gender;
    const sb = scorer('ben', g), ss = scorer('sarah', g);
    const pr = publicRanks(g, priv.public.names);
    const rows = priv.names.filter((n) => onOurs(n, g)).map((n) => {
      const ben = sb(n.name), sarah = ss(n.name);
      const sc = [ben, sarah].filter(Boolean).map((v) => v.score);
      return { name: n.name, ben, sarah, combined: sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null,
        both: !!(ben && sarah), pub: pr.get(n.name) };
    });
    const total = rows.length;
    const [bp, sp] = ['ben', 'sarah'].map((u) => priv.rankings[u][g].sorted.length);
    const pairs = rows.filter((r) => r.both).map((r) => [r.ben.score, r.sarah.score]);
    const rho = spearman(pairs);
    const pubPairs = rows.filter((r) => r.combined != null && r.pub && r.pub.games > 0)
      .map((r) => [r.combined, 100 * (1 - (r.pub.rank - 1) / Math.max(1, r.pub.of - 1))]);
    const rhoPub = spearman(pubPairs);
    const fmtR = (r) => (r == null ? '—' : r.toFixed(2));
    const agreeWord = (r) => (r == null ? 'need 3+ names ranked by both' : r > 0.6 ? 'very similar taste' : r > 0.3 ? 'fairly similar' : r > 0 ? 'a bit similar' : 'opposite tastes!');

    const love = rows.filter((r) => r.both && r.ben.score >= 75 && r.sarah.score >= 75).sort((a, b) => b.combined - a.combined);
    const split = rows.filter((r) => r.both).map((r) => ({ ...r, gap: r.ben.score - r.sarah.score }))
      .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 8);

    const chart = scatter(rows, g);
    const fmtRank = (v) => (v ? `#${v.rank}` : '—');
    const sortVal = {
      name: (r) => r.name.toLowerCase(),
      ben: (r) => (r.ben ? r.ben.score : -1),
      sarah: (r) => (r.sarah ? r.sarah.score : -1),
      combined: (r) => (r.combined == null ? -1 : r.combined),
      pub: (r) => (r.pub ? -r.pub.rank : -1e9),
    };
    const sorted = rows.slice().sort((a, b) => {
      const va = sortVal[dashSort.key](a), vb = sortVal[dashSort.key](b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * dashSort.dir;
    });
    const th = (key, label, num) => h('th', { class: num ? 'num' : null, 'aria-sort': dashSort.key === key ? (dashSort.dir > 0 ? 'ascending' : 'descending') : null },
      h('button', { type: 'button', onclick: () => {
        dashSort = { key, dir: dashSort.key === key ? -dashSort.dir : (key === 'name' ? 1 : -1) };
        draw();
      } }, label + (dashSort.key === key ? (dashSort.dir > 0 ? ' ▲' : ' ▼') : '')));

    body.replaceChildren(
      h('div', { class: 'tiles' },
        tile('Ben ranked', `${bp}/${total}`, null, total ? bp / total : 0),
        tile('Sarah ranked', `${sp}/${total}`, null, total ? sp / total : 0),
        tile('Ben vs Sarah', fmtR(rho), agreeWord(rho)),
        tile('You vs public', fmtR(rhoPub), `${priv.public.votes} public votes`)),
      h('h3', {}, 'Both love (top quarter for both)'),
      love.length ? h('p', {}, love.map((r) => r.name).join(', ')) : h('p', { class: 'note' }, 'None yet.'),
      h('h3', {}, 'Biggest splits'),
      split.length ? h('ul', { class: 'names' }, split.map((r) => h('li', {},
        h('span', { class: 'n' }, Math.round(Math.abs(r.gap))),
        h('span', { class: 'nm' }, r.name),
        h('span', { class: 'note' }, r.gap > 0 ? `Ben ${fmtRank(r.ben)} · Sarah ${fmtRank(r.sarah)}` : `Sarah ${fmtRank(r.sarah)} · Ben ${fmtRank(r.ben)}`))))
        : h('p', { class: 'note' }, 'Rank some of the same names to see where you differ.'),
      h('h3', {}, `Ben vs Sarah (${chart.count} names ranked by both)`),
      h('p', { class: 'note', style: 'margin-bottom:6px' }, 'Top right: you both love it. On the diagonal: you agree. Hover a dot for details.'),
      chart.count ? chart.node : h('p', { class: 'note' }, 'Nothing ranked by both yet.'),
      h('h3', {}, 'Every name'),
      h('div', { class: 'tbl-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, th('name', 'NAME'), th('ben', 'BEN', true), th('sarah', 'SARAH', true),
          th('combined', 'COMBINED', true), th('pub', 'PUBLIC', true))),
        h('tbody', {}, sorted.map((r) => h('tr', {},
          h('td', {}, r.name),
          h('td', { class: 'num' }, fmtRank(r.ben)),
          h('td', { class: 'num' }, fmtRank(r.sarah)),
          h('td', { class: 'num' }, r.combined == null ? '—' : Math.round(r.combined)),
          h('td', { class: 'num' }, r.pub ? `#${r.pub.rank}` : '—')))))),
      h('p', { class: 'note', style: 'margin-top:8px' }, 'Combined = average of each person\'s 0-100 score (100 = top of their list).'));
  };
  setView(panel(null, h('div', { class: 'row spread' }, h('h2', { style: 'margin:0' }, 'Dashboard'),
    genderSeg(draw)), body));
  draw();
}

// ---------------------------------------------------------------- private: names

async function viewNames() {
  keyHandler = null;
  const body = h('div');
  const msg = h('p', { class: 'note' }, ' ');
  const act = (fn) => async () => {
    try { await fn(); await loadPrivate(); pub = null; draw(); }
    catch (e) { msg.className = 'err'; msg.textContent = e.message; }
  };
  const draw = () => {
    const pending = priv.names.filter((n) => n.status === 'pending');
    const name = h('input', { type: 'text', maxlength: '30', autocomplete: 'off', required: true });
    const g = h('select', {}, ['girl', 'boy', 'unisex'].map((x) => h('option', { value: x, selected: x === gender }, cap(x))));
    const origin = h('input', { type: 'text', maxlength: '40', placeholder: 'optional' });
    const meaning = h('input', { type: 'text', maxlength: '80', placeholder: 'optional' });
    const add = h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const r = await api('/private/add', { name: name.value, gender: g.value, origin: origin.value, meaning: meaning.value });
        msg.className = 'ok';
        msg.textContent = r.existed ? (r.promoted ? `${r.name} moved into the family list.` : r.restored ? `${r.name} is back on our list.` : `${r.name} is already there.`) : `${r.name} added - it's waiting in both rankers.`;
        await loadPrivate(); pub = null; draw();
      } catch (err) { msg.className = 'err'; msg.textContent = err.message; }
    } },
    h('label', { class: 'f' }, 'Name', name),
    h('div', { class: 'grid2', style: 'gap:10px' }, h('label', { class: 'f' }, 'For a', g), h('label', { class: 'f' }, 'Origin', origin)),
    h('label', { class: 'f' }, 'Meaning', meaning),
    h('div', {}, h('button', { class: 'btn', type: 'submit' }, 'Add to our list')));

    const filter = h('input', { type: 'text', placeholder: 'Filter names…', 'aria-label': 'Filter names' });
    const tbody = h('tbody');
    const fill = () => {
      const q = filter.value.trim().toLowerCase();
      tbody.replaceChildren(...priv.names.filter((n) => !q || n.name.toLowerCase().includes(q)).map((n) => {
        const gs = h('select', { 'aria-label': `Gender for ${n.name}`, onchange: act(() => api('/private/update', { name: n.name, gender: gs.value })) },
          ['girl', 'boy', 'unisex'].map((x) => h('option', { value: x, selected: x === n.gender }, cap(x))));
        const ss = h('select', { 'aria-label': `List for ${n.name}`, onchange: act(() => api('/private/update', { name: n.name, status: ss.value })) },
          [['family', 'Our list'], ['public', 'Public only'], ['pending', 'Needs review']].map(([v, l]) => h('option', { value: v, selected: v === n.status }, l)));
        return h('tr', {}, h('td', {}, n.name, n.addedBy === 'public' ? h('span', { class: 'note' }, ' (public)') : null,
          GENDERS.some((x) => isGone(n, x)) ? h('span', { class: 'note' }, ` (removed from ${GENDERS.filter((x) => isGone(n, x)).map((x) => LIST_WORD[x]).join(' and ')})`) : null),
          h('td', {}, gs), h('td', {}, ss),
          h('td', {}, h('button', { type: 'button', class: 'btn ghost small danger', onclick: () => {
            if (confirm(`Delete ${n.name} everywhere, including its rankings and public votes?`)) { act(() => api('/private/delete', { name: n.name }))(); }
          } }, 'Delete')));
      }));
    };
    filter.addEventListener('input', fill);
    fill();

    body.replaceChildren(
      h('h3', {}, `Public suggestions to review (${pending.length})`),
      pending.length ? h('ul', { class: 'names' }, pending.map((n) => h('li', { style: 'grid-template-columns: 1fr auto' },
        h('span', { class: 'nm' }, n.name, ' ', genderTag(n.gender), n.added ? h('span', { class: 'note' }, ` · ${n.added}`) : null),
        h('span', { class: 'row' },
          h('button', { type: 'button', class: 'btn small', onclick: act(() => api('/private/update', { name: n.name, status: 'family' })) }, 'Add to our list'),
          h('button', { type: 'button', class: 'btn ghost small', onclick: act(() => api('/private/update', { name: n.name, status: 'public' })) }, 'Public only'),
          h('button', { type: 'button', class: 'btn ghost small danger', onclick: act(() => api('/private/delete', { name: n.name })) }, 'Delete')))))
        : h('p', { class: 'note' }, 'Nothing waiting.'),
      h('h3', {}, 'Add a name to our list'), add, msg,
      h('h3', {}, `All names (${priv.names.length})`), filter,
      h('div', { class: 'tbl-wrap', style: 'margin-top:8px' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'NAME'), h('th', {}, 'FOR A'), h('th', {}, 'LIST'), h('th', {}))), tbody)),
      h('p', { class: 'note', style: 'margin-top:10px' },
        priv.sync && priv.sync.at ? `Last saved to GitHub ${new Date(priv.sync.at * 1000).toLocaleString()}. ` : '',
        h('button', { type: 'button', class: 'btn ghost small', onclick: act(() => api('/private/sync', {})) }, 'Save now')));
  };
  setView(panel('Names', body));
  draw();
}

// ---------------------------------------------------------------- private: admin

const LOG_KINDS = { '': 'Everything', votes: 'Votes', names: 'Names', ranker: 'Rankers', logins: 'Log ins', admin: 'Admin', pages: 'Pages' };
const LIST_WORD = { girl: 'girls', boy: 'boys' };

/** One line of the action log in words (visitors.py has the same for its pages). */
function inWords(e, nameOf) {
  const i = e.info || {};
  const v = (k) => String(i[k] ?? '?');
  const lst = LIST_WORD[i.list || i.gender];
  const on = lst ? ` (${lst})` : '';
  const page = ROUTES[i.page] ? ROUTES[i.page].label : 'a page';
  const say = {
    vote: () => `voted ${v('winner')} over ${v('loser')}${on}${i.muted ? ' · muted, not counted' : ''}`,
    vote_skip: () => `skipped ${v('name')} or ${v('other')}${on}`,
    rank_skip: () => `skipped ${v('name')} or ${v('other')} in the ranker${on}`,
    rank_pick: () => `picked ${v('winner')} over ${v('loser')} in the ranker${on}`,
    rank_undo: () => `undid a pick: ${v('name')} or ${v('other')}${on}`,
    rank_restart: () => `started ${v('name')} over${on}`,
    place: () => `ranked ${v('name')}${on}${i.rank ? ` #${i.rank} of ${i.of}` : ''}`,
    take_out: () => `took ${v('name')} out of the ranking${on}`,
    suggest_name: () => `added ${v('name')} (${v('gender')})${i.already_there ? ', already there' : ''}`,
    add_name: () => `added ${v('name')} (${v('gender')}) to our list${i.restored ? ', put back' : i.already_there && !i.promoted ? ', already there' : ''}`,
    remove_name: () => `removed ${v('name')} from our list${on}`,
    restore_name: () => `put ${v('name')} back on our list${on}`,
    edit_name: () => `edited ${v('name')}: ${Object.entries(i.changed || {}).map(([k, c]) => `${k} ${c[0] || 'empty'} → ${c[1] || 'empty'}`).join('; ') || 'no change'}`,
    delete_name: () => `deleted ${v('name')}`,
    login: () => `${e.status >= 400 ? 'failed to log in' : 'logged in'} as ${v('username')}`,
    logout: () => 'logged out',
    nickname: () => (i.nick ? `nicknamed a device (#${v('target').slice(0, 4)}) ${i.nick}` : `removed the nickname of ${nameOf(v('target'))}`),
    mute: () => `muted ${nameOf(v('target'))}`,
    unmute: () => `unmuted ${nameOf(v('target'))}`,
    board: () => `leaderboard: ${v('did')}`,
    board_undo: () => `undid: ${v('did')}`,
    admin_change: () => 'tried to change something here',
    open: () => `opened ${page}`,
    switch_list: () => `switched to ${lst || '?'} on ${page}`,
    flood: () => 'sent too many requests',
  }[e.act];
  return `${e.status >= 400 && e.act !== 'login' ? 'refused: ' : ''}${say ? say() : e.act}`;
}

function device(ua) {
  const find = (list) => (list.find(([k]) => (ua || '').includes(k)) || [])[1];
  return [find([['Edg/', 'Edge'], ['OPR/', 'Opera'], ['SamsungBrowser', 'Samsung'], ['Firefox/', 'Firefox'], ['CriOS', 'Chrome'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']]),
    find([['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Windows', 'Windows'], ['Mac OS X', 'Mac'], ['CrOS', 'ChromeOS'], ['Linux', 'Linux']])]
    .filter(Boolean).join(' · ');
}

const when = (t) => new Date(t * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const SHOW_PEOPLE = 15;

async function viewAdmin() {
  keyHandler = null;
  let state = await api('/admin/state');
  let who = null;            // only this IP's log
  let kind = '';
  let all = false;
  const msg = h('p', { class: 'flash note', role: 'status' }, ' ');
  const say = (text, err) => { msg.textContent = text || ' '; msg.className = `flash ${err ? 'err' : 'note'}`; };
  const person = (key) => state.people.find((p) => p.key === key);
  const ipRec = (ip) => state.ips[ip] || {};
  /** "Dad", or "Chrome · Android #0a1b" for a device without a nickname, or a bare IP. */
  const label = (key, dev, ua) => {
    const p = person(key);
    if (p && p.nick) { return p.nick; }
    return dev ? `${device(ua || (p || {}).ua) || 'Device'} #${key.slice(0, 4)}` : key || 'IP not recorded';
  };
  const nameOf = (key) => label(key, (person(key) || {}).device);

  const people = h('ul', { class: 'names people' });
  const find = h('input', { type: 'text', placeholder: 'Find a nickname, IP, place or device…', 'aria-label': 'Find a person', oninput: () => drawPeople() });
  const more = h('div', { class: 'row' });
  const logHead = h('div', { class: 'row spread' });
  const logList = h('ul', { class: 'names log' });
  const logMore = h('div', { class: 'row' });

  const change = async (path, body, done) => {
    try {
      done(await api(path, body));
    } catch (e) { say(e.message, true); }
    drawPeople();
    loadLog();
  };
  const seeLog = (key) => h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
    who = key; loadLog(); logHead.scrollIntoView({ behavior: 'smooth' });
  } }, 'See log');

  /** One IP: mutes go by IP, so the button sits beside the address it is about. */
  const ipLine = (ip) => {
    const rec = ipRec(ip);
    return h('div', { class: 'row ipline' }, h('span', {}, ip),
      rec.muted ? h('span', { class: 'tag mutedtag' }, 'MUTED') : null,
      rec.nick ? h('span', { class: 'note' }, `old nickname: ${rec.nick}`) : null,
      rec.nick ? h('button', { type: 'button', class: 'btn ghost small', 'aria-label': `Remove the old nickname ${rec.nick}`, onclick: () => {
        change('/admin/ip', { ip, nick: '' }, (x) => { state.ips[ip] = x; say(`Removed the old nickname of ${ip}.`); });
      } }, 'Remove') : null,
      h('button', { type: 'button', class: `btn small${rec.muted ? ' on' : ''}`, onclick: () => {
        if (!rec.muted && ip === state.you && !confirm('That is the connection you are on now. Mute it anyway?')) { return; }
        change('/admin/ip', { ip, muted: !rec.muted }, (x) => {
          state.ips[ip] = x;
          say(x.muted ? `${ip} is muted. New votes from any device on it won't count.` : `${ip} is unmuted. New votes count again.`);
        });
      } }, rec.muted ? 'Unmute' : 'Mute'),
      takeBack(ip, 'Take back votes'));
  };

  // ---- leaderboard controls. The server words each question and keeps what is needed to undo it.
  let list = 'both';
  let chosen = '';           // the name the controls below are about
  const board = h('div', { class: 'board' });
  let busy = false;

  const refresh = async () => { state = await api('/admin/state'); drawBoard(); drawPeople(); loadLog(); };
  const act = async (fn) => {
    if (busy) { return; }
    busy = true;
    try { await fn(); } catch (e) { say(e.message, true); } finally { busy = false; }
  };
  /** Ask the server what would happen, show that, and only then do it. */
  const adjust = (body) => act(async () => {
    const what = { list, ...body };
    if (!confirm((await api('/admin/board', { ...what, dry: true })).ask)) { return; }
    const { did } = await api('/admin/board', what);
    await refresh();
    say(`${cap(did)}. Undo is under Changes.`);
    pub = null; priv = null;
  });
  const undo = (c) => act(async () => {
    if (!confirm(`Undo this? It ${c.did}. Votes cast since then stay.`)) { return; }
    await api('/admin/undo', { id: c.id });
    await refresh();
    say(`Undone: ${c.did}.`);
    pub = null; priv = null;
  });
  function takeBack(key, text) {
    return h('button', { type: 'button', class: 'btn ghost small', onclick: () => adjust({ do: 'remove_votes', who: key, list: 'both' }) }, text);
  }

  function drawBoard() {
    const lists = list === 'both' ? GENDERS : [list];
    const names = state.names.filter((n) => lists.some((g) => n.scores[g]));
    if (!names.some((n) => n.name === chosen)) { chosen = ''; }
    const n = names.find((x) => x.name === chosen);
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Which leaderboard' },
      [['both', 'Both'], ['girl', 'Girls'], ['boy', 'Boys']].map(([v, l]) => h('button', { type: 'button', class: v === list ? 'on' : null,
        'aria-pressed': String(v === list), onclick: () => { list = v; drawBoard(); } }, l)));
    const pick = h('select', { 'aria-label': 'Name to change', onchange: () => { chosen = pick.value; drawBoard(); } },
      h('option', { value: '' }, 'Pick a name…'), names.map((x) => h('option', { value: x.name, selected: x.name === chosen },
        x.name + (state.hidden.includes(x.name) ? ' (hidden)' : ''))));
    const share = h('input', { type: 'checkbox', checked: true });
    const score = h('input', { type: 'number', min: '0', max: '5000', step: 'any', required: true, placeholder: 'Score', 'aria-label': 'New score' });
    const hidden = n && state.hidden.includes(n.name);
    const small = (text, onclick, more) => h('button', { type: 'button', class: `btn small ${more || ''}`.trim(), onclick }, text);
    board.replaceChildren(
      h('div', { class: 'row spread' }, seg,
        small(`Clear ${list === 'both' ? 'both leaderboards' : `the ${LIST_WORD[list]} leaderboard`}`, () => adjust({ do: 'clear' }), 'danger')),
      h('div', { class: 'one' }, pick, n ? [
        h('p', { class: 'note' }, GENDERS.filter((g) => n.scores[g]).map((g) => `${cap(LIST_WORD[g])}: ${Math.round(n.scores[g].r)}, won ${n.scores[g].w}, lost ${n.scores[g].l}`).join(' · '),
          hidden ? ' · hidden from the public' : ''),
        h('div', { class: 'row' }, small('Reset to 1500', () => adjust({ do: 'reset', name: n.name, share: share.checked })),
          h('label', { class: 'note' }, share, ' share its points evenly among the other names')),
        h('form', { class: 'row score', onsubmit: (e) => { e.preventDefault(); adjust({ do: 'set', name: n.name, score: Number(score.value) }); } },
          score, h('button', { type: 'submit', class: 'btn small' }, 'Set score')),
        h('div', { class: 'row' }, small(hidden ? 'Show to the public again' : 'Hide from voting and leaderboard', () => adjust({ do: hidden ? 'show' : 'hide', name: n.name }))),
      ] : null),
      state.hidden.length ? h('p', { class: 'note' }, `Hidden: ${state.hidden.join(', ')}`) : '',
      h('h3', {}, 'Changes'),
      state.changes.length ? h('ul', { class: 'names log' }, state.changes.map((c) => h('li', { class: c.undone ? 'is-undone' : null },
        h('span', { class: 'note' }, when(c.t)),
        h('span', { class: 'nm' }, h('span', { class: 'what' }, cap(c.did)), c.undone ? h('span', { class: 'note' }, ' · undone') : null, ' ',
          c.can_undo ? h('button', { type: 'button', class: 'btn small', onclick: () => undo(c) }, 'Undo') : null))))
        : h('p', { class: 'note' }, 'None yet.'));
  }

  const row = (p) => {
    const nick = h('input', { type: 'text', maxlength: '40', value: p.nick || null, placeholder: 'Nickname', autocomplete: 'off', 'aria-label': `Nickname for ${nameOf(p.key)}` });
    return h('li', { class: p.muted || (p.ips.length && p.ips.every((ip) => ipRec(ip).muted)) ? 'is-muted' : null },
      p.device ? h('form', { class: 'nick', onsubmit: (e) => {
        e.preventDefault();
        change('/admin/device', { device: p.key, nick: nick.value }, (x) => {
          p.nick = x.nick;
          say(x.nick ? `That device is now ${x.nick}.` : 'That device has no nickname now.');
        });
      } }, nick, h('button', { type: 'submit', class: 'btn small' }, 'Save'))
        : h('span', { class: 'note' }, 'No device known'),
      h('div', { class: 'who' },
        h('span', {}, [device(p.ua) || (p.device ? 'Device' : 'Unknown browser'), p.device ? `#${p.key.slice(0, 4)}` : ''].filter(Boolean).join(' '),
          p.key === state.your_device ? h('span', { class: 'tag new' }, 'YOU') : null,
          p.muted ? h('span', { class: 'tag mutedtag' }, 'MUTED') : null),
        h('span', { class: 'note' }, [p.place, p.users.length ? `logged in as ${p.users.map(cap).join(', ')}` : ''].filter(Boolean).join(' · ')),
        h('span', { class: 'note' }, p.last
          ? [count(p.votes, 'vote'), p.muted_votes ? `${p.muted_votes} not counted` : '', p.names ? `${count(p.names, 'name')} added` : '', `last seen ${when(p.last)}`].filter(Boolean).join(' · ')
          : 'nothing in the log'),
        p.ips.map(ipLine)),
      h('div', { class: 'row side' }, seeLog(p.key), p.device ? [
        h('button', { type: 'button', class: `btn small${p.muted ? ' on' : ''}`, onclick: () => {
          if (!p.muted && p.key === state.your_device && !confirm('That is the device you are on now. Mute it anyway?')) { return; }
          change('/admin/device', { device: p.key, muted: !p.muted }, (x) => {
            p.muted = x.muted;
            say(x.muted ? `${nameOf(p.key)} is muted, on any network. New votes from that browser won't count.` : `${nameOf(p.key)} is unmuted. New votes count again.`);
          });
        } }, p.muted ? 'Unmute device' : 'Mute device'),
        takeBack(p.key, 'Take back its votes')] : null));
  };

  function drawPeople() {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = state.people.filter((p) => {
      const text = [p.key, p.nick, p.place, device(p.ua), ...p.users, p.muted ? 'muted' : '', ...p.ips.flatMap((ip) => [ip, ipRec(ip).nick, ipRec(ip).muted ? 'muted' : ''])].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
    const shownPeople = all ? hits : hits.slice(0, SHOW_PEOPLE);
    people.replaceChildren(...shownPeople.map(row));
    more.replaceChildren(...(hits.length > shownPeople.length
      ? [h('button', { type: 'button', class: 'btn ghost small', onclick: () => { all = true; drawPeople(); } }, `Show all ${hits.length}`)] : []));
    if (!hits.length) { people.replaceChildren(h('p', { class: 'note' }, 'Nobody matches.')); }
  }

  let asked = 0;
  async function loadLog(before) {
    const mine = ++asked;    // a slow answer to an older question is dropped
    const q = new URLSearchParams();
    if (kind) { q.set('kind', kind); }
    if (who) { q.set('who', who); }
    if (before) { q.set('before', before); }
    let r;
    try { r = await api(`/admin/log?${q}`); } catch (e) { say(e.message, true); return; }
    if (mine !== asked) { return; }
    const pick = h('select', { 'aria-label': 'What to show', onchange: () => { kind = pick.value; loadLog(); } },
      Object.entries(LOG_KINDS).map(([k, l]) => h('option', { value: k, selected: k === kind }, l)));
    logHead.replaceChildren(h('h3', {}, who ? `Log: ${nameOf(who)}` : 'Log'),
      h('div', { class: 'row' }, pick,
        who ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => { who = null; loadLog(); } }, 'Everyone') : null));
    const rows = r.rows.map((e) => h('li', { class: (e.info || {}).muted ? 'is-muted' : null },
      h('span', { class: 'note' }, (e.info || {}).from === 'history' ? `about ${when(e.t)}` : when(e.t)),
      h('span', { class: 'nm' }, h('b', {}, label(e.dev || e.key, e.dev, e.ua)),
        h('span', { class: 'note' }, e.dev && e.key ? ` ${e.key}` : '', !e.dev && ipRec(e.key).nick ? ` (old nickname: ${ipRec(e.key).nick})` : ''), e.user ? ` (${cap(e.user)})` : '', ' ', inWords(e, nameOf),
        (e.info || {}).from === 'history' ? h('span', { class: 'note' }, ' · before the log started, so no IP') : null,
        e.error ? h('span', { class: 'err' }, ` ${e.error}`) : null)));
    if (before) { logList.append(...rows); } else { logList.replaceChildren(...(rows.length ? rows : [h('p', { class: 'note' }, 'Nothing yet.')])); }
    logMore.replaceChildren(...(r.more
      ? [h('button', { type: 'button', class: 'btn ghost small', onclick: () => loadLog(r.rows[r.rows.length - 1].t) }, 'Older')] : []));
  }

  setView(panel(null,
    h('div', { class: 'row spread' }, h('h2', { style: 'margin:0' }, 'Admin'),
      h('button', { type: 'button', class: 'btn small', onclick: async () => {
        try { await refresh(); } catch (e) { say(e.message, true); }
      } }, 'Refresh')),
    h('p', { class: 'note' }, 'A device is one browser: another browser, a private window or cleared cookies shows up as a new one. Muting an IP covers every device on it; muting a device follows that browser to any network. Muted votes are logged but change no score or count, and the voter isn\'t told. Votes from before a mute stay until you take them back.'),
    msg, h('h3', {}, 'Leaderboard'), h('p', { class: 'note', style: 'margin-bottom:8px' }, 'Only the public scores change here, never your own rankings. Every change asks first and can be undone, newest first.'), board,
    h('h3', {}, 'People, last seen first'), find, people, more, logHead, logList, logMore,
    h('p', { class: 'note', style: 'margin-top:10px' }, state.since ? `Log starts ${when(state.since)}. ` : '',
      h('a', { href: '/visitors/nursery.html' }, 'Full log and download'), ' (separate password)')));
  drawBoard();
  drawPeople();
  await loadLog();
}

// ---------------------------------------------------------------- boot

window.addEventListener('hashchange', render);

(async () => {
  try { me = (await api('/me')).user; } catch (e) { me = null; }
  render();
})();
