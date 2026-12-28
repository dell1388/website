# Garrison

The front page is a small top-down tank game. It drops you straight into the
motor pool - no splash screen. You drive with **WASD**, aim the turret with the
mouse (or the arrow keys), and put three shells through the target in a room to
open that room's page.

```
index.html          the game shell + HUD markup
classic.html        plain card list, wooden theme, no scripts (bar the old-domain redirect)
garrison/
  style.css         all styling: field-map panels, keycaps, overlays
  main.js           wires everything together and runs the frame loop
  content/site.js   >>> THE FILE YOU EDIT TO ADD A PAGE <<<
  core/             rng, input, camera, particles, procedural audio
  world/            map builder (rooms, roads, no-man's land, cover, road arrows)
  entities/         tank, shells, targets
  render/           palette, procedural sprites, tile/wall renderer
  ui/               HUD, minimap, pause/breach overlays
  modules/          the plug-in system + the modules that ship with it
```

Everything the game owns lives under `garrison/`, deliberately: the site
already serves another game's client from `/js/` (`/wizardgame/` loads
`/js/main.js` by absolute path), so a top-level `js/` folder here would
collide with it. Keep new files inside `garrison/` and nothing can clash.

Everything is hand-drawn on a canvas at runtime — there are no image assets,
and the only sound is synthesised with WebAudio. The page needs a web server
(ES modules don't load from `file://`).

---

Changed any file under `garrison/`? Bump `v=` in `index.html`, on `main.js` and
on every line of the import map: browsers hold on to old modules otherwise. A
new module needs a line there too.

## Adding a page

Open `garrison/content/site.js` and add a room:

```js
{
  id: 'observatory',            // unique, also the localStorage key
  name: 'Star Charts',          // shown on the sign, HUD and minimap
  blurb: 'Point the telescope, name the constellation.',
  x: 60, y: 22, w: 14, h: 11,   // tile coords; keep clear of other rooms
  floor: 'stone',               // wood | stone | grass | dirt | tile | sand
  accent: '#6fb6d8',            // colour for the sign, halo and minimap pip
  href: '/observatory/',        // omit (or null) + add `locked: 'SOON'`
}
```

then connect it with a road in `ROADS` (tile polyline, dug `w` tiles wide):

```js
{ pts: [[76, 24], [78, 24]], w: 3, to: 'observatory' },   // `to` paints arrows toward it
```

That gets you the carved room, a doorway where the road meets it, a
shootable target, chevrons along the road, a minimap pin and a HUD
objective row.

The map has a safe rear (Motor Pool, Field Notes, Friends, Workshop) south of
`FRONT_LINE`, one gate road north, and a ring road on the front that the game
rooms hang off. `FIELD` is the open no-man's land inside the ring and `COVER`
lists the solid low-cover blocks (tile rects) there and in the rooms. Every
outside wall corner is rounded off at build time (`roundCorners()` in
`world/world.js`), with matching collision, so hulls slide round doorways and
bends instead of snagging.

Tanks: `content/tanks.js` holds the stats for your six (IS-7, Super Hellcat,
AMX 50 Surbaissé, Strv 103, K9 Vidar, FV4005) and the seven German enemies (Panzer IV,
Leopard 1, Panther, Tiger I, Jagdpanther, Tiger II, Leopard 2A4) and three
Soviet ones (IS-4, ISU-152 BL-10, Object 268);
`render/models.js` draws each one top-down, outlines traced from plan-view
scale drawings and written in metres (8 px = 1 m). Your tanks
park in `MOTOR_POOL` bays in the hub; drive into one to take it. Each hull's
collision box is its real footprint (`hullBox()` in `render/models.js`).

Enemy tanks live in `ENEMIES` in `content/site.js` (each names a `model`):
`patrol` ones drive a `route` of tile points, `guard` ones hold an `at` point
on a short `leash`, and `hunter`s patrol but chase you anywhere on the front.
The AI (`entities/enemy.js`, paths from `world/nav.js`) radios sightings to
nearby crews, fights at each tank's preferred range (`ai` in `ENEMY_TANKS`),
leads its shots, won't fire through a friend, hunts your last known position,
and pulls back behind cover when badly hurt. Nobody crosses or fires past the
front line, or drives over `BORDER` into or out of Россия (tanks with nation
`USSR` keep east of it, the rest west), and destroyed tanks come back about half a minute later. Your armor
regenerates; running out tows you back to the hub.

Rooms with no `href` need a `locked` label — their target is chained shut and
shooting it just rattles the chains. That's how "The Workshop" is parked
until there's something behind it.

A room can hold several targets instead of one: give it a `targets` list
(`id`, `label`, `blurb`, `href`, optional `logo` image, `accent`, and
`dx`/`dy` tile offsets from the room centre). "Friends & Allies" uses this -
each friend's logo replaces the bullseye and opens their site.

## Adding a feature (modules)

A module is a plain object with optional hooks, registered in
`garrison/modules/index.js`:

```js
export default {
  id: 'weather',
  init(ctx) {},                 // ctx = the game: world, tank, camera, audio, hud…
  update(dt, ctx) {},
  drawWorld(g, ctx) {},         // world coordinates, above the light pass
  drawUI(g, ctx) {},            // screen coordinates, above everything
  on(event, data, ctx) {},
};
```

Events: `start`, `fire`, `target:hit`, `target:destroyed`, `target:locked`,
`prop:destroyed`, `room:enter`, `wall:hit`, `pause`, `resume`.

Three ship already: `ambience` (pollen and fireflies), `hints` (the floating
label near a target) and `stats` (accuracy and distance in the HUD).

## Controls

| key | |
|---|---|
| `W` `A` `S` `D` | drive |
| mouse / `←` `→` / `Q` `E` | aim the turret |
| `SPACE` or left click | fire |
| `SHIFT` | boost |
| `M` | mute |
| `ESC` or `P` | menu, with direct links to every page |

Touch: drag the left half of the screen to drive, touch the right half to aim
and fire. Every destination is also a plain link in the Esc menu, in the HUD
list (the rows are clickable), in `classic.html` and in the `<noscript>` block,
so nobody is forced to play to get somewhere.

If the game script fails to load or throws on startup, a fallback panel with
those plain links takes over the page - the front page never becomes a dead
end. Saved state (visited rooms, mute, stats) goes through `garrison/core/storage.js`,
which falls back to memory where `localStorage` is blocked.

## Name Nursery (`/baby-names/`)

A baby-name picker with a public side and a private one.

- **Public**: head-to-head voting (two names, tap the better one) feeding an
  Elo leaderboard, plus an "add a name" form. New names go into voting at once.
- **Private** (typed username `ben` or `sarah` + password, 10+ characters):
  each person has a girl and a boy ranker. Login errors never say whether a
  username exists; 10 tries per IP per 15 min and 30 failures per username
  per hour (from anywhere) before it locks for a while.
  A name is placed by binary insertion through head-to-head picks; with 8+
  names sorted, the first pick is against roughly the bottom-quartile mark,
  and losing it drops the name into an unsorted bottom bin with no more
  questions. Ten names are placed side by side and recently shown ones sit
  out, so pairs look random; half-placed names are kept in `localStorage`.
  Unisex names are in both lists. Plus a review pool for public suggestions
  and a combined dashboard (agreement, overlap, splits, Ben-vs-Sarah scatter).

```
baby-names/
  index.html, app.js, style.css   the page (static, served by nginx)
  server/app.py                   the API - Python stdlib only
  server/setup.sh                 one-time server setup (user, deploy key, service, nginx)
  server/baby-names.service       systemd unit
  server/nginx.conf               proxy /baby-names/api/ -> 127.0.0.1:8787
```

The data does **not** live in this public repo. The server keeps a checkout
of the private `dell1388/baby-names` repo: `names.json` (the list, which is
public), `rankings.json` (Ben's and Sarah's orderings, private) and
`public.json` (public Elo). Every change is written at once and committed +
pushed every 5 minutes; hand edits made on GitHub are merged in on the next
sync. The first run converts the old inline `ranks` in `names.json` into
`rankings.json`.

A deploy that changes `server/app.py` makes it save, push and exit; systemd
restarts it on the new code.
