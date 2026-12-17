/**
 * Portraits.js
 * Townsfolk portraits for the Logbook: cut-paper silhouettes in an oval
 * frame, the way a portrait was taken in a small town in the 1890s.
 * Each faces right. Drawn in a 60 x 72 box.
 */
const head = (cx, cy, r) => `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 1.12}"/>`
  + `<path d="M${cx + r * 0.85} ${cy - r * 0.1} l${r * 0.32} ${r * 0.38} l-${r * 0.3} ${r * 0.1}z"/>`; // nose

const FIGURES = {
  // Maud: hair up in a bun, a high collar, a shawl crossed at the front
  maud: `${head(31, 30, 11)}<circle cx="19" cy="24" r="5.5"/><path d="M24 40 h12 l1 8 h-14z"/>`
    + `<path d="M10 72 C10 56 18 48 30 48 C42 48 50 56 50 72z"/><path d="M20 50 L30 60 L40 50" fill="none" stroke="#efe6d2" stroke-width="1.2"/>`,
  // Ezra: a flat cap and a beard
  ezra: `${head(30, 31, 11)}<path d="M17 25 C18 14 40 14 42 23 L48 24 L47 27 L18 28z"/>`
    + `<path d="M27 38 C30 48 41 48 43 35 C38 40 33 40 27 38z"/><path d="M8 72 C8 55 17 47 29 47 C42 47 52 55 52 72z"/>`,
  // Kit: small, in a cap too big
  kit: `${head(31, 34, 9.5)}<path d="M20 30 C20 20 40 19 41 28 L47 29 L46 31 L21 32z"/><path d="M26 43 h9 l1 6 h-11z"/>`
    + `<path d="M14 72 C14 59 21 52 30 52 C40 52 46 59 46 72z"/>`,
  // Hollis: a peaked cap with a badge, a moustache, brass buttons
  hollis: `${head(30, 31, 10.5)}<path d="M19 23 L20 15 L41 15 L41 23z"/><path d="M18 23 L47 23 L45 27 L19 26z"/>`
    + `<path d="M36 36 q4 -1 7 1 q-4 1 -7 -1z"/><path d="M24 40 h11 l1 7 h-13z"/><path d="M9 72 C9 55 17 47 29 47 C41 47 51 55 51 72z"/>`
    + `<g fill="#c9a45c"><circle cx="30" cy="56" r="1.2"/><circle cx="30" cy="62" r="1.2"/><circle cx="30" cy="68" r="1.2"/></g><rect x="27" y="17" width="5" height="3" fill="#c9a45c"/>`,
};

export function portrait(who) {
  return `<svg viewBox="0 0 60 72" class="cameo" aria-hidden="true"><defs><clipPath id="cm-${who}"><ellipse cx="30" cy="36" rx="27" ry="33"/></clipPath></defs>`
    + '<ellipse cx="30" cy="36" rx="28.5" ry="34.5" fill="#b9a27a"/><ellipse cx="30" cy="36" rx="27" ry="33" fill="#efe6d2"/>'
    + `<g clip-path="url(#cm-${who})" fill="#2a2118">${FIGURES[who] || ''}</g></svg>`;
}
