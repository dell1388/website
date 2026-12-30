/* The review page of Vehicle Spotter's pool. What players sent goes on the page as
 * text nodes only (el), never as HTML, and the page's own rules (app.py,
 * PAGE_HEADERS) allow no scripts but the site's and no pictures but Wikimedia's. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const REASONS = { photo: 'photo does not match', name: 'name is wrong', duplicate: 'duplicate of another entry', other: 'something else' };
  const EMPTY = { waiting: 'Nothing is waiting.', approved: 'No fixes are live yet.', declined: 'Nothing declined.' };
  const ENTRIES = new Map((typeof VEHICLES !== 'undefined' ? VEHICLES : []).map((v) => [v.id, v]));
  let state = 'waiting', page = 0, sender = '', data = null, busy = false;

  function el(tag, cls, ...kids) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(...kids.filter((k) => k !== null && k !== undefined));
    return n;
  }

  function say(text, bad) {
    $('say').textContent = text;
    $('say').classList.toggle('bad', !!bad);
  }

  async function call(path, body) {
    const res = await fetch('api/' + path, body && {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'The server answered ' + res.status + '.');
    return out;
  }

  async function load() {
    try {
      data = await call('list?state=' + state + '&page=' + page + '&sender=' + encodeURIComponent(sender));
      if (!data.items.length && page > 0) { page--; return load(); }
      draw();
    } catch (e) { say(e.message, true); }
  }

  /* An entry with the live fixes on it, near enough to test names against. */
  function live(v) {
    const f = data.fixes, name = f.names[v.id], gone = (f.dropped[v.id] || []).slice();
    if (name && !name.keepOld) gone.push(v.name);
    return Object.assign({}, v, {
      name: name ? name.to : v.name,
      aliases: (v.aliases || []).filter((a) => !gone.some((g) => g.toLowerCase() === a.toLowerCase()))
        .concat(f.aliases[v.id] || [], name && name.keepOld ? [v.name] : []),
      rejected: gone
    });
  }

  function clashes(text, id) {
    if (typeof VSMatch === 'undefined') return [];
    return [...ENTRIES.values()].filter((v) => v.id !== id && !data.fixes.hidden[v.id])
      .map(live).filter((v) => VSMatch.check(text, v).verdict === 'correct').map((v) => v.name);
  }

  /* Letters from two alphabets in one name can look right and never match. */
  function mixed(text) {
    return /\p{Script=Latin}/u.test(text) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(text);
  }

  function what(f) {
    const val = () => el('span', 'val', f.value);
    switch (f.kind) {
      case 'name': return ['Rename to ', val(), f.keepOld ? ', and still accept the old name' : ', and stop accepting the old name'];
      case 'alias': return ['Also accept ', val()];
      case 'dropped': return ['Stop accepting ', val()];
      case 'image': return ['Remove the outlined picture'];
      case 'added': return ['Add the outlined picture'];
      default: return ['Take it out of the game: ' + (REASONS[f.value] || 'something else')];
    }
  }

  function picture(url, it, caption) {
    if (!/^https:\/\/(commons|upload)\.wikimedia\.org\//.test(url)) return null;
    const img = el('img');
    img.loading = 'lazy';
    img.alt = caption || '';
    img.src = url.replace(/([?&]width=)\d+/, '$1330');
    return el('figure', it ? 'it' : '', img, caption ? el('figcaption', '', caption) : null);
  }

  function button(text, cls, fn) {
    const b = el('button', 'btn ' + cls, text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }

  function card(f) {
    const v = ENTRIES.get(f.entry), now = v ? live(v) : null;
    const left = el('div', '', el('h2', '', now ? now.name : f.name), el('p', '', ...what(f)));
    if (now && f.kind !== 'image' && f.kind !== 'added') {
      left.append(el('p', 'quiet', 'Accepted now: ' + [now.name].concat(now.aliases).join(', ')));
    }
    if (f.kind === 'name' || f.kind === 'alias') {
      const also = state === 'waiting' ? clashes(f.value, f.entry) : [];
      if (also.length) left.append(el('p', 'warn', 'Also an answer for ' + also.slice(0, 4).join(', ') + (also.length > 4 ? ' and others' : '') + '.'));
      if (mixed(f.value)) left.append(el('p', 'warn', 'Mixes letters from two alphabets.'));
    }
    if (!f.known) left.append(el('p', 'warn', 'The game has no such entry any more.'));
    f.notes.forEach((n) => left.append(el('p', '', 'Note: “' + n + '”')));
    const when = new Date((state === 'waiting' ? f.at : f.decided) * 1000);
    left.append(el('p', 'quiet', (state === 'waiting' ? 'Sent ' : 'Decided ') + when.toLocaleString() +
      (f.votes > 1 ? ', by ' + f.votes + (f.votes >= 25 ? ' or more' : '') + ' players' : ', by ' + (f.senders[0] || 'a player').slice(0, 6))));

    const set = (to) => () => decide([f.id], to);
    const acts = el('div', 'acts');
    if (state === 'waiting') acts.append(button('Approve', 'go', set('approved')), button('Decline', '', set('declined')));
    else acts.append(button(state === 'approved' ? 'Undo' : 'Put back', '', set('waiting')));

    const pics = el('div', 'pics');
    const shots = v ? (v.images || []).map((i) => i.url) : [];
    if (f.kind === 'image' || f.kind === 'added') {
      if (!shots.includes(f.value)) shots.unshift(f.value);
      shots.sort((a, b) => (b === f.value) - (a === f.value));
      shots.slice(0, 6).forEach((u) => { const p = picture(u, u === f.value); if (p) pics.append(p); });
    } else if (state === 'waiting') {
      shots.slice(0, f.kind === 'hidden' ? 6 : 2).forEach((u) => { const p = picture(u); if (p) pics.append(p); });
    }
    return el('section', 'panel fix', left, acts, pics.childElementCount ? pics : null);
  }

  function draw() {
    document.querySelectorAll('.tabs button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.state === state));
      b.querySelector('b').textContent = data.counts[b.dataset.state];
    });
    const waiting = state === 'waiting';
    $('bar').hidden = !waiting || (!data.total && !sender);
    $('senderNo').hidden = !sender;
    const pick = $('sender');
    pick.replaceChildren(new Option('everyone', ''), ...data.senders.map(([who, n]) => new Option(who.slice(0, 6) + ' (' + n + ')', who)));
    if (sender && !data.senders.some((s) => s[0] === sender)) pick.append(new Option(sender.slice(0, 6) + ' (0)', sender));
    pick.value = sender;
    $('allYes').disabled = $('allNo').disabled = !data.items.length;
    $('list').replaceChildren(...(data.items.length ? data.items.map(card) : [el('p', '', EMPTY[state])]));
    $('pager').hidden = data.total <= data.size;
    $('where').textContent = 'Page ' + (page + 1) + ' of ' + Math.max(1, Math.ceil(data.total / data.size));
    $('prev').disabled = page === 0;
    $('next').disabled = (page + 1) * data.size >= data.total;
  }

  async function act(fn, done) {
    if (busy) return;
    busy = true;
    try { const n = (await fn()).changed; say(done(n)); await load(); }
    catch (e) { say(e.message, true); }
    busy = false;
  }

  function decide(ids, to) {
    const word = { approved: 'live for everyone', declined: 'declined', waiting: 'back in the pool' }[to];
    return act(() => call('decide', { ids: ids, state: to }), (n) => n + (n === 1 ? ' fix ' : ' fixes ') + word + '.');
  }

  function all(to, word) {
    const ids = data.items.map((f) => f.id);
    if (window.confirm(word + ' all ' + ids.length + ' shown here?')) decide(ids, to);
  }

  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    state = b.dataset.state; page = 0; sender = ''; say(''); load();
  }));
  $('sender').addEventListener('change', (e) => { sender = e.target.value; page = 0; load(); });
  $('allYes').addEventListener('click', () => all('approved', 'Approve'));
  $('allNo').addEventListener('click', () => all('declined', 'Decline'));
  $('senderNo').addEventListener('click', () => {
    if (window.confirm('Decline everything waiting that only this sender sent?')) {
      const who = sender;
      sender = ''; page = 0;
      act(() => call('decline-sender', { sender: who }), (n) => n + ' declined.');
    }
  });
  $('prev').addEventListener('click', () => { page--; load(); window.scrollTo(0, 0); });
  $('next').addEventListener('click', () => { page++; load(); window.scrollTo(0, 0); });
  $('export').addEventListener('click', () => {
    navigator.clipboard.writeText(JSON.stringify(data.fixes, null, 2))
      .then(() => say('Copied.'), () => say('The browser would not copy it.', true));
  });
  load();
})();
