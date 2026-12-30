// node ops/bump-garrison.mjs : one version up for every file of Garrison (the 3D game), and the import map written anew
// from what is in garrison/3d/. Run it before each push that changes anything there.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'), page = path.join(root, 'garrison/index.html');
const list = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`/${dir}/${e.name}`] : []));
let html = fs.readFileSync(page, 'utf8');
const v = +html.match(/style\.css\?v=(\d+)/)[1] + (process.argv.includes('--same') ? 0 : 1);
html = html
  .replace(/(<script type="importmap">\n {2}\{ "imports": \{\n)[\s\S]*?(\n {2}\} \}\n)/, (_, a, b) => a + list('garrison/3d').sort().map((f) => `    "${f}": "${f}?v=${v}"`).join(',\n') + b)
  .replace(/(style\.css|main\.js)\?v=\d+"( |>)/g, `$1?v=${v}"$2`);
fs.writeFileSync(page, html);
console.log(`Garrison v=${v}`);
