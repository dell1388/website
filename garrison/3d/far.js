/*
 * HOW FAR YOU SEE
 * ===============
 * One place for all maps. `reach` m is how far everything is drawn: ground, houses, trees, hills and tanks. The owner wants no less
 * than `least` (December 2026), so a slow machine gives up sharpness, grass and shadows before it comes below that. The haze
 * belongs to it: it starts at a sixth of the way and is only whole just past the end, so nothing is seen to appear or go.
 */
export const SEE = { reach: 900, small: 600, least: 500, last: 330 };             // `small`: on a phone; `last`: what a phone may come down to when nothing else helps
export const haze = (scene, reach) => { scene.fog.near = reach / 6; scene.fog.far = reach * 1.03; };
/** m of open ground round a map: as far as the eye goes from its edge. */
export const ROUND = 1000;
/** m from the eye (times the sight's power) past which a tank goes without its outline, unless you have spotted it. */
export const PLAIN = 170;
