# benpewitt.com

Two names: **the main page** is the front page, a top-down tank game, and **Garrison** is the 3D one at `/garrison/`.
(The folder `garrison/` holds both; only what visitors read goes by the names.)

The main page is a small top-down tank game. It drops you straight into the
motor pool - no splash screen. You drive with **WASD**, aim the turret with the
mouse (or the arrow keys), and open a page by standing on the pad in its room
for three seconds. Driving off calls it off.

```
index.html          the game shell + HUD markup
classic.html        Field Notes: every page in a plain list, no scripts (bar the old-domain redirect)
garrison/
  style.css         the game's styling: field-map panels, keycaps, overlays
  pages.css         the same look for every other page (below)
  main.js           wires everything together and runs the frame loop
  content/site.js   >>> THE FILE YOU EDIT TO ADD A PAGE <<<
  core/             rng, input, camera, particles, procedural audio
  world/            world.js (streets, river, lookups), city.js (ruins and everything
                    standing), wilds.js (the country round the city), geom.js (outlines),
                    nav.js (paths for the AI)
  entities/         tank, enemy crews, shells and armor, target.js (the pads)
  render/           palette, ground.js (the land, painted once in chunks), models.js and
                    models-enemy.js (tanks, built from the parts in brush.js), sprites.js
                    (pads and signs), renderer.js (everything that moves)
  ui/               HUD, minimap, bestiary, pause and way-out overlays
  modules/          the plug-in system + the modules that ship with it
  logos/            the friends' logos, on the pads in Friends & Allies
  index.html        Garrison, the 3D game, a page of its own (below)
  3d/               its files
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

## The look of the other pages

`garrison/pages.css` is the main page's HUD for ordinary pages: floor and brick wall, `.panel` with an
`.eyebrow`, the `.top` header (room panel and the `.chip` back to the main page), `.btn`, `.room` links, `.input`.
A new page starts from it, with the fonts line from `classic.html`, and adds only what it needs itself.
Bump `?v=` where the pages link it after a change. The main page and Garrison don't load it. The games
from other repos (Word War 3, Aetherfall, Vehicle Spotter, Транссиб) carry the same colours in their own files.

## Garrison (the 3D game)

`garrison/index.html`, its own files in `garrison/3d/`: the whole map in 3D with everything the main page does there
(your tanks, every enemy crew and the boss, the page pads, the bestiary, the hit log). On the main page it opens
from the pad in the boss's lair (`pad` in `LAIR`, `content/site.js`); in Garrison that pad is left out. It used to be at
`/garrison/3d/`, which now only redirects.

The two games share no files (since December 30, 2026). What Garrison once read from the main page (map, tank numbers, armor
rules, enemy crews, pads, bestiary, sound) are its own copies in `3d/base/`, so a change to one game never shows in the
other: a new page or pad wanted in both goes into both `content/site.js` files. A new tank needs its numbers in
`3d/base/content/tanks.js` and a shape in `3d/`. What its files do is at the top of `3d/main.js`. What it
remembers in the browser starts with `garrison3d.`.
Your 21 tanks are a tech tree, three to each of seven nations: `3d/quests.js` holds the tree and the quests, `3d/stats.js` works out every number it shows from what the game plays by, `3d/tree.js` its
screen. The first of each nation is free, the others take a quest. What a player has unlocked is kept by tank id under
`garrison3d.tree`, so tanks may move in the tree but should keep their ids. A tank that can't ford the river (`ford`, m) has
`DROWN` seconds (`3d/main.js`) to get out.
Promo codes for the box under the tech tree are listed in `3d/codes.js`, as hashes. A tank picked in the tree during a 5v5, or on its end screen, is for the next game.
The 5v5 (`3d/battle.js`: line-ups, result) is played on one of three maps, 800 by 650 m and up, while the rest of Garrison stands still: the steppe (`3d/field.js` is its plan, `3d/steppe.js` what it looks like), the valley (`3d/valley.js`,
`3d/winter.js`: snow, a river to ford or bridge, two ridges with passes), where one half is laid out and the other is it turned round, and the vineyard (`3d/vineyard.js`, `3d/summer.js`: 880 by 680 m, an old town
between two bare 20 degree slopes under cliffs, from where the sides see each other at once, though a gun has to lift all it can to fire across, a church on its hill, open country in the south), which isn't the same from both ends (`twin: false`): its sides were evened out in battles between bots. All from a fixed seed. `3d/plot.js` is what the plans share, `3d/stage.js` puts a map up and has the way there and back;
nothing of a map is built before somebody fights on it. Against bots the map is drawn by lot unless the player picks one on the card; against a player the server draws it.
Another map: a plan and a look like those, one line in `3d/maps.js` and its name in `MAPS` in `garrison-live/server.mjs`.
Its bots drive the tech
tree's tanks with the same numbers as the player. How they think is `3d/bots.js`, which says at its top what it does and what it may know (only what each has seen itself): how fast they fire is `PACE`, how each kind
goes about it `KINDS`, the ways they take `ROUTES` in the map's plan; how long a fight lasts is `TIME`. The crews of the rest of Garrison think their old way (`3d/base/entities/enemy.js`).

Your side starts in the west or in the east, by chance: `Game.fight` draws it against bots, the server against players. No way into a 5v5 is open before the page has loaded and the city is built (`Game.open5`), and no battle starts before its map is whole, on the graphics card too (`Game.field5`, which says how far it is, and offers another try if it fails). Against a player that is both maps before the queue; a phone, which has room for one, loads the drawn one once somebody is found.

Knocked out in a 5v5, you look on over a teammate's turret (fire: the next one) and take that tank over with E, or the button on a phone: `Battle.take` puts a new `Player` in the bot's place, with the tank as it is (`Player._relieve`,
`3d/crews.js`), and leaves your last one behind as a wreck. The battle goes on meanwhile, and you can do it again until nobody is left. `game.me` is always the tank you are in; `battle.mine` is the one you came in.

The 5v5 against players is the same battle (`3d/live.js`, on top of `battle.js`) between two to ten browsers that only ever talk to a small server, `garrison-live/` (its `server.mjs` lists the messages and who decides what; DEPLOY.md has the rest). With two in the queue ten seconds are counted
down, others can still join, and it starts early once everybody has pressed START NOW; "same tier only" keeps somebody to players whose own tank is of his tier. Players are dealt over both sides, bots have the other seats, and each bot is worked out by one of the players' browsers, as is his own tank with what its shells hit; the
server has everybody's health, the kills, the clock and the result, so all screens agree. Tanks worked out elsewhere are shown a tenth of a second or so late, so a slow line doesn't make them jump. All drive the tier of the lowest tank, lent if need be. Nothing waits for a lost line: a bot drives until the player is back (40 s in
all), and a side with no player left has lost. The kill feed (`_fell` in `battle.js`) shows the same rows everywhere: the server keeps who fell, by whom and how, for those who come back. Whatever is solid on the ground of the 5v5 has to come out the same in every browser: no `Math.random`, no difference for phones. Test: `node garrison-live/test_server.mjs`.

In Garrison no shell skips off a plate it meets at less than 65° from square on (`FLAT`). Solid shot from a gun over three times as wide as a plate is thick never skips off it, and a shell that has skipped off one tank can hit once more
(`OVER`, `GLANCE`, `3d/shells.js`). A turret's turn rate counts from the hull it sits on (`swing`, `3d/crews.js`). How far each gun dips and lifts is the real tank's, with its sources (`LAYS`, `3d/laying.js`), less over the engine deck where the barrel would sink into it; a bot looks for places its gun can be laid from (`_bears`, `3d/bots.js`).
How far everything is drawn, the haze that goes with it and how much open ground lies round a map are in `3d/far.js`, for all maps: 900 m on a computer, 600 on a phone, and
never under 500 unless a phone can't keep up.
A tank's `reload` (`3d/base/content/tanks.js`) is what loading takes in a 5v5, for you and the bots, and what the tech tree shows. It is worked out, not typed in: `DPM` is the damage a minute of each tier in a 5v5 (3,000, 4,000, 6,000 on average), and `STEEP` how much less of it a tank gets the harder its shell hits; a tank that fires from a clip gets `CLIP` (nine tenths) of its share. Outside it loading takes half as long (`SOLO`, `3d/gunnery.js`), for you and every crew; the gap between two shells of a clip is the same everywhere.

You range the gun by hand (the owner's rules, December 31, 2026); every number of it is in `3d/gunnery.js`, and the test is `node ops/test-gunnery.mjs`. The gun is laid by where you look and by its zero (`Player.zero`, m), and never lifts by itself for the distance (`_layTo`, `3d/main.js`): the shell crosses its line of sight at that
range, and at 0, where every tank starts, the bore lies on it. In the sight you look out of the gun itself; from behind the turret, a couple of metres above it, the gun's line of sight runs to the spot under the crosshair, so the two meet there at any distance. A right click (`RANGEFINDER`) measures to the spot that was under the crosshair when it was clicked and zeroes the gun, V puts it back. Shift opens and shuts the sight, Z holds it open. The marks under the middle of the sight (`MARKS`) say where a shell
lands farther out, for the shell in the gun and the power of the sight. The circle hangs on the gun's line of sight, not on where a shell would land, so that it gives no range away; for the same reason no other distance is shown, not over a tank, on a pad's sign or in the hit log. The rangefinder and the crosshair look past a tank your side hasn't noticed.

A shell of yours that goes through puts a small white X on the crosshair (`garrison/3d/hits.js`), a destroyed tank a red one; a bounce, a blocked shot or a blast puts none. What a hit did stands in the hit log. What a shell leaves on the armor goes by its kind, its caliber and what became of it (`3d/scars.js`, the pictures in `3d/scarart.js`): holes, dents, scrapes, soot; each is cut out of the faces it lies on, and all marks of a part are one mesh. On the maps (`_marks`, `main.js`) friends and known enemies are their class marks alone, blue and red; only you are drawn as a tank. Over each tank hang three rows: its class mark, its name, its health. Where two meet, the nearer tank's lies on top (`3d/pile.js`). Friends carry the same marker as enemies, class mark included, in blue.
What opens the circle is `AIM`, tank by tank: driving, hull, turret and shot, each with its own value. The crews and bots share it, but range by themselves (`layOn`, `3d/crews.js`).
Cruise control is `CRUISE` there: R and F go up and down its steps, W, S or a push on a phone's stick ends it, steering doesn't. E means START NOW while that is on the screen, a teammate's tank when you are knocked out in a 5v5, and else a repair kit.

How you see the enemy is `3d/spotting.js`: for each enemy tank one number from 0 to 1 that your whole side shares, and four levels of it (a shimmer, a grey shape, the tank with a round mark, the tank with its class and
numbers). Every figure of it is in `SPOT` there, apart from each tank's own `camo`, `view` (m) and `cls` in `3d/base/content/tanks.js`; the marks of the classes are the owner's pick (`CLASSES`). `3d/spotted.js` works out who looks at what,
`3d/ghosts.js` draws a tank that is only half seen. The tank you point at gets a line round it, through anything, if a shell from your gun could get to some part of it (`_open`; trees don't stop one). In a battle between players each browser says what its own tanks see and the server keeps the number for each side, by the same file, and tells only that side. `calculator: true` brings back
the words and colors that said whether a shell would go through. Test: `node garrison-live/test_spotting.mjs`.

How the crews see, you and each other, goes by the same rules and figures (`watch`, `3d/spotted.js`): the view range of their own tank, camouflage, walls, hills and leaves. But each keeps to what it has spotted itself, it tells nobody, and it
only fires at a tank it has made out for what it is (V3), or, outside the 5v5, that has hit it, from however far off. A bot in the 5v5 that is hit by somebody it hasn't spotted only knows the direction: it looks that way for 3 s, zoomed in to 2x, and if it still spots nobody it makes for the nearest cover from there and waits 7 s (`HIT` in `3d/bots.js`). A half-seen one, or the flash of a gun, it goes to look at. Outside the 5v5 a crew has a limit of its own besides (`sight`, `3d/base/entities/enemy.js`).
In the sight, leaves, vines and grass close to your tank aren't drawn (`THIN`, `3d/country.js`); they hide tanks all the same.
Hills are in `3d/hills.js`, the forest's mountain (`MOUNTAIN`) with them; its crags past the map's edge are `3d/peak.js`. Crews may be
moved freely in `ENEMIES`, but `clearings` in the same file holds the ground the ruins were laid out round: changing that moves houses.
Changed anything in `garrison/3d/`? Run `node ops/bump-garrison.mjs`: it puts every file, new ones too, in the import map one version up.

`3d/vendor/three.js` is three.js 0.188 (MIT) cut down with esbuild to the names the page imports.
To add one, list every name imported from it in an entry file, `export { ... } from 'three'`, and
`npx esbuild entry.js --bundle --minify --format=esm --outfile=garrison/3d/vendor/three.js`.

## Adding a page

Open `garrison/content/site.js` and add a room:

```js
{
  id: 'observatory',            // unique, also the localStorage key
  name: 'Star Charts',          // shown on the sign, HUD and minimap
  blurb: 'Point the telescope, name the constellation.',
  x: 60, y: 22, w: 14, h: 11,   // tiles from the city's corner; keep clear of other rooms and the river
  floor: 'stone',               // wood | stone | grass | dirt | tile | sand
  look: 'library',              // what stands in it (LOOKS in world/city.js); optional
  accent: '#6fb6d8',            // colour for the sign, halo and minimap pip
  href: '/observatory/',        // omit (or null) + add `locked: 'SOON'`
}
```

then connect it with a street in `ROADS` (a tile polyline, bent smoothly, `w` tiles wide):

```js
{ pts: [[76, 24], [78, 24]], w: 3, to: 'observatory' },   // `to` paints arrows toward it
```

That gets you the room with broken walls round it, open where the street meets
it, a pad that opens the page, chevrons along the street, and a
minimap pin. The ruins make way by themselves.

Put `later: true` on a new room, on the street to it, or on a new pad in an old room: it is then built after
the rest and clears its own ground, and no ruin moves anywhere else. Without it the dice fall differently and the
whole city changes, the ground round the tank destroyers' posts included.

**Geography games** share one room, `geography`: add a pad to its `targets` (there is space at dx -4 and 4).

The map is a ruined city on the west bank of a river (`RIVER`), which is also the
border of Россия: two streets marked `border` get a bridge. The railway
(`RAILWAY`) runs along the front and stops nothing; streets marked `gate` cross it on
boards. Three rows divide the map: enemies live north of `FRONT_LINE`, chase you as far south
as `CHASE_LINE`, and don't fire at you south of `SAFE_LINE`, unless you hit one of them in the
last eight seconds. `SQUARES` stay open ground,
`LANDMARKS` and `SIGNPOSTS` are what they say. Everything between the streets is
filled by `world/city.js` from a fixed seed (`SEED`): gutted shells, houses you
can drive through, rubble, wrecks. Same seed, same city.

The city (`CITY`) is only part of the map (`MAP`). Round it lies open country, filled by
`world/wilds.js` with its own seed: the Fields, the Steppe, the Forest and the Meadows (`COUNTRY`),
joined by dirt `TRACKS`. The ruins are laid out as if none of it were there, so changing the
country moves nothing in the city.

A big map costs little: ground is painted in chunks, a slice a frame, ahead of where you are
going; tread marks, paths and snow exist only where they are needed; crews far away think a few
times a second instead of every frame; and nothing is redrawn behind a menu.

Solid things are convex outlines (`world.addSolid`), at any angle. Walls stop
hulls, shells and sight; water stops only hulls, and so does half cover (`'low'`: sandbags,
low walls, logs, crates, banks of earth). Two lookups cover nearly
everything: `world.isWallPx` (would a shell stop here?) and `world.isBlockedPx`
(can a hull not be here?). After moving a room or a street, drive to it once.

Tanks: `content/tanks.js` holds the stats for your six (IS-7, HSTV-L,
AMX 50 Surbaissé, Strv 103, OF-40, FV4005) and the seven German enemies (Panzer IV,
Leopard 1, Panther, Tiger I, Jagdpanther, Tiger II, and the boss, a Leopard 2A7+) and three
Soviet ones (IS-4, ISU-152 BL-10, Object 268);
`render/models.js` and `models-enemy.js` draw each one top-down, traced from plan-view
scale drawings and written in metres (8 px = 1 m). Your tanks
park in `MOTOR_POOL` bays in the hub; shoot one to take it. Every tank is one
role taken to an extreme. The camera leans toward the mouse, up to `LOOK` px (`main.js`). The bestiary (`B`, or the TANKS button) shows all of these numbers in the game.
`engine` and `voice` choose a tank's sound (`core/audio.js`).
`hull` and `turret` are [front, sides, rear] plate in mm and `pen` what the gun goes
through, War Thunder's figures (sources in that file). `entities/armor.js` has the rules, the same for both sides: a shell whose
path crosses hull and turret hits either at random; angle, turned or sloped, makes
plate count for more, and past 70° the shell skips off (up and over, off a nose that leans back); damage and
penetration each roll within 10% of their figure (`ROLL`); through is that damage, stopped is none. A shell that came over half cover can only
hit the turret or casemate; the Strv 103 has neither, so half of those miss it. The turret's box is `T` in its drawing.
Tanks that run into each other hurt each other: `entities/ram.js` has the rule and every tank's real weight, for both
games. The lighter one takes more, a nudge does nothing, and one crash is one hit.
Each hull's collision box is its real footprint (`hullBox()` in `render/models.js`).

Enemy tanks live in `ENEMIES` in `content/site.js` (each names a `model`):
`patrol` ones drive a `route` of tile points, `guard` ones hold an `at` point
on a short `leash`.
`sniper` ones, the tank destroyers, have a list of firing `posts` (`SNIPER_POSTS`, `COUNTRY_POSTS`: x, y and
the way they face), sit at one of them for as long as they live and come back at another.
The boss guards its lair in the forest (`LAIR`, built in `world/wilds.js`). Shoot at anybody and it
knows where you are from any distance, and so does every crew that can see it (`rouse`).
The AI (`entities/enemy.js`, paths from `world/nav.js`) radios sightings to
nearby crews, fights at each tank's preferred range (`ai` in `ENEMY_TANKS`),
sees you when any part of your tank shows, leads its shots, misses by a little (`spread`),
won't fire through a friend, hunts your last known position,
and pulls back behind cover when badly hurt. Nobody drives past the chase
line or fires past the safe line, or crosses the river (tanks with nation `USSR` keep east of it, the
rest west), and destroyed tanks come back five minutes later, the boss fifteen (`AWAY`, `BOSS_AWAY`), never within 150 m of you (`UNSEEN`). Your armor
regenerates; running out tows you back to the hub.

Rooms with no `href` need a `locked` label — their pad is boarded over and
only says why. That's how "The Workshop" is parked until there's something behind it.

A room can hold several pads instead of one: give it a `targets` list
(`id`, `label`, `blurb`, `href`, optional `logo` image, `accent`, and
`dx`/`dy` tile offsets from the room centre). "Friends & Allies" uses this -
each friend's logo replaces the star and opens their site.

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

Events: `start`, `fire`, `enemy:hit`, `page:open`, `page:locked`, `room:enter`, `wall:hit`, `pause`, `resume`.

Three ship already: `ambience` (smoke, fires and blown ash), `hints` (the floating
label near a pad) and `stats` (accuracy and distance in the HUD).

## Controls

| key | |
|---|---|
| `W` `A` `S` `D` | drive |
| mouse / `←` `→` / `Q` `E` | aim the turret |
| mouse wheel | zoom in and out (remembered) |
| `SPACE` or left click | fire |
| `M` | mute |
| `H` | hit log: point at a line (or tap it) for each hit, the plate and the penetration |
| `B` | bestiary |
| `ESC` or `P` | menu, with direct links to every page |

Touch: drag the left half of the screen to drive, touch the right half to aim
and fire. Every destination is also a plain link in the Esc menu,
in `classic.html` and in the `<noscript>` block,
so nobody is forced to play to get somewhere.

If the game script fails to load or throws on startup, a fallback panel with
those plain links takes over the page - the front page never becomes a dead
end. Saved state (visited rooms, mute, stats) goes through `garrison/core/storage.js`,
which falls back to memory where `localStorage` is blocked.

## City Coverage (`/city-coverage/`)

Type a city and a circle grows from it until it holds as many people as the
player chose; every city of 10,000 or more inside fills in. World and Europe.
Static, no backend; the game is kept in `localStorage`.

- `core.js`: the rule. A city's neighbors are sorted by distance with running
  totals the first time it is typed, and the radius is a binary search in them.
- `match.js`: names, other names, accents and small typos. A guess counts every
  city of that name, each with its own circle. `map.js`: the map; until the game
  is over it names only the cities typed.
- `data/`: the cities and the land, gzipped; `SOURCES.txt` has the sources,
  licenses and known gaps. `build/keys.mjs` and `build/land.mjs` pack them.
- A new region (North America next) is a filter on the same list of cities.
- Changed a file? Bump `v=` in `index.html`, `app.js` and `map.js`.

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
  **My list** can remove a name from the girls' or boys' list for both of them
  (`removed` in `names.json`). Its place in both rankings is kept, so it can be
  put back; public voting and scores don't change.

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
