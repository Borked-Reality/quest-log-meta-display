/* Drawn birds, for species without a photo and for birds you haven't found yet.
   The shape comes from the kind of bird in its name, the colors from color words in it. */
(() => {
"use strict";
const SHAPES = [
  ["owl", /\bowl(et)?\b/i], ["hummer", /hummingbird|sunbird|hermit$|woodstar/i],
  ["pecker", /woodpecker|flicker|sapsucker|nuthatch|creeper/i],
  ["raptor", /hawk|eagle|falcon|kestrel|kite|osprey|merlin|harrier|buzzard|vulture|goshawk/i],
  ["wader", /heron|egret|crane|stork|ibis|bittern|flamingo|sandpiper|yellowlegs|plover|curlew|killdeer|snipe|stilt|avocet|rail$/i],
  ["duck", /duck|goose|teal|mallard|swan|wigeon|merganser|pintail|shoveler|gadwall|bufflehead|goldeneye|scaup|grebe|loon|coot|eider|canvasback/i],
  ["gull", /gull|tern|pigeon|dove|albatross|petrel|kittiwake|pelican|cormorant/i],
];
const COLORS = [[/gray|grey|titmouse|chickadee|mockingbird|junco/i, "#b9c6d3"], [/cardinal|scarlet|vermilion/i, "#ff4b3e"], [/blue|indigo|cerulean|azure/i, "#4aa3ff"], [/gold|yellow|oriole|lemon/i, "#ffd23f"],
  [/green|parakeet|parrot|mallard|emerald/i, "#53d88a"], [/crow|raven|black|grackle|starling/i, "#8d97b8"], [/rufous|\bred|robin|ruby|orange/i, "#ff8a4c"],
  [/purple|violet|mourning/i, "#c39bff"], [/white|snow|gull|egret|swan/i, "#f2f5f7"]];
const shape = n => (SHAPES.find(s => s[1].test(n)) || ["song"])[0];
const color = n => (COLORS.find(c => c[0].test(n)) || [0, "#d9a878"])[1];
const W = 'fill="#000" opacity=".3"', EYE = (x, y, r = 3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#000"/><circle cx="${x + 1}" cy="${y - 1}" r="${r / 3}" fill="#fff"/>`;
const leg = (...l) => `<path d="${l.join("")}" stroke="#ffb45c" stroke-width="3" fill="none" stroke-linecap="round"/>`;
const DRAW = {
  song: () => `${leg("M56 78l-3 14h-7m7 0h6", "M68 77l1 15h-7m7 0h6")}<path d="M4 70 34 52C44 30 62 34 70 24c8-12 30-10 32 8 2 26-12 48-40 48-16 0-24-8-30-14z"/><path d="M101 26l15 6-15 5z" fill="#ffb45c"/><path d="M36 56c12-12 30-10 38 2-8 14-26 18-44 8z" ${W}/>${EYE(90, 28)}`,
  owl: () => `${leg("M50 88v6m-5 0h10", "M70 88v6m-5 0h10")}<path d="M32 12l14 8h28l14-8c6 16 4 24 2 34 6 26-8 44-30 44S24 72 30 46c-2-10-4-18 2-34z"/><path d="M30 50c10 8 8 26 6 34-10-8-10-22-6-34zm60 0c-10 8-8 26-6 34 10-8 10-22 6-34z" ${W}/><circle cx="47" cy="36" r="12" fill="#fff"/><circle cx="73" cy="36" r="12" fill="#fff"/><circle cx="48" cy="36" r="7" fill="#000"/><circle cx="72" cy="36" r="7" fill="#000"/><path d="M60 40l5 9h-10z" fill="#ffb45c"/>`,
  hummer: () => `<path d="M14 88 40 62C44 44 58 42 66 34c6-10 22-8 22 4 0 20-16 34-36 36z"/><path d="M88 34l30-6-30 10z" fill="#ffb45c"/><path d="M54 48C46 28 30 14 12 10c2 22 16 40 38 48z" opacity=".75"/><path d="M58 46C58 28 52 14 42 4c-6 16-2 34 10 46z" opacity=".5"/>${EYE(79, 34, 2.5)}`,
  pecker: () => `<path d="M100 0v100" stroke="#8a5b3a" stroke-width="16"/><path d="M34 96 46 66C38 44 46 30 58 24c4-14 24-12 24 0 2 10-2 14-4 20 4 20-10 32-26 36z"/><path d="M81 20l14 5-14 5z" fill="#d8dee6"/><path d="M56 22c2-12 14-16 22-10l-8 4z" fill="#ff4b3e"/><path d="M50 44c10 4 14 18 4 32-10-8-10-22-4-32z" ${W}/>${leg("M76 52l16 2", "M72 64l20 4")}${EYE(72, 21, 2.5)}`,
  raptor: () => `<path d="M60 34C44 14 22 10 2 20c8 2 8 6 6 10 8-2 10 2 10 8 8-2 12 2 12 8 8-4 14 0 18 6l-6 32 9-6 9 10 9-10 9 6-6-32c4-6 10-10 18-6 0-6 4-10 12-8 0-6 2-10 10-8-2-4-2-8 6-10-20-10-42-6-58 14z"/><path d="M51 28c0-12 18-12 18 0 0 8-4 14-9 14s-9-6-9-14z" fill="#fff" opacity=".85"/><path d="M57 32h6l-3 8z" fill="#ffb45c"/><circle cx="56" cy="28" r="1.8" fill="#000"/><circle cx="64" cy="28" r="1.8" fill="#000"/><path d="M48 60c8 6 16 6 24 0l2 10c-8 4-20 4-28 0z" ${W}/>`,
  wader: () => `${leg("M50 66v28h7", "M60 66l2 28h7")}<path d="M10 62c14-18 38-24 54-14 10-6 6-16 6-26 0-14 20-16 22-2 0 6-6 8-8 12-2 14 2 24-10 32-16 10-38 8-64-2z"/><path d="M91 16l27 7-27 3z" fill="#ffb45c"/><path d="M22 60c14-12 28-12 38-4-8 10-22 12-38 4z" ${W}/>${EYE(83, 18, 2.5)}`,
  duck: () => `<path d="M6 48c12 6 22 6 34 4 12-2 22 2 28-4 4-6-2-12 0-22 4-14 28-12 28 4 0 10-6 14-4 22 4 20-16 30-42 30-24 0-40-12-44-34z"/><path d="M95 26c8 2 14 4 20 8-6 4-14 4-22 2z" fill="#ffb45c"/><path d="M30 58c14-8 32-6 42 2-12 12-30 12-42-2z" ${W}/><path d="M0 86h120M14 94h84" stroke="#4aa3ff" stroke-width="3" opacity=".7"/>${EYE(84, 24)}`,
  gull: () => `${leg("M54 74v18h7", "M64 74v18h7")}<path d="M2 58c20-2 28-14 44-18 14-4 24-2 30-10 8-12 28-8 26 6-2 24-20 40-48 40-18 0-30-8-52-18z"/><path d="M101 32l16 4-16 5z" fill="#ffb45c"/><path d="M4 58c26 0 40-16 62-8-8 14-34 18-62 8z" ${W}/>${EYE(91, 32)}`,
};
window.Birds = {
  svg: (name, size, found = true) => `<svg class="bird${found ? "" : " lost"}" viewBox="0 0 120 100" width="${size}" height="${Math.round(size / 1.2)}" fill="${found ? color(name) : "#53645c"}" aria-hidden="true">${DRAW[shape(name)]()}</svg>`,
  // Orange half circle: uncommon here. Red dot: rare here.
  dot: r => (r === 1 ? '<svg class="dot" viewBox="0 0 12 12" role="img" aria-label="Uncommon here"><path d="M6 1a5 5 0 0 0 0 10z" fill="#ff9d2e"/><circle cx="6" cy="6" r="5" fill="none" stroke="#ff9d2e" stroke-width="1.5"/></svg>'
    : r >= 2 ? '<svg class="dot" viewBox="0 0 12 12" role="img" aria-label="Rare here"><circle cx="6" cy="6" r="5.5" fill="#ff4b3e"/></svg>' : ""),
  // The preview page brings its own photos
  photo: sci => document.documentElement.hasAttribute("data-demo") ? `photos/${sci.toLowerCase().replace(" ", "-")}.webp` : "https://birdnet.cornell.edu/taxonomy/api/image/" + encodeURIComponent(sci) + "?size=medium",
  RARITY: ["Common here", "Uncommon here", "Rare here", "Very rare here"],
  // From the location model's score, 0 to 1. null: no location yet.
  rarity: g => (g == null ? -1 : g >= .5 ? 0 : g >= .2 ? 1 : g >= .05 ? 2 : 3),
};
})();
