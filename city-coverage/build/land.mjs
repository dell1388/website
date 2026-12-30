// Outline of the land and the borders, from world-atlas (Natural Earth, public domain).
//   npm i topojson-client world-atlas && node land.mjs <countries-50m.json> <out>
import fs from 'node:fs';
import zlib from 'node:zlib';
import { merge, mesh } from 'topojson-client';

const [src, out] = process.argv.slice(2);
const topo = JSON.parse(fs.readFileSync(src, 'utf8'));
const all = topo.objects.countries;
all.geometries = all.geometries.filter((g) => g.properties.name !== 'Antarctica');
const pack = (line) => {                      // hundredths of a degree, each point as a step from the last
  const o = []; let a = 0, b = 0;
  for (const [x, y] of line) {
    let i = Math.round(x * 100); const j = Math.round(y * 100);
    if (o.length) { i -= Math.round((i - a) / 36000) * 36000; }     // over the date line: carry on, don't jump back
    if (o.length && i === a && j === b) { continue; }
    o.push(i - a, j - b); a = i; b = j;
  }
  return o;
};
const land = merge(topo, all.geometries).coordinates.map((poly) => poly.map(pack).filter((r) => r.length >= 8)).filter((p) => p.length);
const borders = mesh(topo, all, (a, b) => a !== b).coordinates.map(pack);
const buf = zlib.gzipSync(JSON.stringify({ land, borders }), { level: 9 });
fs.writeFileSync(out, buf);
console.log(land.length, 'polygons,', borders.length, 'borders,', buf.length, 'bytes');
