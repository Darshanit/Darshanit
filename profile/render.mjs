// Draws every profile card twice (light and dark) into profile/cards/ and writes README.md.
// Reads profile/config.json and, when present, profile/data/github.json (from fetch.mjs).
import { readFile, writeFile, mkdir, rm, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as simpleIcons from 'simple-icons';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const exists = (p) => access(p).then(() => true, () => false);

// ---------- data ----------

const dataPath = path.join(here, 'data', 'github.json');
const gh = (await exists(dataPath)) ? JSON.parse(await readFile(dataPath, 'utf8')) : null;
const SAMPLE = !gh;

function rng(seed) {
  let a = typeof seed === 'number' ? seed : [...String(seed)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 7);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (d) => d.toISOString().slice(0, 10);

function sampleCalendar() {
  const r = rng('calendar');
  const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  const days = [];
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const x = r();
    days.push({ date: iso(d), count: x < 0.45 ? 0 : Math.floor(1 + r() * r() * 14) });
  }
  // a longer run so the streak animation has something to show
  for (let i = 0; i < 19; i++) days[days.length - 120 + i].count ||= 1 + Math.floor(r() * 5);
  for (let i = 1; i <= 6; i++) days[days.length - i].count ||= 1 + Math.floor(r() * 3);
  return { total: days.reduce((s, d) => s + d.count, 0), days };
}

const data = gh ?? {
  login: config.username,
  followers: null,
  stats: { commits: 412, prs: 23, issues: 9, stars: 15, repos: 18 },
  languages: [
    { name: 'JavaScript', size: 46 }, { name: 'HTML', size: 18 }, { name: 'CSS', size: 12 },
    { name: 'Python', size: 10 }, { name: 'Solidity', size: 8 }, { name: 'Java', size: 6 },
  ],
  calendar: sampleCalendar(),
  pinned: [],
};

let projects = config.projects?.length ? config.projects.slice(0, 4) : (gh?.pinned ?? []).slice(0, 4);
const projectsSample = projects.length === 0;
if (projectsSample) {
  projects = [1, 2, 3, 4].map((n) => ({
    name: `pinned-repo-${n}`,
    url: `https://github.com/${config.username}?tab=repositories`,
    description: 'Pin a repo on your profile, or list it under "projects" in profile/config.json, and it shows up here.',
    language: ['JavaScript', 'Solidity', 'Python', 'TypeScript'][n - 1],
    tags: [['web', 'node'], ['web3', 'contracts'], ['cloud', 'aws'], ['frontend', 'ui', 'angular']][n - 1],
  }));
}

// ---------- colour ----------

const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
function ramp(stops, n) {
  const cs = stops.map(hex2rgb);
  return Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * (cs.length - 1);
    const k = Math.min(Math.floor(t), cs.length - 2);
    const f = t - k;
    return rgb2hex(cs[k].map((v, j) => v + (cs[k + 1][j] - v) * f));
  });
}

function makeTheme(mode) {
  const c = config.colors[mode];
  return {
    mode,
    ...c,
    sq: c.squares,
    ramp: ramp(c.squares.slice(1), 7), // 7 shades: faint -> strong (light) / dim -> bright (dark)
    accent: mode === 'light' ? c.squares[3] : c.squares[4],
    strong: mode === 'light' ? c.squares[4] : c.squares[4],
  };
}

// ---------- fonts ----------

const fontDir = path.join(path.dirname(require.resolve('@fontsource/jetbrains-mono/package.json')), 'files');
const fontSrc = {
  400: await readFile(path.join(fontDir, 'jetbrains-mono-latin-400-normal.woff2')),
  700: await readFile(path.join(fontDir, 'jetbrains-mono-latin-700-normal.woff2')),
};
const fontCache = new Map();
async function fontFace(weight, chars) {
  const text = [...chars].sort().join('');
  if (!text) return '';
  const key = weight + text;
  if (!fontCache.has(key)) {
    const buf = await subsetFont(fontSrc[weight], text, { targetFormat: 'woff2' });
    fontCache.set(key, `@font-face{font-family:J;font-weight:${weight};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`);
  }
  return fontCache.get(key);
}

// ---------- icons ----------

const LINE_ICONS = {
  cloud: '<path d="M7 18h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.6 9.2 4.5 4.5 0 0 0 7 18z"/>',
  code: '<path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7.5 10.5v6M7.5 7.4v.2M11.5 16.5v-6M11.5 13a2.5 2.5 0 0 1 5 0v3.5"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
};
const iconFor = (slug) => Object.values(simpleIcons).find((i) => i?.slug === slug);

// Draws a 24x24 icon at (x, y) scaled to `size`.
function icon(slug, x, y, size, color) {
  const s = size / 24;
  const si = iconFor(slug);
  if (si) return `<g transform="translate(${x} ${y}) scale(${r2(s)})"><path fill="${color}" d="${si.path}"/></g>`;
  const line = LINE_ICONS[slug] ?? LINE_ICONS.link;
  return `<g transform="translate(${x} ${y}) scale(${r2(s)})" fill="none" stroke="${color}" stroke-width="${r2(1.8)}" stroke-linecap="round" stroke-linejoin="round">${line}</g>`;
}

// ---------- 5x7 pixel font ----------

const PIX = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.....', '..#..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

// ---------- SVG helpers ----------

const r2 = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => (n >= 10000 ? `${r2(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : n.toLocaleString('en-US'));
const charW = (size) => size * 0.6; // JetBrains Mono advance is 600/1000 em

function wrap(text, maxChars, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars) {
      lines.push(line);
      line = w;
    } else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 1).replace(/\s*\S*$/, '') + '…';
  }
  return lines;
}
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// Animation kinds. Each element runs one loop of length T: hidden ("from") until its delay,
// builds, holds the finished state ("to") until the card's clear time, then clears.
// The element's own attributes are the finished state, so with reduced motion
// (animation: none) the finished card is what shows.
const KINDS = {
  pop: {
    from: 'transform:scale(0);opacity:0',
    build: [[0, 'transform:scale(0);opacity:0'], [0.2, 'transform:scale(1.22);opacity:1'], [0.36, 'transform:scale(1);opacity:1']],
    to: 'transform:scale(1);opacity:1',
    clear: [[0.28, 'transform:scale(0);opacity:0']],
  },
  fade: {
    from: 'opacity:0;transform:translateY(8px)',
    build: [[0, 'opacity:0;transform:translateY(8px)'], [0.5, 'opacity:1;transform:translateY(0)']],
    to: 'opacity:1;transform:translateY(0)',
    clear: [[0.3, 'opacity:0;transform:translateY(0)']],
  },
  slide: {
    from: 'opacity:0;transform:translateX(-14px)',
    build: [[0, 'opacity:0;transform:translateX(-14px)'], [0.45, 'opacity:1;transform:translateX(0)']],
    to: 'opacity:1;transform:translateX(0)',
    clear: [[0.3, 'opacity:0;transform:translateX(0)']],
  },
  flip: {
    from: 'transform:scaleX(0);opacity:0',
    build: [[0, 'transform:scaleX(0);opacity:0'], [0.28, 'transform:scaleX(1.06);opacity:1'], [0.4, 'transform:scaleX(1);opacity:1']],
    to: 'transform:scaleX(1);opacity:1',
    clear: [[0.3, 'transform:scaleX(0);opacity:0']],
  },
  drop: {
    from: 'transform:translateY(-70px);opacity:0',
    build: [[0, 'transform:translateY(-70px);opacity:0;animation-timing-function:cubic-bezier(.5,0,.9,.6)'], [0.3, 'transform:translateY(0);opacity:1'], [0.38, 'transform:translateY(-4px);opacity:1'], [0.46, 'transform:translateY(0);opacity:1']],
    to: 'transform:translateY(0);opacity:1',
    clear: [[0.3, 'transform:translateY(0);opacity:0']],
  },
  // Starts visible, fades out at its delay (the random graph under the name).
  out: {
    from: 'opacity:1',
    build: [[0, 'opacity:1'], [0.35, 'opacity:0']],
    to: 'opacity:0',
    clear: [[0.5, 'opacity:1']],
  },
};

class Card {
  constructor(file, w, h, th, { T = 12, sample = false } = {}) {
    Object.assign(this, { file, w, h, th, T, sample });
    this.body = [];
    this.defs = [];
    this.used = { 400: new Set(), 700: new Set() };
    this.anims = new Map();
  }
  // Returns the class list for an element of `kind` that builds at `delay` seconds.
  a(kind, delay) {
    const def = typeof kind === 'string' ? KINDS[kind] : kind;
    const name = typeof kind === 'string' ? kind : def.name;
    const d = Math.max(0, Math.round(delay * 20) / 20);
    const key = `${name}@${d}`;
    if (!this.anims.has(key)) this.anims.set(key, { def, d, cls: 'k' + this.anims.size.toString(36) });
    return 'a ' + this.anims.get(key).cls;
  }
  text(x, y, s, o = {}) {
    const weight = o.weight ?? 400;
    for (const ch of String(s)) this.used[weight].add(ch);
    const attrs = [
      `x="${r2(x)}"`, `y="${r2(y)}"`, `font-size="${o.size ?? 16}"`,
      weight === 700 ? 'font-weight="700"' : '',
      `fill="${o.fill ?? this.th.text}"`,
      o.anchor ? `text-anchor="${o.anchor}"` : '',
      o.cls ? `class="${o.cls}"` : '',
      o.spacing ? `letter-spacing="${o.spacing}"` : '',
    ].filter(Boolean).join(' ');
    return `<text ${attrs}>${esc(s)}</text>`;
  }
  add(...parts) {
    this.body.push(...parts);
  }
  // Card title row: three squares, a bold title and a muted note.
  title(title, note) {
    const th = this.th;
    const marks = [th.sq[2], th.sq[3], th.sq[4]].map((c, i) => `<rect x="${32 + i * 12}" y="28" width="9" height="9" rx="2" fill="${c}" class="${this.a('pop', 0.05 + i * 0.08)}"/>`).join('');
    this.add(marks, this.text(76, 38, title, { size: 18, weight: 700 }));
    if (note) this.add(this.text(this.w - 32 - (this.sample ? 120 : 0), 38, note, { size: 13, fill: th.muted, anchor: 'end' }));
  }
  async svg(title, desc) {
    const { th, w, h, T } = this;
    if (this.sample) {
      const label = this.sampleLabel ?? 'Sample data';
      const bw = charW(11) * label.length + 18;
      this.add(`<g><rect x="${w - 24 - bw}" y="22" width="${r2(bw)}" height="22" rx="4" fill="none" stroke="${th.border}"/>${this.text(w - 24 - bw / 2, 37, label, { size: 11, fill: th.muted, anchor: 'middle' })}</g>`);
    }
    const anims = [...this.anims.values()];
    const maxD = Math.max(0, ...anims.map((x) => x.d));
    const C = T - 0.9 - 0.1 * maxD; // when the card starts clearing
    const pct = (t) => `${r2((Math.min(Math.max(t, 0), T) / T) * 100)}%`;
    const kf = anims.map(({ def, d, cls }) => {
      const frames = [[0, def.from]];
      if (d > 0) frames.push([d, def.from]);
      for (const [t, p] of def.build) frames.push([d + t, p]);
      const lastBuild = d + def.build.at(-1)[0];
      const cs = Math.max(C + 0.1 * d, lastBuild + 0.2);
      frames.push([cs, def.to]);
      for (const [t, p] of def.clear) frames.push([cs + t, p]);
      frames.push([T, def.from]);
      const seen = new Set();
      const body = frames
        .map(([t, p]) => [pct(t), p])
        .filter(([k]) => (seen.has(k) ? false : seen.add(k)))
        .map(([k, p]) => `${k}{${p}}`).join('');
      return `@keyframes ${cls}{${body}}.${cls}{animation-name:${cls}}`;
    });
    const fonts = (await fontFace(400, this.used[400])) + (await fontFace(700, this.used[700]));
    const css = [
      fonts,
      'text{font-family:J,ui-monospace,SFMono-Regular,Menlo,monospace}',
      `.a{transform-box:fill-box;transform-origin:center;animation-duration:${T}s;animation-iteration-count:infinite;animation-timing-function:ease-out}`,
      ...kf,
      '.blink{animation:blink 1s steps(1) infinite}@keyframes blink{50%{opacity:0}}',
      '@media (prefers-reduced-motion:reduce){.a,.blink{animation:none!important}}',
    ].join('');
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title desc">`,
      `<title id="title">${esc(title)}</title><desc id="desc">${esc(desc)}</desc>`,
      `<style>${css}</style>`,
      this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '',
      `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="${th.card}" stroke="${th.border}"/>`,
      ...this.body,
      '</svg>',
    ].join('\n');
  }
}

// Empty-square background as a single pattern-filled rect.
function emptyGrid(card, id, x, y, cols, rows, cell, sq, rx, color) {
  const o = r2((cell - sq) / 2);
  card.defs.push(`<pattern id="${id}" x="${r2(x)}" y="${r2(y)}" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><rect x="${o}" y="${o}" width="${sq}" height="${sq}" rx="${rx}" fill="${color}"/></pattern>`);
  return `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(cols * cell)}" height="${r2(rows * cell)}" fill="url(#${id})"/>`;
}

// ---------- photo -> 40x40 levels ----------

async function photoSource() {
  const own = path.join(root, config.photo ?? 'profile/photo.jpg');
  if (config.photo && (await exists(own))) return { input: own, sample: false };
  const avatar = path.join(here, 'data', 'avatar');
  if (await exists(avatar)) return { input: avatar, sample: false };
  // Sample face so the card still works before a photo or avatar exists.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#f4f4f4"/>
    <path d="M60 400c10-80 70-115 140-115s130 35 140 115z" fill="#3a3a3a"/>
    <rect x="178" y="230" width="44" height="60" fill="#c9a48a"/>
    <ellipse cx="200" cy="170" rx="86" ry="104" fill="#d8b498"/>
    <path d="M112 160c-6-70 36-104 90-104s96 30 88 104c-12-30-30-50-58-56-30 14-80 20-120 56z" fill="#1d1d1d"/>
    <ellipse cx="166" cy="178" rx="11" ry="7" fill="#222"/><ellipse cx="234" cy="178" rx="11" ry="7" fill="#222"/>
    <path d="M148 160q18-10 36 0M216 160q18-10 36 0" stroke="#2a2a2a" stroke-width="6" fill="none"/>
    <path d="M200 185v32h-12" stroke="#a8826a" stroke-width="5" fill="none"/>
    <path d="M172 240q28 18 56 0" stroke="#8a4a42" stroke-width="7" fill="none" stroke-linecap="round"/></svg>`;
  return { input: Buffer.from(svg), sample: true };
}

async function faceLevels() {
  const { input, sample } = await photoSource();
  const N = 40;
  const square = await sharp(input).rotate().resize(480, 480, { fit: 'cover', position: sharp.strategy.attention }).toBuffer();
  const zoom = Math.max(1, Number(config.photoZoom) || 1);
  const side = Math.round(480 / zoom);
  const left = Math.round((480 - side) / 2);
  const top = Math.round((480 - side) * 0.35); // faces sit a little above centre
  const { data: px } = await sharp(square)
    .extract({ left, top, width: side, height: side })
    .resize(N, N, { kernel: 'lanczos3' })
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgb = (i) => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const border = [];
  for (let i = 0; i < N; i++) border.push(i, (N - 1) * N + i, i * N, i * N + N - 1);
  const ring = border.map(rgb);
  const med = [0, 1, 2].map((k) => ring.map((c) => c[k]).sort((a, b) => a - b)[ring.length >> 1]);
  const spread = ring.map((c) => dist(c, med)).sort((a, b) => a - b);
  const thr = Math.min(70, Math.max(26, spread[Math.floor(spread.length * 0.6)] * 1.4));

  // Background = pixels near the border colour that connect to the edge.
  const bg = new Uint8Array(N * N);
  const stack = border.filter((i) => dist(rgb(i), med) < thr);
  stack.forEach((i) => (bg[i] = 1));
  while (stack.length) {
    const i = stack.pop();
    const x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx;
      if (!bg[j] && dist(rgb(j), med) < thr) {
        bg[j] = 1;
        stack.push(j);
      }
    }
  }
  // If almost everything is background the photo wasn't plain-backed: keep it all.
  const bgCount = bg.reduce((s, v) => s + v, 0);
  if (bgCount > N * N * 0.85) bg.fill(0);

  // Equalised luminance -> 7 levels (0 = darkest).
  const lum = (i) => { const [r, g, b] = rgb(i); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const fg = [];
  for (let i = 0; i < N * N; i++) if (!bg[i]) fg.push(i);
  const sorted = fg.map(lum).sort((a, b) => a - b);
  const levels = new Int8Array(N * N).fill(-1);
  for (const i of fg) {
    const rank = sorted.findIndex((v) => v >= lum(i));
    levels[i] = Math.min(6, Math.floor((rank / sorted.length) * 7));
  }
  return { levels, N, sample };
}

// ---------- calendar maths ----------

function calendarModel(cal) {
  const days = cal.days;
  const counts = days.map((d) => d.count).filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p) => counts[Math.min(counts.length - 1, Math.floor(counts.length * p))] ?? 1;
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  const level = (c) => (c === 0 ? 0 : c <= q1 ? 1 : c <= q2 ? 2 : c <= q3 ? 3 : 4);
  const first = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const cells = days.map((d, i) => ({ ...d, level: level(d.count), week: Math.floor((i + first) / 7), day: (i + first) % 7, i }));

  let longest = { len: 0, start: -1, end: -1 };
  let run = 0;
  days.forEach((d, i) => {
    run = d.count > 0 ? run + 1 : 0;
    if (run > longest.len) longest = { len: run, start: i - run + 1, end: i };
  });
  let end = days.length - 1;
  if (days[end].count === 0) end--; // today isn't over yet
  let cur = 0;
  while (end - cur >= 0 && days[end - cur].count > 0) cur++;
  const current = { len: cur, start: end - cur + 1, end };
  return { cells, weeks: cells.at(-1).week + 1, longest, current, total: cal.total };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayLabel(dateStr, withYear) {
  const d = new Date(dateStr + 'T00:00:00Z');
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}${withYear ? `, ${d.getUTCFullYear()}` : ''}`;
}
function rangeLabel(days, s, e) {
  if (s < 0 || e < s) return 'no streak yet';
  const a = days[s].date, b = days[e].date;
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  const thisYear = b.slice(0, 4) === String(new Date().getUTCFullYear());
  if (a === b) return dayLabel(a, !thisYear);
  return `${dayLabel(a, !sameYear)} – ${dayLabel(b, !sameYear || !thisYear)}`;
}

// ---------- cards ----------

async function header(th, face) {
  const c = new Card('header', 1280, 420, th, { T: 14, sample: face.sample });
  c.sampleLabel = 'Sample photo';
  const { levels, N } = face;
  const cell = 9, sq = 7.4, rx = 1.6, x0 = 34, y0 = 30;
  c.add(emptyGrid(c, 'fe', x0, y0, N, N, cell, sq, rx, th.sq[0]));
  const shades = th.mode === 'light' ? [...th.ramp].reverse() : th.ramp; // dark pixels -> strong shades on light; flipped on dark
  const o = (cell - sq) / 2;
  const faceRects = [];
  for (let i = 0; i < N * N; i++) {
    if (levels[i] < 0) continue;
    const x = i % N, y = (i / N) | 0;
    const d = 0.1 + ((x + y) / (2 * N)) * 1.5;
    faceRects.push(`<rect x="${r2(x0 + x * cell + o)}" y="${r2(y0 + y * cell + o)}" width="${sq}" height="${sq}" rx="${rx}" fill="${shades[levels[i]]}" class="${c.a('pop', d)}"/>`);
  }
  c.add(`<g>${faceRects.join('')}</g>`);

  // Name in a 5x7 pixel font over a contribution-graph grid.
  const name = String(config.name).toUpperCase().slice(0, 8);
  const glyphs = [...name].map((ch) => PIX[ch] ?? PIX[' ']);
  const nameCols = glyphs.length * 6 - 1;
  const cols = nameCols + 2, rows = 9;
  const areaX = 440, areaW = 1280 - areaX - 40;
  const gc = Math.min(20, Math.floor(areaW / cols));
  const gs = gc - 3;
  const gx = areaX, gy = 56;
  c.add(emptyGrid(c, 'ng', gx, gy, cols, rows, gc, gs, 2.5, th.sq[0]));
  const lit = new Set();
  glyphs.forEach((g, k) => g.forEach((row, ry) => [...row].forEach((ch, rx2) => ch === '#' && lit.add(`${1 + k * 6 + rx2},${1 + ry}`))));
  const r = rng('graph' + name);
  const noise = [], on = [], clips = [];
  const go = (gc - gs) / 2;
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      const px = r2(gx + x * gc + go), py = r2(gy + y * gc + go);
      const v = r();
      const lvl = v < 0.42 ? 0 : v < 0.7 ? 1 : v < 0.88 ? 2 : v < 0.97 ? 3 : 4;
      const t = 0.9 + x * 0.045 + y * 0.012;
      if (lvl > 0) noise.push(`<rect x="${px}" y="${py}" width="${gs}" height="${gs}" rx="2.5" fill="${th.sq[lvl]}" opacity="0" class="${c.a('out', t)}"/>`);
      if (lit.has(`${x},${y}`)) {
        on.push(`<rect x="${px}" y="${py}" width="${gs}" height="${gs}" rx="2.5" fill="${th.strong}" class="${c.a('pop', t + 0.05)}"/>`);
        clips.push(`<rect x="${px}" y="${py}" width="${gs}" height="${gs}" rx="2.5"/>`);
      }
    }
  }
  c.add(`<g>${noise.join('')}</g>`, `<g>${on.join('')}</g>`);
  // Soft light sweeping across the lit squares.
  const gw = cols * gc, sw = 220;
  c.defs.push(`<clipPath id="nc">${clips.join('')}</clipPath>`);
  c.defs.push(`<linearGradient id="sg" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity="${th.mode === 'light' ? 0.55 : 0.6}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  const sweep = {
    name: 'sweep',
    from: 'transform:translateX(0);opacity:0',
    build: [[0, 'transform:translateX(0);opacity:1;animation-timing-function:ease-in-out'], [1.5, `transform:translateX(${gw + sw}px);opacity:1`]],
    to: `transform:translateX(${gw + sw}px);opacity:0`,
    clear: [[0.05, 'transform:translateX(0);opacity:0']],
  };
  const lastName = 0.9 + (cols - 1) * 0.045 + 0.4;
  c.add(`<g clip-path="url(#nc)"><rect x="${gx - sw}" y="${gy}" width="${sw}" height="${rows * gc}" fill="url(#sg)" class="${c.a(sweep, lastName)}"/></g>`);

  // Role and location underneath.
  const roleLines = wrap(config.role, Math.floor(areaW / charW(24)), 2);
  let ty = gy + rows * gc + 52;
  roleLines.forEach((line, i) => {
    c.add(c.text(gx, ty, line, { size: 24, weight: i === 0 ? 700 : 400, cls: c.a('fade', 2.4 + i * 0.2) }));
    ty += 34;
  });
  const loc = [config.location, `@${config.username}`, data.followers != null ? `${fmt(data.followers)} followers` : null].filter(Boolean).join('  ·  ');
  c.add(`<rect x="${gx}" y="${ty - 4}" width="10" height="10" rx="2" fill="${th.accent}" class="${c.a('pop', 2.9)}"/>`);
  c.add(c.text(gx + 20, ty + 5, loc, { size: 16, fill: th.muted, cls: c.a('fade', 2.9) }));
  return c.svg(`${config.name}: ${config.role}`, `Header card with ${config.name}'s photo drawn as a grid of squares and the name lit up on a contribution graph. ${config.role}, ${config.location}.`);
}

async function about(th) {
  const items = config.about.slice(0, 6);
  const step = 52, top = 96;
  const c = new Card('about', 1280, top + items.length * step - 10, th);
  c.title('about', 'git log --graph --oneline');
  const nx = 48;
  items.forEach((it, i) => {
    const y = top + i * step;
    const d = 0.35 + i * 0.5;
    if (i < items.length - 1) {
      // branch line made of small squares, drawn down to the next commit
      const segs = 5;
      for (let s = 0; s < segs; s++) {
        const sy = y + 6 + 2 + s * ((step - 12) / segs);
        c.add(`<rect x="${nx + 4}" y="${r2(sy)}" width="6" height="6" rx="1.2" fill="${th.sq[2]}" class="${c.a('pop', d + 0.15 + s * 0.07)}"/>`);
      }
    }
    c.add(`<rect x="${nx}" y="${y - 7}" width="14" height="14" rx="3" fill="${i === 0 ? th.strong : th.sq[3]}" class="${c.a('pop', d)}"/>`);
    const hash = createHash('sha1').update(`${it.message}\n${it.date}`).digest('hex').slice(0, 7);
    let x = 84;
    const parts = [];
    parts.push(c.text(x, y + 6, hash, { size: 18, weight: 700, fill: th.accent }));
    x += charW(18) * 8;
    if (i === 0) {
      parts.push(c.text(x, y + 6, '(HEAD -> main)', { size: 18, weight: 700, fill: th.strong }));
      x += charW(18) * 15;
    }
    const dateW = charW(16) * it.date.length;
    const room = Math.floor((1280 - 40 - dateW - 24 - x) / charW(18));
    parts.push(c.text(x, y + 6, clip(it.message, room), { size: 18 }));
    parts.push(c.text(1240, y + 6, it.date, { size: 16, fill: th.muted, anchor: 'end' }));
    c.add(`<g class="${c.a('slide', d + 0.08)}">${parts.join('')}</g>`);
  });
  return c.svg('About me as a git log', items.map((it) => `${it.message} (${it.date})`).join('. '));
}

async function stack(th) {
  const tools = config.stack.slice(0, 16);
  const per = 8, gap = 16, x0 = 40, y0 = 72;
  const tile = (1280 - 2 * x0 - gap * (per - 1)) / per;
  const rows = Math.ceil(tools.length / per);
  const c = new Card('stack', 1280, y0 + rows * (tile + gap) + 16, th);
  c.title('stack', `${tools.length} tools`);
  tools.forEach((t, i) => {
    const x = x0 + (i % per) * (tile + gap), y = y0 + Math.floor(i / per) * (tile + gap);
    const label = clip(t.name, Math.floor((tile - 12) / charW(15)));
    c.add(`<g class="${c.a('flip', 0.25 + i * 0.12)}">` +
      `<rect x="${r2(x)}" y="${y}" width="${r2(tile)}" height="${r2(tile)}" rx="8" fill="${th.sq[0]}" stroke="${th.border}"/>` +
      icon(t.icon, r2(x + tile / 2 - 26), y + 24, 52, th.accent) +
      c.text(x + tile / 2, y + tile - 22, label, { size: 15, anchor: 'middle' }) + '</g>');
  });
  return c.svg('Tech stack', `Tools I use: ${tools.map((t) => t.name).join(', ')}.`);
}

async function stats(th) {
  const c = new Card('stats', 630, 380, th, { sample: SAMPLE });
  c.title('stats', SAMPLE ? null : 'all time');
  const items = [
    ['commits', data.stats.commits], ['PRs', data.stats.prs], ['issues', data.stats.issues],
    ['stars', data.stats.stars], ['repos', data.stats.repos],
  ];
  const maxRows = 12, sq = 13, cell = 16, colsPer = 4;
  const maxV = Math.max(1, ...items.map(([, v]) => v));
  const base = 318;
  const colW = (630 - 64) / items.length;
  items.forEach(([label, v], k) => {
    const rowsN = v > 0 ? Math.max(1, Math.round((maxRows * Math.log10(v + 1)) / Math.log10(maxV + 1))) : 0;
    const tw = colsPer * cell - (cell - sq);
    const tx = 32 + k * colW + (colW - tw) / 2;
    const ghost = [], blocks = [];
    for (let ry = 0; ry < maxRows; ry++) {
      for (let cx = 0; cx < colsPer; cx++) {
        const x = r2(tx + cx * cell), y = base - (ry + 1) * cell;
        if (ry < rowsN) {
          const lvl = 2 + Math.min(2, Math.floor((ry / maxRows) * 3));
          blocks.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2" fill="${th.sq[lvl]}" class="${c.a('drop', 0.3 + k * 0.22 + ry * 0.08 + cx * 0.02)}"/>`);
        } else ghost.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2" fill="${th.sq[0]}"/>`);
      }
    }
    c.add(ghost.join(''), blocks.join(''));
    const topY = base - rowsN * cell - 12;
    c.add(c.text(tx + tw / 2, topY, fmt(v), { size: 22, weight: 700, anchor: 'middle', cls: c.a('fade', 0.4 + k * 0.22 + rowsN * 0.08) }));
    c.add(c.text(tx + tw / 2, base + 28, label, { size: 14, fill: th.muted, anchor: 'middle' }));
  });
  c.add(c.text(598, 362, 'log scale', { size: 11, fill: th.muted, anchor: 'end' }));
  const desc = items.map(([l, v]) => `${v} ${l}`).join(', ');
  return c.svg('GitHub stats', `${SAMPLE ? 'Sample data: ' : ''}${desc}.`);
}

async function languages(th) {
  const c = new Card('languages', 630, 380, th, { sample: SAMPLE });
  c.title('languages', SAMPLE ? null : 'by code size');
  const total = data.languages.reduce((s, l) => s + l.size, 0) || 1;
  const top = data.languages.slice(0, 5);
  const rest = data.languages.slice(5).reduce((s, l) => s + l.size, 0);
  const list = [...top.map((l) => ({ name: l.name, size: l.size }))];
  if (rest > 0) list.push({ name: 'Other', size: rest });
  // largest remainder so the squares add up to exactly 100
  const raw = list.map((l) => (l.size / total) * 100);
  const sq = raw.map(Math.floor);
  let left = 100 - sq.reduce((s, v) => s + v, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { sq[i]++; left--; } });
  const shadePicks = [6, 5, 4, 3, 2, 1];
  const colors = list.map((l, i) => (l.name === 'Other' ? th.sq[1] : th.ramp[shadePicks[i]]));
  if (th.mode === 'dark') list.forEach((l, i) => { if (l.name === 'Other') colors[i] = th.ramp[0]; });

  const cell = 25, s = 21, gx = 36, gy = 84;
  c.add(emptyGrid(c, 'lg', gx, gy, 10, 10, cell, s, 3, th.sq[0]));
  let n = 0;
  const cells = [];
  list.forEach((l, li) => {
    for (let k = 0; k < sq[li]; k++, n++) {
      const x = gx + (n % 10) * cell + 2, y = gy + Math.floor(n / 10) * cell + 2;
      cells.push(`<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${colors[li]}" class="${c.a('pop', 0.25 + n * 0.022)}"/>`);
    }
  });
  c.add(cells.join(''));
  list.forEach((l, i) => {
    const y = 104 + i * 38;
    const d = 0.3 + i * 0.25;
    c.add(`<g class="${c.a('slide', d)}"><rect x="320" y="${y - 12}" width="14" height="14" rx="3" fill="${colors[i]}"/>` +
      c.text(346, y, clip(l.name, 14), { size: 16 }) +
      c.text(598, y, `${sq[i]}%`, { size: 16, weight: 700, fill: th.muted, anchor: 'end' }) + '</g>');
  });
  c.add(c.text(36, 362, 'each square = 1%', { size: 11, fill: th.muted }));
  return c.svg('Languages', `${SAMPLE ? 'Sample data: ' : ''}${list.map((l, i) => `${l.name} ${sq[i]}%`).join(', ')}.`);
}

async function streak(th) {
  const m = calendarModel(data.calendar);
  const c = new Card('streak', 1280, 256, th, { T: 13, sample: SAMPLE });
  c.title('contributions', SAMPLE ? null : 'last 12 months');
  const cell = 15, sq = 12, gx = 40, gy = 92;
  const shift = Math.max(0, m.weeks - 53);
  c.add(emptyGrid(c, 'cg', gx, gy, Math.min(53, m.weeks), 7, cell, sq, 2.4, th.sq[0]));
  // month labels
  let lastMonth = -1;
  for (const d of m.cells) {
    if (d.day !== 0 || d.week < shift) continue;
    const mo = Number(d.date.slice(5, 7)) - 1;
    if (mo !== lastMonth && d.week - shift < 51) {
      c.add(c.text(gx + (d.week - shift) * cell, gy - 10, MONTHS[mo], { size: 11, fill: th.muted }));
      lastMonth = mo;
    }
  }
  const o = (cell - sq) / 2;
  const pos = (d) => [r2(gx + (d.week - shift) * cell + o), r2(gy + d.day * cell + o)];
  const cells = [];
  for (const d of m.cells) {
    if (d.week < shift || d.level === 0) continue;
    const [x, y] = pos(d);
    cells.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.4" fill="${th.sq[d.level]}" class="${c.a('pop', 0.15 + (d.week - shift) * 0.026 + d.day * 0.012)}"/>`);
  }
  c.add(cells.join(''));
  // longest streak lights up one day at a time
  const L = m.longest;
  if (L.len > 0) {
    const stepT = Math.min(0.12, 2.2 / L.len);
    const hl = [];
    for (let i = L.start; i <= L.end; i++) {
      const d = m.cells[i];
      if (d.week < shift) continue;
      const [x, y] = pos(d);
      hl.push(`<rect x="${x - 1}" y="${y - 1}" width="${sq + 2}" height="${sq + 2}" rx="3" fill="${th.strong}" stroke="${th.text}" stroke-width="1.5" class="${c.a('pop', 1.9 + (i - L.start) * stepT)}"/>`);
    }
    c.add(hl.join(''));
  }
  // legend
  const ly = gy + 7 * cell + 22;
  c.add(c.text(gx, ly + 10, 'less', { size: 11, fill: th.muted }));
  [0, 1, 2, 3, 4].forEach((l) => c.add(`<rect x="${gx + 40 + l * 15}" y="${ly}" width="12" height="12" rx="2.4" fill="${th.sq[l]}"/>`));
  c.add(c.text(gx + 40 + 5 * 15 + 6, ly + 10, 'more', { size: 11, fill: th.muted }));
  c.add(`<rect x="${gx + 190}" y="${ly}" width="12" height="12" rx="2.4" fill="${th.strong}" stroke="${th.text}" stroke-width="1.5"/>`);
  c.add(c.text(gx + 210, ly + 10, 'longest streak', { size: 11, fill: th.muted }));

  // numbers on the right
  const days = m.cells;
  const rows = [
    [fmt(m.total), 'contributions', rangeLabel(days, 0, days.length - 1)],
    [`${m.current.len}`, m.current.len === 1 ? 'day current streak' : 'days current streak', m.current.len ? rangeLabel(days, m.current.start, m.current.end) : 'start one today'],
    [`${L.len}`, L.len === 1 ? 'day longest streak' : 'days longest streak', rangeLabel(days, L.start, L.end)],
  ];
  const rx0 = 880;
  c.add(`<rect x="${rx0 - 24}" y="84" width="1" height="${7 * cell + 8}" fill="${th.border}"/>`);
  rows.forEach(([num, label, sub], i) => {
    const y = 112 + i * 52;
    c.add(`<g class="${c.a('slide', 0.6 + i * 0.45)}">` +
      c.text(rx0, y + 8, num, { size: 30, weight: 700, fill: i === 2 ? th.strong : th.text }) +
      c.text(rx0 + 112, y - 2, label, { size: 15 }) +
      c.text(rx0 + 112, y + 17, sub, { size: 12, fill: th.muted }) + '</g>');
  });
  return c.svg('Contribution graph and streaks', `${SAMPLE ? 'Sample data: ' : ''}${m.total} contributions in the last year. Current streak ${m.current.len} days. Longest streak ${L.len} days (${rangeLabel(days, L.start, L.end)}).`);
}

async function projectsHeading(th) {
  const c = new Card('projects', 1280, 96, th, { sample: projectsSample });
  c.add(`<rect x="32" y="34" width="9" height="9" rx="2" fill="${th.sq[2]}" class="${c.a('pop', 0.05)}"/><rect x="44" y="34" width="9" height="9" rx="2" fill="${th.sq[3]}" class="${c.a('pop', 0.13)}"/><rect x="56" y="34" width="9" height="9" rx="2" fill="${th.sq[4]}" class="${c.a('pop', 0.21)}"/>`);
  c.add(c.text(76, 46, '~/projects', { size: 22, weight: 700 }));
  c.add(c.text(76, 72, `${projects.length} repos · click a card to open it`, { size: 14, fill: th.muted, cls: c.a('fade', 0.3) }));
  // a strip of squares on the right
  const r = rng('strip');
  for (let i = 0; i < 28; i++) {
    const lvl = 1 + Math.floor(r() * 4);
    c.add(`<rect x="${(projectsSample ? 600 : 760) + i * 17}" y="40" width="13" height="13" rx="2.4" fill="${th.sq[lvl]}" class="${c.a('pop', 0.3 + i * 0.05)}"/>`);
  }
  return c.svg('Projects', `${projects.length} projects follow.`);
}

async function project(th, p, idx) {
  const c = new Card(`project-${idx + 1}`, 630, 210, th, { sample: projectsSample });
  const name = clip(p.name, projectsSample ? 26 : 36);
  c.add(`<rect x="32" y="32" width="16" height="16" rx="3" fill="${th.accent}" class="${c.a('pop', 0.1)}"/>`);
  c.add(c.text(60, 46, name, { size: 22, weight: 700, fill: th.strong, cls: c.a('slide', 0.15) }));
  const lines = wrap(p.description || 'No description yet.', Math.floor((630 - 64) / charW(15)), 3);
  lines.forEach((l, i) => c.add(c.text(32, 84 + i * 22, l, { size: 15, cls: c.a('fade', 0.35 + i * 0.12) })));
  // language square + tags
  let x = 32;
  const by = 172;
  if (p.language) {
    c.add(`<rect x="${x}" y="${by - 11}" width="12" height="12" rx="2.4" fill="${th.accent}" class="${c.a('pop', 0.8)}"/>`);
    c.add(c.text(x + 20, by, p.language, { size: 14, fill: th.muted, cls: c.a('fade', 0.85) }));
    x += 20 + charW(14) * p.language.length + 22;
  }
  (p.tags ?? []).slice(0, 3).forEach((t, i) => {
    const w = charW(12) * t.length + 16;
    if (x + w > 600) return;
    c.add(`<g class="${c.a('pop', 1.0 + i * 0.12)}"><rect x="${r2(x)}" y="${by - 16}" width="${r2(w)}" height="22" rx="4" fill="${th.sq[0]}" stroke="${th.border}"/>` +
      c.text(x + w / 2, by, t, { size: 12, fill: th.text, anchor: 'middle' }) + '</g>');
    x += w + 8;
  });
  // corner squares
  for (let i = 0; i < 4; i++) c.add(`<rect x="${630 - 36 - i * 14}" y="${210 - 30}" width="10" height="10" rx="2" fill="${th.sq[4 - i]}" class="${c.a('pop', 1.2 + i * 0.08)}"/>`);
  return c.svg(`Project: ${p.name}`, `${p.description}${p.language ? ` Language: ${p.language}.` : ''}${p.tags?.length ? ` Tags: ${p.tags.join(', ')}.` : ''}`);
}

async function linkButton(th, l, idx) {
  const c = new Card(`link-${idx + 1}`, 290, 84, th);
  c.add(`<g class="${c.a('pop', 0.2)}">${icon(l.icon, 26, 24, 36, th.accent)}</g>`);
  c.add(c.text(78, 50, l.label, { size: 20, weight: 700, cls: c.a('slide', 0.35) }));
  for (let i = 0; i < 3; i++) c.add(`<rect x="${250 - i * 13}" y="37" width="10" height="10" rx="2" fill="${th.sq[4 - i]}" class="${c.a('pop', 0.5 + (2 - i) * 0.1)}"/>`);
  return c.svg(l.label, `Link to ${l.label}.`);
}

async function footer(th) {
  const c = new Card('footer', 1280, 176, th);
  const line1 = '$ git push origin main';
  const fs = 20, cw = charW(fs);
  const tw = line1.length * cw + 4;
  // typed text: a card-coloured cover slides off in steps, one character at a time
  const type = {
    name: 'type',
    from: 'transform:translateX(0)',
    build: [[0, `transform:translateX(0);animation-timing-function:steps(${line1.length},end)`], [1.2, `transform:translateX(${r2(tw)}px)`]],
    to: `transform:translateX(${r2(tw)}px)`,
    clear: [[0.01, 'transform:translateX(0)']],
  };
  c.add(c.text(40, 54, line1, { size: fs, weight: 700 }));
  c.add(`<rect x="${r2(40 + tw - tw)}" y="30" width="${r2(tw + 4)}" height="34" fill="${th.card}" style="transform:translateX(${r2(tw)}px)" class="${c.a(type, 0.2)}"/>`);
  // progress bar of squares
  const n = 50, cell = 24, sq = 19, bx = 40, by = 82;
  c.add(emptyGrid(c, 'pb', bx, by, n, 1, cell, sq, 3, th.sq[0]));
  const bar = [];
  for (let i = 0; i < n; i++) {
    const lvl = 1 + Math.min(3, Math.floor((i / n) * 4));
    bar.push(`<rect x="${r2(bx + i * cell + (cell - sq) / 2)}" y="${r2(by + (cell - sq) / 2)}" width="${sq}" height="${sq}" rx="3" fill="${th.sq[lvl]}" class="${c.a('pop', 1.5 + i * 0.04)}"/>`);
  }
  c.add(bar.join(''));
  c.add(c.text(1240, 72, 'Writing objects: 100%', { size: 13, fill: th.muted, anchor: 'end', cls: c.a('fade', 3.4) }));
  const line3 = 'Everything up-to-date';
  c.add(c.text(40, 146, line3, { size: fs, cls: c.a('fade', 3.6) }));
  c.add(`<g class="${c.a('fade', 3.7)}"><rect x="${r2(40 + line3.length * cw + 8)}" y="129" width="11" height="20" fill="${th.accent}" class="blink"/></g>`);
  return c.svg('git push origin main: Everything up-to-date', 'Footer: a terminal pushing to main, a bar of squares filling up, then Everything up-to-date.');
}

// ---------- build ----------

const cardsDir = path.join(here, 'cards');
await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });

const face = await faceLevels();
const links = config.links.filter((l) => l.url);
const outputs = []; // [file, svgLight, svgDark]

for (const mode of ['light', 'dark']) {
  const th = makeTheme(mode);
  const jobs = [
    ['header', () => header(th, face)],
    ['about', () => about(th)],
    ['stack', () => stack(th)],
    ['stats', () => stats(th)],
    ['languages', () => languages(th)],
    ['streak', () => streak(th)],
    ['projects', () => projectsHeading(th)],
    ...projects.map((p, i) => [`project-${i + 1}`, () => project(th, p, i)]),
    ...links.map((l, i) => [`link-${i + 1}`, () => linkButton(th, l, i)]),
    ['footer', () => footer(th)],
  ];
  for (const [file, fn] of jobs) {
    const svg = await fn();
    await writeFile(path.join(cardsDir, `${file}-${mode}.svg`), svg);
    outputs.push([file, mode, svg.length]);
  }
}

// ---------- README ----------

const pic = (file, alt, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${file}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${file}-light.svg"><img src="profile/cards/${file}-light.svg" alt="${esc(alt)}" width="${width}"></picture>`;
const linked = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;

const s = data.stats;
const m = calendarModel(data.calendar);
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->

<p align="center">
  ${pic('header', `${config.name}: ${config.role}, ${config.location}`, '100%')}
</p>

<p align="center">
  ${pic('about', `About: ${config.about.map((a) => a.message).join('; ')}`, '100%')}
</p>

<p align="center">
  ${pic('stack', `Stack: ${config.stack.map((t) => t.name).join(', ')}`, '100%')}
</p>

<p align="center">
  ${pic('stats', `${SAMPLE ? 'Sample ' : ''}GitHub stats: ${s.commits} commits, ${s.prs} pull requests, ${s.issues} issues, ${s.stars} stars, ${s.repos} repos`, '49%')}
  ${pic('languages', `${SAMPLE ? 'Sample ' : ''}Top languages: ${data.languages.slice(0, 5).map((l) => l.name).join(', ')}`, '49%')}
</p>

<p align="center">
  ${pic('streak', `${SAMPLE ? 'Sample ' : ''}Contribution graph: ${m.total} contributions in the last year, current streak ${m.current.len} days, longest streak ${m.longest.len} days`, '100%')}
</p>

<p align="center">
  ${pic('projects', 'Projects', '100%')}
</p>

<p align="center">
${projects.map((p, i) => `  ${linked(p.url, pic(`project-${i + 1}`, `${p.name}: ${p.description}`, '49%'))}`).join('\n')}
</p>

<p align="center">
${links.map((l, i) => `  ${linked(l.url, pic(`link-${i + 1}`, l.label, '23%'))}`).join('\n')}
</p>

<p align="center">
  ${pic('footer', 'git push origin main: Everything up-to-date', '100%')}
</p>
`;
await writeFile(path.join(root, 'README.md'), readme);

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`render: ${outputs.length} cards (${SAMPLE ? 'sample data' : `data from ${data.fetchedAt}`}${face.sample ? ', sample photo' : ''})`);
for (const [file, mode, size] of outputs) console.log(`  ${file}-${mode}.svg  ${kb(size)}`);
