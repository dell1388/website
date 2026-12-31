/*
 * PROMO CODES
 * ===========
 * Typed into the box under the tech tree. A code isn't written here but what it hashes to, since anybody can read this page:
 * SHA-256 of 'garrison:' and the code as plain() leaves it. For a new one:
 *   node -e "crypto.subtle.digest('SHA-256', new TextEncoder().encode('garrison:my new code')).then((b) => console.log(Buffer.from(b).toString('hex')))"
 * `give` does it and says how many things were new to you; `says` tells you.
 */
const CODES = [
  { hash: '081998c819b3d447ca3f14f7a4358670fc4e7a9bb616d7ffaf4b0322218b84ca', give: (quests) => quests.unlockAll(), says: 'Every tank is yours.' },
];

/** Capitals, signs and extra spaces don't matter. */
const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** What becomes of a typed code: { ok, text }. */
export async function redeem(typed, quests) {
  const code = plain(typed); if (!code) { return { ok: false, text: 'Type a code first.' }; }
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`garrison:${code}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const it = CODES.find((c) => c.hash === hash); if (!it) { return { ok: false, text: "That code doesn't work." }; }
  const used = quests.used.has(hash), fresh = it.give(quests); if (used && !fresh) { return { ok: false, text: 'You have used that code already.' }; }
  quests.used.add(hash); quests.save(); return { ok: true, text: it.says };
}
