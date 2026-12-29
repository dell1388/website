import { TILE } from '../world/world.js';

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
    this.reloadFill = $('#reloadFill');
    this.reloadLabel = $('#reloadLabel');
    this.speedFill = $('#speedFill');
    this.armorFill = $('#armorFill');
    this.armorLabel = $('#armorLabel');
    this.objectives = $('#objectives');
    this.statLine = $('#statLine');
    this.toast = $('#toast');
    this.currentRoom = null;
    this.toastT = 0;
    this._buildObjectives();
    this.log = { dealt: [], taken: [] };
    this.logPanel = $('#hitLog');
    const btn = $('#logBtn');
    if (this.logPanel && btn) {
      const show = (on) => { this.logPanel.classList.toggle('hidden', !on); btn.setAttribute('aria-pressed', String(on)); btn.classList.toggle('off', !on); };
      show(!window.matchMedia('(max-width: 760px)').matches);        // on a phone it waits for a tap
      this.toggleLog = () => show(this.logPanel.classList.contains('hidden'));
      btn.addEventListener('click', () => { this.toggleLog(); btn.blur(); });
    }
  }

  /** Newest first, five a side. `side`: 'dealt' or 'taken'; `line` from logLine(). */
  logHit(side, line) {
    const list = this.log[side], ul = $(side === 'dealt' ? '#logDealt' : '#logTaken');
    list.unshift(line);
    list.length = Math.min(list.length, 5);
    if (!ul) { return; }
    ul.replaceChildren(...list.map((h) => {
      const li = document.createElement('li'), row = (cls, value) => { const s = document.createElement('span'); s.className = cls; s.textContent = value; li.append(s); };
      li.className = h.tone;
      row('who', h.name); row('what', h.outcome); row('why', h.why);
      return li;
    }));
  }

  _buildObjectives() {
    if (!this.objectives) { this.rows = new Map(); return; }
    this.objectives.innerHTML = '';
    this.rows = new Map();
    for (const t of this.world.targets) {
      const li = document.createElement('li');
      li.className = 'obj' + (t.locked ? ' locked' : '') + (t.visited ? ' visited' : '');
      li.innerHTML = `<span class="pip" style="--pip:${t.accent}"></span>
        <span class="obj-name">${t.label}</span>
        <span class="obj-state">${t.locked ? 'locked' : t.visited ? 'seen' : 'new'}</span>`;
      if (t.href) {
        li.tabIndex = 0;
        li.title = 'Jump straight to ' + t.label;
        li.addEventListener('click', () => { location.href = t.href; });
        li.addEventListener('keydown', (e) => { if (e.key === 'Enter') { location.href = t.href; } });
      }
      this.objectives.appendChild(li);
      this.rows.set(t.id, li);
    }
  }

  markOpen(t) {
    const li = this.rows.get(t.id);
    if (!li) { return; }
    li.classList.add('open');
    li.querySelector('.obj-state').textContent = 'open';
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
    const land = world.countryAt(tank.x, tank.y);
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

    const r = tank.reload > 0 ? 1 - tank.reload / tank.reloadSpan : 1;
    if (this.reloadFill) {
      this.reloadFill.style.transform = `scaleX(${r})`;
      this.reloadFill.classList.toggle('ready', r >= 1);
    }
    const clip = tank.spec && tank.spec.clip;
    text(this.reloadLabel, clip
      ? (tank.clipRefill ? `NEW CLIP · ${tank.reloadLeft}` : `CLIP ${tank.clipLeft}/${clip.size} · ${r >= 1 ? 'READY' : tank.reloadLeft}`)
      : (r >= 1 ? 'SHELL READY' : `RELOADING · ${tank.reloadLeft}`));
    const armor = tank.dead ? 0 : tank.hp / tank.maxHp;
    if (this.armorFill) {
      this.armorFill.style.transform = `scaleX(${armor})`;
      this.armorFill.classList.toggle('low', armor <= 0.4);
    }
    const nm = tank.spec ? tank.spec.name.toUpperCase() + ' · ' : '';
    text(this.armorLabel, nm + (tank.dead ? 'KNOCKED OUT' : tank.noteT > 0 ? tank.note : `${Math.ceil(tank.hp).toLocaleString('en-US')} / ${tank.maxHp.toLocaleString('en-US')} HP`));
    if (this.speedFill) { this.speedFill.style.transform = `scaleX(${Math.min(1, tank.speed01)})`; }

    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0 && this.toast) { this.toast.classList.remove('show'); }
    }

    if (state.stats && this.statLine) {
      const acc = state.stats.shots ? Math.round((state.stats.hits / state.stats.shots) * 100) : 0;
      const km = (state.stats.distance / TILE / 25).toFixed(2);
      text(this.statLine, `ACC ${acc}%  ·  ${state.stats.shots} FIRED  ·  ${km} KM`);
    }
  }
}
