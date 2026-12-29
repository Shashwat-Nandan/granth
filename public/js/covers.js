// Cover art. Books with a painting use it; the rest get a drawn motif.
import { esc } from './importer.js';

const INK = { // ground, light, bright, deep
  peacock: ['#00646a', '#bfeade', '#ffc83d', '#003e44'], marigold: ['#f2a20d', '#fff0c2', '#c2185b', '#a85a00'],
  rani: ['#c4185c', '#ffd3e2', '#ffc83d', '#7d0a3a'], indigo: ['#2c2f86', '#cfd6ff', '#ff7aa8', '#171a55'],
  vermilion: ['#d63d22', '#ffe0c7', '#ffc83d', '#86200f'], leaf: ['#217247', '#d3f0c8', '#ffc83d', '#0d4326'],
  plum: ['#62204f', '#f6cfe4', '#ff9d5c', '#380b2c'],
};
const turn = (n, f) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${(360 / n) * i})">${f(i)}</g>`).join('');
const petal = (r, w, fill, extra = '') => `<path d="M0 0C${-w} ${-r * .35} ${-w * .8} ${-r * .75} 0 ${-r}C${w * .8} ${-r * .75} ${w} ${-r * .35} 0 0Z" fill="${fill}" ${extra}/>`;

const MOTIF = {
  chakra: ([, l, b, d]) => `<g transform="translate(100 205)"><circle r="92" fill="${d}"/><circle r="84" fill="none" stroke="${b}" stroke-width="5"/><circle r="72" fill="none" stroke="${l}" stroke-width="1.5" stroke-dasharray="1 6" stroke-linecap="round"/>
    ${turn(24, () => `<path d="M-1.4-20 0-66 1.4-20Z" fill="${l}"/><circle cy="-70" r="2.4" fill="${b}"/>`)}${turn(12, () => petal(30, 7, b))}<circle r="9" fill="${d}"/><circle r="4" fill="${l}"/></g>`,
  lotus: ([, l, b, d]) => `<g transform="translate(100 262)"><circle cy="-62" r="70" fill="${b}"/>${[-74, 74, -52, 52, -28, 28].map((a, i) => `<g transform="rotate(${a})">${petal(118 - (i >> 1) * -5, 25, i < 2 ? d : l, `stroke="${d}" stroke-width="1.5"`)}</g>`).join('')}${petal(134, 27, '#fff', `stroke="${d}" stroke-width="1.5"`)}<path d="M-120 0Q-60-16 0 0T120 0V60H-120Z" fill="${d}"/><path d="M-100 14q25-7 50 0t50 0 50 0 50 0" fill="none" stroke="${l}" stroke-width="1.5" opacity=".6"/></g>`,
  flame: ([, l, b, d]) => `<g transform="translate(100 268)"><path d="M0-190C-14-140-74-116-62-52-56-18-28 0 0 0S56-18 62-52C72-104 22-118 0-190Z" fill="${b}"/><path d="M4-140C-8-104-46-84-40-42-36-16-18 0 0 0S36-14 40-40C46-80 12-96 4-140Z" fill="${l}"/><path d="M0-84C-6-60-24-46-20-24-18-8-8 0 0 0S18-8 20-24C22-46 4-58 0-84Z" fill="${d}"/><path d="M-76 0H76L58 34H-58Z" fill="${d}"/><path d="M-70 10H70" stroke="${b}" stroke-width="3"/></g>`,
  sun: ([, l, b, d]) => `<g transform="translate(100 232)">${turn(32, i => `<path d="M-4-66 0-${i % 2 ? 190 : 116} 4-66Z" fill="${i % 2 ? d : l}" opacity="${i % 2 ? .55 : 1}"/>`)}<circle r="58" fill="${b}"/><circle r="47" fill="none" stroke="${d}" stroke-width="1.5"/><path d="M-26-6q8-8 16 0M10-6q8-8 16 0M-14 18q14 11 28 0M0-4v14" fill="none" stroke="${d}" stroke-width="3" stroke-linecap="round"/></g>`,
  waves: ([, l, b, d]) => `<circle cx="146" cy="186" r="36" fill="${b}"/>${[0, 1, 2, 3, 4, 5].map(r => `<g transform="translate(${r % 2 ? -25 : 0} ${168 + r * 26})">${[0, 1, 2, 3, 4].map(i => `<g transform="translate(${i * 50 + 12} 40)">${[34, 25, 16, 7].map((q, j) => `<circle r="${q}" fill="${[d, l, r % 2 ? b : d, l][j]}"/>`).join('')}</g>`).join('')}</g>`).join('')}`,
  tree: ([, l, b, d]) => `<circle cx="100" cy="170" r="76" fill="${b}"/><path d="M92 300c4-50-2-70-22-92l6-4c12 12 19 20 22 34 0-26-2-42-8-60l7-2c8 20 9 38 9 58 5-18 13-28 26-38l5 5c-22 20-29 46-25 99Z" fill="${d}"/>${[[100, 118, 34], [62, 142, 30], [138, 142, 30], [44, 178, 24], [156, 178, 24], [82, 168, 22], [120, 172, 22]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? d : l}"/><path d="M${x - r * .5} ${y + 2}q${r * .5} ${-r * .6} ${r} 0" stroke="${i % 2 ? l : d}" stroke-width="1.5" fill="none"/>`).join('')}<path d="M0 286q50-10 100 0t100 0v14H0Z" fill="${d}"/>`,
  bow: ([, l, b, d]) => `<circle cx="100" cy="206" r="78" fill="${d}"/><circle cx="100" cy="206" r="66" fill="${b}"/><g transform="rotate(28 100 206)"><path d="M58 110c60 24 84 60 84 96s-24 72-84 96" fill="none" stroke="${d}" stroke-width="10" stroke-linecap="round"/><path d="M58 110c60 24 84 60 84 96s-24 72-84 96" fill="none" stroke="${l}" stroke-width="3"/><path d="M58 110 30 206 58 302" fill="none" stroke="${d}" stroke-width="2"/><path d="M30 206H176" stroke="${d}" stroke-width="4"/><path d="m196 206-24-10 6 10-6 10Z" fill="${d}"/><path d="m30 206-12-9h16l12 9-12 9H18Z" fill="${l}" stroke="${d}"/></g>`,
  peacock: ([, l, b, d]) => `<g transform="translate(100 288)">${[-66, -44, -22, 0, 22, 44, 66].map(a => `<g transform="rotate(${a})">${petal(172, 24, d)}<path d="M0-8V-120" stroke="${l}" stroke-width="1.2"/><g transform="translate(0 -140)"><ellipse rx="15" ry="19" fill="${l}"/><ellipse cy="2" rx="10" ry="13" fill="${b}"/><circle cy="5" r="6" fill="${d}"/></g></g>`).join('')}<path d="M-16 14c-4-40 2-52 6-70 2-14 18-14 20-2 1 8-3 12-2 22 1 18 10 26 8 50Z" fill="${l}"/><path d="m11-62 13 5-13 4Z" fill="${b}"/><circle cx="3" cy="-60" r="2" fill="${d}"/><path d="M0-68-6-84M2-69V-88M4-68l6-16" stroke="${l}" stroke-width="1.5"/></g>`,
  candles: ([, l, b, d]) => `<path d="M0 250 26 226 48 238 74 190 100 206 126 150 150 172 200 112V300H0Z" fill="${d}"/>${[[14, 224, 44, 1], [38, 214, 40, 0], [62, 186, 50, 1], [86, 186, 30, 0], [110, 146, 58, 1], [134, 144, 36, 0], [158, 132, 50, 1], [184, 104, 48, 1]].map(([x, y, h, up]) => `<path d="M${x} ${y - 14}V${y + h + 14}" stroke="${up ? b : l}" stroke-width="2"/><rect x="${x - 7}" y="${y}" width="14" height="${h}" fill="${up ? b : l}"/>`).join('')}`,
  mountain: ([, l, b, d]) => `<circle cx="138" cy="146" r="36" fill="${b}"/><path d="M-10 270 60 150l28 40 34-62 90 142Z" fill="${l}"/><path d="M122 128 212 270H128l12-50-24-30Z" fill="${d}" opacity=".35"/><path d="M0 256q50-34 100-10t100-14v68H0Z" fill="${d}"/><path d="M0 280q60-22 200-6" stroke="${l}" stroke-width="1.5" fill="none" opacity=".6"/>`,
};

const pick = (list, s) => list[[...String(s)].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7) % list.length];
export const inkOf = b => INK[b.color] || pick(Object.values(INK), b.id);
export const motif = (name, ink) => `<svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${(MOTIF[name] || MOTIF.chakra)(ink)}</svg>`;

/** Decorative: the book's name is always written next to it or in its link's label. */
export function cover(b, { eager = false } = {}) {
  const len = [...b.title].length, longest = Math.max(...b.title.split(/\s+/).map(w => [...w].length));
  const size = len > 60 ? 'xs' : len > 34 || longest > 13 ? 's' : len > 17 || longest > 8 ? 'm' : 'l';
  const words = `<b class="${size}">${esc(b.title)}</b><i>${esc(b.author)}</i>`;
  if (b.cover) return `<span class="cover art" aria-hidden="true"><img src="books/${esc(b.id)}/${esc(b.cover)}" alt="" ${eager ? '' : 'loading="lazy"'} width="400" height="600"><span>${words}</span></span>`;
  const ink = inkOf(b);
  return `<span class="cover" aria-hidden="true" lang="${esc(b.lang || 'en')}" style="background:${ink[0]};color:${b.color === 'marigold' || ink === INK.marigold ? '#3b1600' : '#fff'}">${motif(b.motif || pick(Object.keys(MOTIF), b.title), ink)}<span>${words}</span></span>`;
}
