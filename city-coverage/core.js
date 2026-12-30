/**
 * The rule of the game, with nothing about the screen in it.
 *
 * A typed city gets a circle that grows until the people inside it, the city itself included, reach the
 * threshold. For that each city needs its neighbours sorted by distance with a running total of people;
 * the circle for any threshold is then one binary search. All those lists together would be 1.5 billion
 * pairs, so a list is made when its city is typed (a few milliseconds) and kept, cut off well past the
 * threshold in play. Raise the threshold beyond that and the list is made again, longer.
 */
export const EARTH_KM = 6371.0088;
const RAD = Math.PI / 180, STEP = 65536;        // room for 65,535 cities in the low bits of a sort key

export class Region {
  /** `ids`: which rows of `all` = { pop, lat, lon } (degrees) belong to it. */
  constructor(all, ids) {
    if (ids.length >= STEP) { throw new Error('too many cities for one region'); }
    const n = ids.length;
    this.ids = Uint32Array.from(ids);
    this.n = n;
    this.pop = new Float64Array(n);
    this.x = new Float64Array(n); this.y = new Float64Array(n); this.z = new Float64Array(n);
    this.at = new Map();
    this.people = 0;
    for (let i = 0; i < n; i++) {
      const id = this.ids[i], la = all.lat[id] * RAD, lo = all.lon[id] * RAD;
      this.x[i] = Math.cos(la) * Math.cos(lo); this.y[i] = Math.cos(la) * Math.sin(lo); this.z[i] = Math.sin(la);
      this.pop[i] = all.pop[id]; this.people += all.pop[id];
      this.at.set(id, i);
    }
    this.lists = new Map();
    this.keys = new Float64Array(n);
  }

  /** Metres along the globe between two cities (chord to arc, exact for short hops too). */
  metres(a, b) {
    const dx = this.x[a] - this.x[b], dy = this.y[a] - this.y[b], dz = this.z[a] - this.z[b];
    return 2 * Math.asin(Math.min(1, Math.sqrt(dx * dx + dy * dy + dz * dz) / 2)) * EARTH_KM * 1000;
  }

  /** The neighbours of city `c`, nearest first and itself at the head, with running totals up to `need` people or more. */
  neighbours(c, need) {
    const had = this.lists.get(c);
    if (had && (had.whole || had.sum[had.sum.length - 1] >= need)) { return had; }
    const { n, keys } = this;
    for (let i = 0; i < n; i++) { keys[i] = i === c ? i : Math.max(1, Math.round(this.metres(c, i))) * STEP + i; }
    keys.sort();
    const goal = need * 4;
    let k = 0, sum = 0;
    while (k < n && sum < goal) { sum += this.pop[keys[k] % STEP]; k++; }
    const list = { who: new Uint32Array(k), far: new Float64Array(k), sum: new Float64Array(k), whole: k === n };
    sum = 0;
    for (let i = 0; i < k; i++) {
      const j = keys[i] % STEP;
      list.who[i] = j; list.far[i] = i ? Math.floor(keys[i] / STEP) : 0;
      sum += this.pop[j]; list.sum[i] = sum;
    }
    this.lists.set(c, list);
    return list;
  }

  /**
   * The circle of city `c`: { who, count, km, people, full }. `who` is sorted by distance and its first
   * `count` are inside. `full` is false when everyone in the region together is fewer than the threshold;
   * then the circle holds them all.
   */
  circle(c, threshold) {
    const list = this.neighbours(c, threshold), last = list.sum.length - 1;
    let lo = 0, hi = last;
    if (list.sum[last] >= threshold) {
      while (lo < hi) { const mid = (lo + hi) >> 1; if (list.sum[mid] >= threshold) { hi = mid; } else { lo = mid + 1; } }
    } else { lo = last; }
    return { who: list.who, far: list.far, count: lo + 1, km: list.far[lo] / 1000, people: list.sum[lo], full: list.sum[lo] >= threshold };
  }
}
