/*
 * THE MARKERS OVER THE TANKS, ONE OVER ANOTHER
 * ============================================
 * Each hangs over its own tank wherever that is; where two meet, the nearer tank's lies on top (the owner, January 2027). What lies under it is cut away
 * along its outline, mark, name and bar, so that nothing of a farther one shows through between the letters, and no box is needed behind them.
 */
/** A tank has to be this much nearer than the one before it, as a share of the way, to change places: two side by side would flicker. */
const SURE = 0.94;
/** px left clear round what lies on top; and how far a marker may reach past its own box: long names do. */
const GAP = 2.5, PAST = 90;

export class Pile {
  order = [];

  /** `shown`: [{ f, at }] in any order, `at` where its marker hangs, px; `far(f)`: how far off it is. */
  lay(shown, far) {
    const at = new Map(shown.map((q) => [q.f, q.at])), o = this.order = this.order.filter((f) => at.has(f)), had = new Set(o), d = new Map(shown.map((q) => [q.f, far(q.f)]));
    // one that has just come into the picture takes its right place at once; after that it has to be clearly nearer
    for (const { f } of shown) { if (!had.has(f)) { const i = o.findIndex((g) => d.get(g) > d.get(f)); o.splice(i < 0 ? o.length : i, 0, f); } }
    for (let n = 0, moved = true; moved && n < o.length; n++) { moved = false; for (let i = 1; i < o.length; i++) { if (d.get(o[i]) < d.get(o[i - 1]) * SURE) { [o[i - 1], o[i]] = [o[i], o[i - 1]]; moved = true; } } }
    const above = [];
    o.forEach((f, i) => {
      const { tag } = f, [x, y] = at.get(f), own = this._rows(tag), z = o.length - i; if (tag.z !== z) { tag.z = z; tag.el.style.zIndex = z; }
      const holes = above.filter((r) => r[0] < x + own.x1 && r[2] > x + own.x0 && r[1] < y + own.y1 && r[3] > y + own.y0).map((r) => [Math.round(r[0] - x), Math.round(r[1] - y), Math.round(r[2] - x), Math.round(r[3] - y)]);
      const clip = holes.length ? this._without(holes, own) : ''; if (tag.clip !== clip) { tag.clip = clip; tag.el.style.clipPath = clip; }
      for (const r of own.rows) { above.push([x + r[0] - GAP, y + r[1] - GAP, x + r[2] + GAP, y + r[3] + GAP]); }
    });
  }

  /** Where its three rows are within it: measured when what they say has changed. */
  _rows(tag) {
    const key = `${tag.kind}|${tag.name.textContent}|${tag.info.textContent}|${tag.el.className}|${innerWidth}|${document.fonts?.status}`; if (tag.rowsOf === key) { return tag.rows; } tag.rowsOf = key;
    const b = tag.el.getBoundingClientRect(), rows = [tag.mark, tag.name, tag.info, tag.hp.parentNode].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r) => [r.left - b.left, r.top - b.top, r.right - b.left, r.bottom - b.top]);
    return (tag.rows = { rows, x0: Math.min(...rows.map((r) => r[0])), y0: Math.min(...rows.map((r) => r[1])), x1: Math.max(...rows.map((r) => r[2])), y1: Math.max(...rows.map((r) => r[3])) });
  }

  /** All of it but the holes, as a path: in strips from one edge to the next, each with what is left between them. */
  _without(holes, own) {
    const x0 = Math.floor(own.x0) - PAST, x1 = Math.ceil(own.x1) + PAST, y0 = Math.floor(own.y0) - 12, y1 = Math.ceil(own.y1) + 12, ys = [...new Set([y0, y1, ...holes.flatMap((r) => [r[1], r[3]])])].filter((y) => y >= y0 && y <= y1).sort((a, b) => a - b); let d = '';
    for (let i = 1; i < ys.length; i++) {
      const a = ys[i - 1], b = ys[i]; let x = x0; const box = (to) => { if (to > x) { d += `M${x} ${a}H${to}V${b}H${x}Z`; } };
      for (const r of holes.filter((q) => q[1] < b && q[3] > a).sort((p, q) => p[0] - q[0])) { box(Math.min(x1, r[0])); x = Math.max(x, r[2]); } box(x1);
    }
    return d ? `path('${d}')` : 'inset(50%)';
  }
}
