// Turns the raw other names (one city a line, name|name|...) into the page's own search keys.
//   node keys.mjs cities.json alias.txt <data folder>
import fs from 'node:fs';
import zlib from 'node:zlib';
import { norm } from '../match.js';

const [cities, alias, out] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(cities, 'utf8')), names = d.names.split('\n').map(norm);
const lines = fs.readFileSync(alias, 'utf8').split('\n');
if (lines.length !== names.length) { throw new Error('the two files do not match'); }
const text = lines.map((l, i) => { const k = [...new Set(l.split('|').map(norm))].filter((s) => s.length > 2 && s !== names[i]); return k.length ? `|${k.join('|')}|` : ''; }).join('\n');
const zip = (s) => zlib.gzipSync(s, { level: 9 });
fs.writeFileSync(`${out}/cities.bin`, zip(JSON.stringify(d)));
fs.writeFileSync(`${out}/aliases.bin`, zip(text));
console.log(names.length, 'cities;', zip(text).length, 'bytes of other names');
