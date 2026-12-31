/*
 * THE MAPS OF THE 5v5
 * ===================
 * One of them at a time (stage.js); a map is made the first time somebody fights on it. Against bots it is any of them unless you say which
 * on the card; against a player the server draws one for all (garrison-live/server.mjs has the same names).
 */
import { steppe } from './steppe.js';
import { valley } from './winter.js';
import { vineyard } from './summer.js';
import { load, save } from './base/core/storage.js';

export const MAPS = { steppe, valley, vineyard };
const KEY = 'garrison3d.map';

/** What was picked on the card: one of MAPS, or '' for any. */
export const picked = () => { const id = load(KEY); return MAPS[id] ? id : ''; };
export const pick = (id) => save(KEY, id);
/** The one for the next fight against bots. */
export const next = () => { const all = Object.keys(MAPS); return picked() || all[Math.floor(Math.random() * all.length)]; };
