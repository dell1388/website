// Routine tracker page. Talks to /routine/api/ (see server/app.py).
(() => {
  'use strict';
  const API = '/routine/api';
  const view = document.getElementById('view');

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) n.append(k);
    return n;
  }

  async function api(method, path, body) {
    const r = await fetch(API + path, {
      method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || r.status); e.status = r.status; throw e; }
    return data;
  }

  function clock(iso) {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
  }

  function meta(it) {
    const bits = [];
    if (it.kind === 'weekly') bits.push(`${it.count}/${it.target} this week`);
    if (it.kind === 'interval') {
      bits.push(it.due ? 'due today' : 'not due today');
      if (it.last) bits.push(`last ${it.last.slice(5)}`);
    }
    if (it.state === 'skip') bits.push('skipped');
    else if (it.at) bits.push(`at ${clock(it.at)}${it.state === 'late' ? ' (late)' : ''}`);
    if (it.streak && it.kind !== 'weekly') bits.push(`streak ${it.streak}`);
    if (it.streak && it.kind === 'weekly') bits.push(`${it.streak} wk streak`);
    return bits.join(' · ');
  }

  async function act(habit, action) {
    try { await api('POST', '/check', { habit, action }); await load(); }
    catch (e) { if (e.status === 401) return showLogin(); alert('Could not save: ' + e.message); }
  }

  function todayPanel(items) {
    const p = el('section', { class: 'panel' }, el('h2', {}, 'TODAY'));
    for (const it of items) {
      const cls = ['item', it.state || '', !it.due && !it.state ? 'notdue' : ''].join(' ');
      const mark = { done: '✓', late: '✓', skip: '–' }[it.state] || '';
      p.append(el('div', { class: cls },
        el('button', { class: 'box', 'aria-label': `${it.name}: ${it.state || 'not done'}`,
          onclick: () => act(it.id, it.state ? 'undo' : 'done') }, mark),
        el('div', { class: 'txt' }, el('div', { class: 'name' }, it.name), el('div', { class: 'meta' }, meta(it))),
        it.state ? null : el('button', { class: 'more', onclick: () => act(it.id, 'skip') }, 'skip')));
    }
    return p;
  }

  function historyPanel(order, today, history) {
    const names = Object.fromEntries(today.map(i => [i.id, i.short]));
    const g = el('div', { class: 'grid' });
    for (const hid of order) {
      g.append(el('div', { class: 'lbl' }, names[hid]));
      history[hid].forEach((d, i) => {
        const last = i === history[hid].length - 1;
        let c = 'cell';
        if (d.state) c += ' ' + d.state;
        else if (!d.due) c += ' nd';
        else if (!last) c += ' miss';
        if (last) c += ' today';
        g.append(el('div', { class: c, title: `${d.day}: ${d.state || (d.due ? 'missed' : 'not due')}` }));
      });
    }
    return el('section', { class: 'panel' }, el('h2', {}, 'LAST 4 WEEKS'), g,
      el('p', { class: 'legend' }, 'green done · gold late · grey skipped · red missed · outline not due'));
  }

  async function load() {
    try {
      const s = await api('GET', '/state');
      document.getElementById('date').textContent = new Date(s.now).toLocaleDateString([],
        { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Chicago' });
      view.replaceChildren(todayPanel(s.today), historyPanel(s.order, s.today, s.history));
    } catch (e) {
      if (e.status === 401) return showLogin();
      view.replaceChildren(el('section', { class: 'panel' }, el('p', { class: 'err' }, 'Tracker is offline: ' + e.message)));
    }
  }

  function showLogin() {
    const input = el('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Password', placeholder: 'password' });
    const err = el('p', { class: 'err' });
    const form = el('form', { class: 'login', onsubmit: async ev => {
      ev.preventDefault();
      try { await api('POST', '/login', { password: input.value }); load(); }
      catch (e) { err.textContent = e.status === 403 ? 'Wrong password.' : 'Could not sign in.'; }
    } }, input, el('button', { class: 'btn', type: 'submit' }, 'SIGN IN'));
    view.replaceChildren(el('section', { class: 'panel' }, el('h2', {}, 'SIGN IN'), form, err));
    input.focus();
  }

  load();
  setInterval(() => { if (!document.hidden && !document.querySelector('form.login')) load(); }, 60000);
})();
