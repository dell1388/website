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
const ELO_K = 32;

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

const covers = (g, list) => g === list || g === 'unisex';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const shuffle2 = (a, b) => (Math.random() < 0.5 ? [a, b] : [b, a]);
const games = (n) => (n.w || 0) + (n.l || 0);

function genderTag(g) { return h('span', { class: `tag ${g}` }, g === 'unisex' ? 'UNISEX' : g.toUpperCase()); }

function metaLine(n) {
  const bits = [n.origin, n.meaning && `“${n.meaning}”`].filter(Boolean);
  return bits.length ? bits.join(' · ') : '';
}

function genderSeg(onChange) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Which list' },
    GENDERS.map((g) => h('button', {
      type: 'button',
      class: g === gender ? 'on' : null,
      'aria-pressed': String(g === gender),
      onclick: () => { gender = g; store('bn.gender', g); onChange(); },
    }, LABEL[g])));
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

/** Score 0-100 for one person's view of a name in one list (null = unranked). */
function scorer(user, g) {
  const L = priv.rankings[user][g];
  const N = L.sorted.length + L.bottom.length;
  const pos = new Map();
  L.sorted.forEach((nm, i) => pos.set(nm, { p: i, rank: i + 1 }));
  const mid = L.sorted.length + (L.bottom.length - 1) / 2;
  L.bottom.forEach((nm) => pos.set(nm, { p: mid, rank: null }));
  return (nm) => {
    const e = pos.get(nm);
    if (!e) { return null; }
    return { score: N > 1 ? 100 * (1 - e.p / (N - 1)) : 100, rank: e.rank, bottom: e.rank == null };
  };
}

function publicRanks(g, names) {
  const pool = names.filter((n) => covers(n.gender, g)).slice().sort((a, b) => b.r - a.r || games(b) - games(a));
  const m = new Map();
  pool.forEach((n, i) => m.set(n.name, { rank: i + 1, of: pool.length, r: n.r, games: games(n) }));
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
};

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
    kids.push(...['rank', 'list', 'dash', 'names'].map(link));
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
  if (ROUTES[key].private && !me) { location.hash = '#login'; return; }
  if (ROUTES[key].hideWhenIn && me) { location.hash = '#rank'; return; }
  renderNav();
  try {
    if (ROUTES[key].private && !priv) { await loadPrivate(); }
    await ROUTES[key].view();
  } catch (e) {
    if (e.status === 401) { me = null; priv = null; location.hash = '#login'; return; }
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

function pickWeighted(items, weight) {
  const ws = items.map(weight);
  let t = Math.random() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { t -= ws[i]; if (t <= 0) { return items[i]; } }
  return items[items.length - 1];
}

// Names from the last few pairs sit out, so nobody sees the same one again soon.
const VOTE_REST = 12;      // pairs
let recentVotes = [];

function nextPair(pool) {
  const w = (n) => 1 / Math.sqrt(1 + games(n));   // favour names with few votes
  const rest = Math.min(VOTE_REST * 2, Math.floor((pool.length - 2) / 2));
  recentVotes = rest > 0 ? recentVotes.slice(-rest) : [];
  const ready = pool.filter((n) => !recentVotes.includes(n.name));
  const a = pickWeighted(ready, w);
  const b = pickWeighted(ready.filter((n) => n !== a), (n) => w(n) * Math.exp(-Math.abs(n.r - a.r) / 250));
  recentVotes.push(a.name, b.name);
  return shuffle2(a, b);
}

function card(n, onPick, key, badge) {
  return h('button', { type: 'button', class: 'pick', onclick: onPick },
    h('span', { class: 'nm' }, n.name),
    h('span', { class: 'meta' }, metaLine(n) || ' '),
    h('span', { class: 'row' }, badge || (n.new ? h('span', { class: 'tag new' }, 'NEW') : null), genderTag(n.gender)),
    key ? h('kbd', {}, key) : null);
}

async function viewVote() {
  if (!pub) { await loadPublic(); }
  const flash = h('p', { class: 'flash note' }, ' ');
  const stage = h('div');
  const draw = () => {
    const pool = pub.names.filter((n) => covers(n.gender, gender));
    if (pool.length < 2) {
      stage.replaceChildren(h('p', {}, 'Not enough names yet - ', h('a', { href: '#add' }, 'add one'), '.'));
      return;
    }
    const [a, b] = nextPair(pool);
    const vote = async (win, lose) => {
      if (!settled()) { return; }
      // Optimistic: same Elo as the server, so the next pair is drawn from fresh ratings.
      const exp = 1 / (1 + 10 ** ((lose.r - win.r) / 400));
      const d = ELO_K * (1 - exp);
      win.r += d; lose.r -= d; win.w = (win.w || 0) + 1; lose.l = (lose.l || 0) + 1;
      sessionVotes += 1;
      flash.textContent = `${win.name} over ${lose.name} · ${sessionVotes} vote${sessionVotes === 1 ? '' : 's'} this visit`;
      flash.className = 'flash note';
      draw();
      try { await api('/vote', { winner: win.name, loser: lose.name }); }
      catch (e) { flash.textContent = e.message; flash.className = 'flash err'; }
    };
    stage.replaceChildren(
      h('div', { class: 'versus' },
        card(a, () => vote(a, b), '← or 1'),
        h('span', { class: 'vs' }, 'OR'),
        card(b, () => vote(b, a), '→ or 2')),
      h('div', { class: 'row spread' },
        h('button', { type: 'button', class: 'btn ghost small', onclick: draw }, 'Skip pair'),
        h('a', { href: '#add', class: 'note' }, 'Missing a name? Add it')));
    keyHandler = (e) => {
      if (e.target.closest('input, select, textarea')) { return; }
      if (e.key === 'ArrowLeft' || e.key === '1') { vote(a, b); }
      if (e.key === 'ArrowRight' || e.key === '2') { vote(b, a); }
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
        h('td', { class: 'num' }, Math.round(n.r)),
        h('td', { class: 'num' }, n.w || 0),
        h('td', { class: 'num' }, n.l || 0)))))));
  };
  setView(panel(null,
    h('div', { class: 'row spread' }, h('h2', { style: 'margin:0' }, 'Public leaderboard'),
      genderSeg(draw)),
    h('p', { class: 'note' }, `${pub.votes} votes so far. Scores start at 1500 and move with every head-to-head.`),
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
      location.hash = '#rank';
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
 * bottom-quartile mark: losing it sends the name to the unsorted bottom bin.
 *
 * A name in progress is { name, above, below, comps, bottom? }: it belongs
 * somewhere after `above` and before `below` (null = end of the list). Those
 * are names, not positions, so they stay right while other names are placed.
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

/** Where c goes ('bottom' or an insert position), or null if it needs more picks. */
function spotFor(c, S) {
  if (c.bottom) { return 'bottom'; }
  const { lo, hi } = rangeOf(c, S);
  return lo >= hi ? lo : null;
}

const asksCut = (c, S) => c.comps === 0 && S.length >= CUTOFF_MIN;

function picksLeft(c, S) {
  const { lo, hi } = rangeOf(c, S);
  return Math.ceil(Math.log2(hi - lo + 1));
}

/** The least recently shown name that is a fair next question for c. */
function rivalFor(c, L) {
  const S = L.sorted;
  let { lo, hi } = rangeOf(c, S);
  if (asksCut(c, S)) {
    const cut = Math.min(S.length - 1, Math.ceil(0.75 * (S.length + L.bottom.length + 1)) - 1);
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
function nextQuestion(active, L, draining) {
  const all = active.map((c) => ({ c, name: c.name, rival: rivalFor(c, L) }));
  const rested = (o) => Math.min(age(o.name), age(o.rival));
  let ok = all.filter((o) => rested(o) > REST);
  if (!ok.length) {
    const best = Math.max(...all.map(rested));
    ok = all.filter((o) => rested(o) === best);
  }
  if (draining) {   // even them out, so the last name isn't left to finish alone
    const most = Math.max(...ok.map((o) => picksLeft(o.c, L.sorted)));
    ok = ok.filter((o) => picksLeft(o.c, L.sorted) === most);
  }
  const { c, name, rival } = pickAny(ok);
  tick += 1;
  lastShown.set(name, tick);
  lastShown.set(rival, tick);
  return { name, rival, cut: asksCut(c, L.sorted) };
}

function answered(c, { rival, cut }, wins) {
  const next = { ...c, comps: c.comps + 1 };
  if (wins) { next.below = rival; }
  else if (cut) { next.bottom = true; }
  else { next.above = rival; }
  return next;
}

function queueFor(g) {
  const L = myLists()[g];
  const placed = new Set([...L.sorted, ...L.bottom]);
  return priv.names.filter((n) => n.status === 'family' && covers(n.gender, g) && !placed.has(n.name));
}

/** Drop names that can't be placed any more, restart ones whose bounds moved, top up at random. */
function refill(active, queue, L) {
  const waiting = new Set(queue.map((n) => n.name));
  const kept = active.filter((c) => waiting.delete(c.name))
    .map((c) => (c.bottom || rangeOf(c, L.sorted) ? c : fresh(c.name)));
  const pool = [...waiting];
  while (kept.length < POOL && pool.length) {
    kept.push(fresh(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]));
  }
  return { active: kept, draining: !pool.length };
}

function fresh(name) { return { name, above: null, below: null, comps: 0 }; }

// Names in progress are kept on this device, so closing the page loses no picks.
function progressKey() { return `bn.progress.${me}.${gender}`; }

function loadProgress() {
  try {
    const str = (v) => v == null || typeof v === 'string';
    return JSON.parse(store(progressKey()) || '[]')
      .filter((c) => c && typeof c.name === 'string' && str(c.above) && str(c.below) && Number.isInteger(c.comps));
  } catch (e) { return []; }
}

let ranking = null;        // { user, gender, active, question, hist }, survives re-renders

async function viewRank() {
  const head = h('div', { class: 'row spread' },
    h('h2', { style: 'margin:0' }, `${cap(me)}'s ranker`),
    genderSeg(viewRank));
  const stage = h('div');
  const msg = h('p', { class: 'flash note' }, ' ');
  setView(panel(null, head, stage, msg));

  const L = myLists()[gender];
  const queue = queueFor(gender);
  if (!ranking || ranking.gender !== gender || ranking.user !== me) {
    ranking = { user: me, gender, active: loadProgress(), question: null, hist: [] };
  }
  const R = ranking;
  const { active, draining } = refill(R.active, queue, L);
  R.active = active;
  const keep = () => store(progressKey(), JSON.stringify(R.active.filter((c) => c.comps)));
  const swap = (c) => { R.active = R.active.map((x) => (x.name === c.name ? c : x)); keep(); };
  const forget = (nm) => { R.hist = R.hist.filter((e) => e.before.name !== nm); };

  if (!active.length) {
    keyHandler = null;
    stage.replaceChildren(
      h('p', { style: 'margin:14px 0' }, `Every ${gender} name is placed: ${L.sorted.length} sorted, ${L.bottom.length} in the bottom bin.`),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: '#list' }, 'See my list'),
        h('a', { class: 'btn', href: '#names' }, 'Add more names')));
    return;
  }

  // One at a time: a name placed here can land inside another one's range.
  const ready = active.find((c) => spotFor(c, L.sorted) !== null);
  if (ready) {
    const spot = spotFor(ready, L.sorted);
    keyHandler = null;
    stage.replaceChildren(h('p', { class: 'note', style: 'margin:14px 0' }, 'Saving…'));
    try {
      const r = await api('/private/place', {
        gender: R.gender, name: ready.name, position: spot, comparisons: ready.comps,
        after: spot === 'bottom' || spot === 0 ? null : L.sorted[spot - 1],
      });
      // The server's copy wins: it already includes anything another tab did.
      L.sorted = r.list.sorted;
      L.bottom = r.list.bottom;
      const at = L.sorted.indexOf(ready.name);
      lastPlaced = at < 0 ? `${ready.name} → bottom bin` : `${ready.name} → #${at + 1} of ${L.sorted.length}`;
      R.active = R.active.filter((c) => c !== ready);
      forget(ready.name);
      if (ranking === R && R.gender === gender) { keep(); }
    } catch (e) {
      // Keep the answers: the same save can be retried without re-ranking.
      stage.replaceChildren(
        h('p', { class: 'err', style: 'margin:14px 0' }, `Couldn't save ${ready.name}: ${e.message}`),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onclick: () => viewRank() }, 'Try again'),
          h('button', { type: 'button', class: 'btn ghost', onclick: () => {
            swap(fresh(ready.name)); forget(ready.name); viewRank();
          } }, 'Start this name over')));
      return;
    }
    // They may have moved to another page or list while it saved.
    return route() === 'rank' && ranking === R && R.gender === gender ? viewRank() : undefined;
  }

  // Kept as names, never as objects that a data reload replaces, and with
  // fixed sides, so a re-render doesn't swap them.
  let q = R.question;
  if (!q || !active.some((c) => c.name === q.name) || !L.sorted.includes(q.rival)) {
    q = nextQuestion(active, L, draining);
    q.sides = shuffle2(q.name, q.rival);
    R.question = q;
  }
  const cand = active.find((c) => c.name === q.name);
  const byName = new Map(priv.names.map((n) => [n.name, n]));
  const [left, right] = q.sides.map((nm) => byName.get(nm) || { name: nm, gender });
  const choose = (picked) => {
    if (!settled()) { return; }
    R.hist.push({ before: cand, question: q });
    R.question = null;
    swap(answered(cand, q, picked.name === q.name));
    viewRank();
  };
  const undo = () => {
    const last = R.hist.pop();
    if (!last) { return; }
    swap(last.before);
    R.question = last.question;
    viewRank();
  };
  const skip = () => { R.question = null; viewRank(); };
  keyHandler = (e) => {
    if (e.target.closest('input, select, textarea')) { return; }
    if (e.key === 'ArrowLeft' || e.key === '1') { choose(left); }
    if (e.key === 'ArrowRight' || e.key === '2') { choose(right); }
    if (e.key === 'Backspace' || e.key === 'u') { undo(); }
  };
  stage.replaceChildren(
    h('p', { style: 'margin-top:8px' }, 'Which do you like more? ',
      h('span', { class: 'note' }, `${queue.length} name${queue.length === 1 ? '' : 's'} left to place`)),
    h('div', { class: 'versus' },
      card(left, () => choose(left), '← or 1'),
      h('span', { class: 'vs' }, 'OR'),
      card(right, () => choose(right), '→ or 2')),
    h('div', { class: 'row spread' },
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn small', onclick: undo, disabled: !R.hist.length }, 'Undo'),
        h('button', { type: 'button', class: 'btn ghost small', onclick: skip }, 'Skip pair')),
      h('span', { class: 'note' }, `${L.sorted.length} sorted · ${L.bottom.length} bottom`)));
  msg.textContent = lastPlaced ? `Saved: ${lastPlaced}` : ' ';
  shown();
}

let lastPlaced = '';

// ---------------------------------------------------------------- private: my list

async function viewList() {
  keyHandler = null;
  const body = h('div');
  const draw = () => {
    const L = myLists()[gender];
    const queue = queueFor(gender);
    const rerank = (nm) => async () => {
      await api('/private/rerank', { gender, name: nm });
      L.sorted = L.sorted.filter((x) => x !== nm);
      L.bottom = L.bottom.filter((x) => x !== nm);
      draw();
    };
    const item = (nm, n) => h('li', {}, h('span', { class: 'n' }, n), h('span', { class: 'nm' }, nm),
      h('button', { type: 'button', class: 'btn ghost small', onclick: rerank(nm), title: 'Take it out and rank it again' }, 'Re-rank'));
    body.replaceChildren(
      h('h3', {}, `Sorted (${L.sorted.length})`),
      L.sorted.length ? h('ol', { class: 'names' }, L.sorted.map((nm, i) => item(nm, `#${i + 1}`)))
        : h('p', { class: 'note' }, 'Nothing yet - ', h('a', { href: '#rank' }, 'start ranking'), '.'),
      h('h3', {}, `Bottom bin (${L.bottom.length})`),
      h('p', { class: 'note', style: 'margin-bottom:6px' }, 'Lost to the bottom-quartile mark, so not sorted further. Re-rank to rescue one.'),
      L.bottom.length ? h('ul', { class: 'names' }, L.bottom.map((nm) => item(nm, '·'))) : h('p', { class: 'note' }, 'Empty.'),
      h('h3', {}, `Not ranked yet (${queue.length})`),
      queue.length ? h('p', {}, queue.map((n) => n.name).join(', '), ' · ', h('a', { href: '#rank' }, 'rank them'))
        : h('p', { class: 'note' }, 'All done.'));
  };
  setView(panel(null, h('div', { class: 'row spread' }, h('h2', { style: 'margin:0' }, `${cap(me)}'s ${gender} list`),
    genderSeg(() => viewList())), body));
  draw();
}

// ---------------------------------------------------------------- private: dashboard

function spearman(pairs) {
  // Pearson on the 0-100 scores; with ties from the bottom bin this is
  // the usual rank-correlation approximation.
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
      `Ben ${best.ben.rank ? '#' + best.ben.rank : 'bottom bin'} · Sarah ${best.sarah.rank ? '#' + best.sarah.rank : 'bottom bin'}`);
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
    const rows = priv.names.filter((n) => n.status === 'family' && covers(n.gender, g)).map((n) => {
      const ben = sb(n.name), sarah = ss(n.name);
      const sc = [ben, sarah].filter(Boolean).map((v) => v.score);
      return { name: n.name, ben, sarah, combined: sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null,
        both: !!(ben && sarah), pub: pr.get(n.name) };
    });
    const total = rows.length;
    const progress = (u) => {
      const L = priv.rankings[u][g];
      return [L.sorted.length + L.bottom.length, L.bottom.length];
    };
    const [bp, bb] = progress('ben'), [sp, sbb] = progress('sarah');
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
    const fmtRank = (v) => (v ? (v.rank ? `#${v.rank}` : 'bottom') : '—');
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
        tile('Ben ranked', `${bp}/${total}`, `${bb} in bottom bin`, total ? bp / total : 0),
        tile('Sarah ranked', `${sp}/${total}`, `${sbb} in bottom bin`, total ? sp / total : 0),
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
      h('p', { class: 'note', style: 'margin-top:8px' }, 'Combined = average of each person\'s 0-100 score (100 = top of their list; bottom-bin names share the middle of the bin).'));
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
        msg.textContent = r.existed ? (r.promoted ? `${r.name} moved into the family list.` : `${r.name} is already there.`) : `${r.name} added - it's waiting in both rankers.`;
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
        return h('tr', {}, h('td', {}, n.name, n.addedBy === 'public' ? h('span', { class: 'note' }, ' (public)') : null),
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

// ---------------------------------------------------------------- boot

window.addEventListener('hashchange', render);

(async () => {
  try { me = (await api('/me')).user; } catch (e) { me = null; }
  render();
})();
