import { KMH } from '../content/tanks.js';

const PX_KM = 8000;                        // px of world to the kilometre

const $ = (sel) => document.querySelector(sel);
/** The HUD is optional furniture: never die because a node went missing. */
const text = (node, value) => { if (node) { node.textContent = value; } };

/** What to call the ground between the rooms. */
const PLACES = {
  east: ['The East Bank', 'snow, pines and Soviet heavies'],
  rear: ['The Rear', 'nobody shoots at you here, unless you just hit them'],
  outskirts: ['The Outskirts', 'no shelter yet: the rear starts at the dashed line'],
  front: ['The Ruins', 'follow the painted arrows and the signposts'],
};

export class HUD {
  constructor(world) {
    this.world = world;
    this.roomName = $('#roomName');
    this.roomBlurb = $('#roomBlurb');
    this.speedArc = $('#speedArc');
    this.speedNeedle = $('#speedNeedle');
    this.speedNum = $('#speedNum');
    this.speedTop = $('#speedTop');
    this.tankName = $('#tankName');
    this.armorFill = $('#armorFill');
    this.armorLabel = $('#armorLabel');
    this.statLine = $('#statLine');
    this.toast = $('#toast');
    this.currentRoom = null;
    this.toastT = 0;
    this.log = { dealt: [], taken: [] };
    this.logFoot = 60;                     // px from the top: how far down the hit log and buttons reach
    const measure = () => { this.logFoot = this.logPanel ? Math.max(60, this.logPanel.getBoundingClientRect().bottom) : 60; };
    this._measure = measure;
    addEventListener('resize', measure);
    this.logPanel = $('#hitLog');
    const btn = $('#logBtn');
    if (this.logPanel && btn) {
      const show = (on) => { this.logPanel.classList.toggle('hidden', !on); btn.setAttribute('aria-pressed', String(on)); btn.classList.toggle('off', !on); measure(); };
      show(!window.matchMedia('(max-width: 760px)').matches);        // on a phone it waits for a tap
      this.toggleLog = () => show(this.logPanel.classList.contains('hidden'));
      btn.addEventListener('click', () => { this.toggleLog(); btn.blur(); });
    }
  }

  /**
   * Newest first, five a side (`side`: 'dealt' or 'taken'), as in Garrison: a tank and the damage. Hits in a row on
   * one tank (or from one) share a line, until another comes between them or somebody is destroyed. Each hit, with the
   * plate it met, shows with the mouse on the line, or at a tap on it.
   */
  logHit(side, tank, hit) {
    const list = this.log[side], last = list[0];
    if (last && last.tank === tank && !last.hits[0].dead) { last.hits.unshift(hit); } else { list.unshift({ tank, name: tank.spec.name, hits: [hit] }); list.length = Math.min(5, list.length); }
    this._list(side);
    this._measure();
  }

  _list(side) {
    const ul = $(side === 'dealt' ? '#logDealt' : '#logTaken');
    if (ul) { ul.replaceChildren(...this.log[side].map((line) => this._line(line))); }
  }

  _line(line) {
    const { name, hits } = line, sum = hits.reduce((s, h) => s + h.damage, 0);
    const el = (tag, value, cls = '') => { const e = document.createElement(tag); e.textContent = value; e.className = cls; return e; };
    const n = Math.round, num = (v) => n(v).toLocaleString('en-US');
    const li = el('li', '', hits[0].dead ? 'in dead' : sum ? 'in' : 'out'), who = el('b', name), more = el('div', '', 'more');
    if (hits.length > 1) { who.append(el('small', `×${hits.length}`)); }
    if (hits[0].dead) { who.prepend(el('u', '✕')); }
    const shell = hits.find((h) => !h.ram);
    if (shell) { for (const t of ['damage', 'hit', 'armor', 'angle', 'worth', 'shell']) { more.append(el('span', t)); } }
    for (const h of hits.slice(0, 12)) {
      const skip = h.result === 'ricochet', what = h.damage ? `${num(h.damage)}${h.dead ? ', destroyed' : ''}` : skip ? 'ricochet' : 'blocked';
      if (h.ram) { more.append(el('i', what, 'in first'), el('i', `rammed at ${n(h.speed)} km/h, ${n(h.tons[0])} t into ${n(h.tons[1])} t`, 'in wide')); continue; }
      const row = [what, `${h.where} ${h.face}${h.hidden ? ', over cover' : ''}`, `${n(h.mm)} mm`, `${n((h.slant * 180) / Math.PI)}°`, skip ? 'too steep' : `${num(h.worth)} mm`, `${n(h.roll || h.pen)} mm`];
      row.forEach((t, i) => more.append(el('i', t, `${h.damage ? 'in' : 'out'}${i ? '' : ' first'}`)));
    }
    if (shell) { more.append(el('em', `${shell.gun}, from ${n(shell.far)} m`)); }
    li.append(who, el('i', num(sum)), more);
    li.classList.toggle('open', Boolean(line.open));
    li.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') { return; }                     // the mouse only has to point
      const open = !line.open;
      for (const q of [...this.log.dealt, ...this.log.taken]) { q.open = false; }
      line.open = open;
      this._list('dealt'); this._list('taken');
    });
    return li;
  }

  showToast(title, sub) {
    if (!this.toast) { return; }
    this.toast.innerHTML = `<strong>${title}</strong><em>${sub || ''}</em>`;
    this.toast.classList.add('show');
    this.toastT = 2.6;
  }

  update(dt, state) {
    const { tank, world } = state;
    const room = world.roomAtPx(tank.x, tank.y);
    const land = world.inLair(tank) ? world.lair : world.countryAt(tank.x, tank.y);
    const place = room || (land && !(land.id === 'meadows' && tank.y < world.safeY) && land) || (world.isEast(tank) ? 'east' : tank.y > world.safeY ? 'rear' : tank.y > world.frontY + 80 ? 'outskirts' : 'front');
    if (place !== this.currentRoom) {
      this.currentRoom = place;
      if (room) {
        text(this.roomName, room.name);
        text(this.roomBlurb, room.blurb || '');
        this.showToast(room.name, room.blurb);
        state.registry.emit('room:enter', room);
      } else {
        const [name, blurb] = PLACES[place] || [place.name, place.blurb];
        text(this.roomName, name);
        text(this.roomBlurb, blurb);
      }
    }

    const armor = tank.dead ? 0 : tank.hp / tank.maxHp;
    if (this.armorFill) {
      this.armorFill.style.transform = `scaleX(${armor})`;
      this.armorFill.classList.toggle('low', armor <= 0.4);
    }
    if (this.tankName && tank.spec && this.shown !== tank.spec) {
      this.shown = tank.spec;
      text(this.tankName, tank.spec.name);
      text(this.speedTop, Math.round(tank.spec.speed * KMH));
    }
    text(this.armorLabel, (tank.dead ? 'KNOCKED OUT' : tank.noteT > 0 ? tank.note : `${Math.ceil(tank.hp).toLocaleString('en-US')} / ${tank.maxHp.toLocaleString('en-US')} HP`));
    // the dial: half a turn from standing still to this tank's top speed
    const pace = tank.dead ? 0 : Math.min(1, tank.speed01), kmh = Math.round(tank.dead ? 0 : Math.abs(tank.speed) * KMH);
    if (this.kmh !== kmh) { this.kmh = kmh; text(this.speedNum, kmh); }
    if (this.speedArc) { this.speedArc.style.strokeDashoffset = 100 - pace * 100; }
    if (this.speedNeedle) { this.speedNeedle.style.transform = `rotate(${pace * 180}deg)`; }

    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0 && this.toast) { this.toast.classList.remove('show'); }
    }

    if (state.stats && this.statLine) {
      const acc = state.stats.shots ? Math.round((state.stats.hits / state.stats.shots) * 100) : 0;
      const km = (state.stats.distance / PX_KM).toFixed(2);
      text(this.statLine, `ACC ${acc}%  ·  ${state.stats.shots} FIRED  ·  ${km} KM`);
    }
  }
}
