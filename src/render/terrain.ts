/**
 * Zemin: çimen dokusu, ışık, binalar arası toprak yollar, bina meydanları ve süsler (ağaç
 * kümeleri, kaya, çalı, çiçek öbekleri, gölet). Bir kez tuvale çizilir; oyunda maliyeti yok.
 * Işık sol üstten; gölgeler sağ alta düşer. `random` tohumlu: aynı harita hep aynı görünür.
 * Renkler ve süs sayıları temadan gelir (yaz, sonbahar, kış, bozkır).
 */
import type { Relief } from '../core/types.ts';
import { fill, line, linear, radial, softShadow, type Ctx } from './paint.ts';
import { insideRelief, nearReliefEdge, reliefOutline } from './relief.ts';

export interface GroundSpot {
  readonly x: number;
  readonly y: number;
}

/** Süs konmayacak dikdörtgen (arayüzün altı): x, y, genişlik, yükseklik. */
export type GroundRect = readonly [number, number, number, number];

/** Yol: dünya biriminde köşe noktaları [x0, y0, x1, y1, ...]. */
export type Road = readonly number[];

type RGB = readonly [number, number, number];
/** Yuvarlak yeşillik (ağaç tacı, çalı): açık, orta, koyu, kontur, parıltı. */
type Foliage = readonly [string, string, string, string, string];

export interface Theme {
  /** Zemin lekeleri. */
  readonly ground: { readonly dark: RGB; readonly mid: RGB; readonly light: RGB; readonly dry: RGB };
  /** Ot öbeği renkleri (koyu, açık) ve sayısı. */
  readonly tuft: readonly [string, string];
  readonly tufts: number;
  /** Çiçek öbeği renkleri ve sayısı. */
  readonly flowers: readonly string[];
  readonly flowerBeds: number;
  /** Yere dökülmüş yaprak renkleri (sonbahar). */
  readonly litter: readonly string[];
  /** Bina meydanının toprağı. */
  readonly plaza: RGB;
  /** Yol: gölge, gövde, orta şerit, tekerlek izi. */
  readonly road: readonly [string, string, string, string];
  /** Yapraklı ağaçların taç renkleri (her ağaç birini seçer); boşsa ağaçlar çıplak. */
  readonly leaves: readonly Foliage[];
  readonly pine: readonly [string, string, string];
  /** İğne yapraklıların payı ve toplam ağaç sayısı. */
  readonly pineShare: number;
  readonly trees: number;
  readonly bush: Foliage;
  readonly bushes: number;
  readonly rocks: number;
  /** Kayanın üstündeki yosun; yoksa çıplak. */
  readonly moss: string | null;
  /** Ağaçların, çalıların ve kayaların üstünde kar. */
  readonly snow: boolean;
  /** Gölet: su renkleri (yukarıdan aşağı); `ice` ise donmuş. Nilüfer ve saz renkleri. */
  readonly water: readonly [string, string, string];
  readonly ice: boolean;
  readonly lily: string | null;
  readonly reed: readonly [string, string, string];
  /** Kıyı toprağı. */
  readonly shore: RGB;
  /** Yayla yamacı: üst ve alt renk, kenar çizgisi. */
  readonly cliff: { readonly top: RGB; readonly bottom: RGB; readonly line: string };
  /** Işık: sol üst ılık parıltı ve sağ alt / kenar gölgesi (r,g,b). */
  readonly sun: string;
  readonly shade: string;
  readonly vignette: number;
}

const MEADOW: Theme = {
  ground: { dark: [52, 92, 44], mid: [78, 124, 58], light: [108, 150, 70], dry: [138, 160, 82] },
  tuft: ['rgba(34,70,30,0.75)', 'rgba(118,166,84,0.8)'],
  tufts: 1500,
  flowers: ['#fff6e0', '#ffd75e', '#f49ac0', '#b9a6ff', '#ff8a5c'],
  flowerBeds: 26,
  litter: [],
  plaza: [140, 114, 72],
  road: ['rgba(70,58,30,0.28)', '#a3875a', 'rgba(214,190,140,0.35)', 'rgba(96,74,42,0.4)'],
  leaves: [['#6aa84e', '#447f37', '#2e5b28', 'rgba(20,40,18,0.75)', 'rgba(190,230,140,0.35)']],
  pine: ['#3f7a45', '#2f6338', '#1f4527'],
  pineShare: 0.35,
  trees: 46,
  bush: ['#5d9a45', '#3f7432', '#2c5826', 'rgba(22,44,20,0.7)', ''],
  bushes: 22,
  rocks: 14,
  moss: 'rgba(90,130,60,0.6)',
  snow: false,
  water: ['#2f6f86', '#3f8aa0', '#5aa7b8'],
  ice: false,
  lily: '#4f8a3c',
  reed: ['#3d6a2c', '#4f7f36', '#6b4a2a'],
  shore: [120, 104, 66],
  cliff: { top: [150, 128, 92], bottom: [92, 74, 52], line: 'rgba(42,30,18,0.75)' },
  sun: '255,244,200',
  shade: '0,25,10',
  vignette: 0.42,
};

export const THEMES = {
  /** Yaz çayırı. */
  meadow: MEADOW,
  /** Sonbahar: sararmış ot, turuncu-kırmızı-sarı ağaçlar, yere dökülmüş yapraklar. */
  autumn: {
    ...MEADOW,
    ground: { dark: [92, 96, 46], mid: [130, 124, 60], light: [166, 150, 76], dry: [188, 148, 80] },
    tuft: ['rgba(82,72,30,0.75)', 'rgba(198,172,92,0.8)'],
    tufts: 1300,
    flowers: ['#ffb347', '#e8603c', '#f2d16b'],
    flowerBeds: 8,
    litter: ['#e8903a', '#c8532e', '#e8c04a', '#a8642a'],
    leaves: [
      ['#f0a848', '#d07a2c', '#8f4a1c', 'rgba(60,30,12,0.75)', 'rgba(255,226,160,0.4)'],
      ['#e2674a', '#b23e2e', '#742420', 'rgba(56,18,12,0.75)', 'rgba(255,190,160,0.35)'],
      ['#f2cf5a', '#cf9e2e', '#8a6418', 'rgba(60,40,10,0.75)', 'rgba(255,240,180,0.4)'],
      ['#9aa84e', '#6f7f37', '#4a5b28', 'rgba(36,40,18,0.75)', 'rgba(220,230,150,0.35)'],
    ],
    pine: ['#3c6e44', '#2c5a36', '#1c3f26'],
    pineShare: 0.2,
    trees: 50,
    bush: ['#c08a3c', '#93602a', '#5e3c1a', 'rgba(50,30,12,0.7)', ''],
    moss: 'rgba(150,120,50,0.6)',
    water: ['#2c5f70', '#3a7686', '#5a95a0'],
    lily: '#8a8a3c',
    reed: ['#7a6a32', '#8e7c3a', '#5a3a1e'],
    cliff: { top: [156, 122, 84], bottom: [96, 68, 44], line: 'rgba(48,28,14,0.75)' },
    sun: '255,222,160',
    shade: '40,20,5',
  },
  /** Kış: karlı zemin, karlı çamlar ve çıplak ağaçlar, donmuş gölet. */
  winter: {
    ...MEADOW,
    ground: { dark: [182, 196, 212], mid: [212, 222, 234], light: [238, 243, 249], dry: [168, 176, 172] },
    tuft: ['rgba(110,100,70,0.6)', 'rgba(150,140,100,0.55)'],
    tufts: 260,
    flowers: [],
    flowerBeds: 0,
    plaza: [150, 138, 120],
    road: ['rgba(60,60,70,0.25)', '#9a8a72', 'rgba(235,238,244,0.35)', 'rgba(80,66,50,0.4)'],
    leaves: [],
    pine: ['#3a6a52', '#2b5444', '#1c3a2f'],
    pineShare: 0.65,
    trees: 46,
    bush: ['#4f7a5c', '#3a5e46', '#27412f', 'rgba(20,36,26,0.7)', ''],
    bushes: 14,
    rocks: 12,
    moss: null,
    snow: true,
    water: ['#9cc6da', '#bcdcea', '#e0f0f7'],
    ice: true,
    lily: null,
    reed: ['#8a7a52', '#9c8a5c', '#6a5030'],
    shore: [150, 150, 158],
    cliff: { top: [150, 160, 176], bottom: [86, 96, 116], line: 'rgba(30,36,52,0.75)' },
    sun: '255,255,255',
    shade: '20,40,70',
    vignette: 0.36,
  },
  /** Kurak bozkır: sarı ot, seyrek ağaç, bol kaya. */
  steppe: {
    ...MEADOW,
    ground: { dark: [134, 124, 66], mid: [168, 152, 86], light: [198, 180, 110], dry: [214, 188, 126] },
    tuft: ['rgba(108,94,42,0.75)', 'rgba(216,198,122,0.8)'],
    tufts: 1100,
    flowers: ['#fff6e0', '#f2d16b', '#c9a0dc'],
    flowerBeds: 8,
    plaza: [168, 136, 88],
    road: ['rgba(90,70,30,0.25)', '#c0a06a', 'rgba(236,214,160,0.4)', 'rgba(120,92,50,0.4)'],
    leaves: [['#a3ad5c', '#7d8a40', '#56602c', 'rgba(40,40,18,0.75)', 'rgba(232,232,170,0.35)']],
    pine: ['#5f7a45', '#4a6338', '#33452a'],
    pineShare: 0.3,
    trees: 22,
    bush: ['#9aa060', '#76803f', '#525a2a', 'rgba(40,40,18,0.7)', ''],
    bushes: 26,
    rocks: 26,
    moss: null,
    water: ['#2f7a86', '#45a0a8', '#6cc0c0'],
    reed: ['#6a7a3a', '#7a8a40', '#6b4a2a'],
    shore: [150, 126, 80],
    cliff: { top: [206, 150, 96], bottom: [138, 86, 50], line: 'rgba(70,36,16,0.75)' },
    sun: '255,236,190',
    shade: '50,30,10',
    vignette: 0.38,
  },
} as const satisfies Record<string, Theme>;

export type ThemeId = keyof typeof THEMES;

export function isThemeId(id: string): id is ThemeId {
  return Object.hasOwn(THEMES, id);
}

export function drawGround(
  ctx: Ctx,
  w: number,
  h: number,
  spots: readonly GroundSpot[],
  random: () => number,
  avoid: readonly GroundRect[] = [],
  roads: readonly Road[] = [],
  theme: Theme = MEADOW,
  relief: readonly Relief[] = [],
): void {
  const r = (a: number, b: number) => a + (b - a) * random();
  const roadDist = (x: number, y: number) => {
    let best = Infinity;
    for (const p of roads) {
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i];
        const dy = p[i + 3] - p[i + 1];
        const l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot(x - p[i] - t * dx, y - p[i + 1] - t * dy));
      }
    }
    return best;
  };
  const spotDist = (x: number, y: number) => spots.reduce((m, s) => Math.min(m, Math.hypot(s.x - x, s.y - y)), Infinity);
  const inHud = (x: number, y: number, pad: number) =>
    avoid.some(([ax, ay, aw, ah]) => x > ax - pad && x < ax + aw + pad && y > ay - pad && y < ay + ah + pad);
  // Yamaçta ve çukur kenarında süs olmaz.
  const steady = (x: number, y: number, pad: number) => !relief.some((rl) => nearReliefEdge(rl, x, y, pad));
  // Süs için boş yer: binalardan, yollardan, arayüzden ve yamaçlardan uzak.
  const free = (x: number, y: number, spot: number, road: number, hud = 10) =>
    spotDist(x, y) > spot && roadDist(x, y) > road && !inHud(x, y, hud) && steady(x, y, 8);

  grass(ctx, w, h, random, theme);
  drawRelief(ctx, relief, theme);
  for (const s of spots) plaza(ctx, s.x, s.y, random, theme);
  for (const p of roads) road(ctx, p, random, theme);
  const dry = (x: number, y: number, rad: number) => !relief.some((rl) => insideRelief(rl, x, y, 1 + (rad + 24) / Math.min(rl.rx, rl.ry)) || nearReliefEdge(rl, x, y, rad + 16));
  pond(ctx, w, h, random, theme, (x, y, rad) => free(x, y, rad + 70, rad + 30, 20) && dry(x, y, rad) && x > rad + 20 && x < w - rad - 20 && y > rad + 20 && y < h - rad - 20);

  // Ot öbekleri, dökülmüş yapraklar ve çiçek kümeleri (yolun ve meydanın üstüne değil).
  ctx.lineCap = 'round';
  for (let i = 0; i < theme.tufts; i++) {
    const x = r(0, w);
    const y = r(0, h);
    if (spotDist(x, y) < 40 || roadDist(x, y) < 8 || !steady(x, y, 2)) continue;
    tuft(ctx, x, y, r(0.8, 1.3), random, theme);
  }
  if (theme.litter.length > 0) {
    for (let i = 0; i < 700; i++) {
      const x = r(0, w);
      const y = r(0, h);
      if (spotDist(x, y) < 30 || roadDist(x, y) < 5 || !steady(x, y, 1)) continue;
      leaf(ctx, x, y, theme.litter[Math.floor(random() * theme.litter.length)], random);
    }
  }
  for (let i = 0, placed = 0; i < 300 && placed < theme.flowerBeds; i++) {
    const x = r(30, w - 30);
    const y = r(30, h - 30);
    if (!free(x, y, 50, 16, 0)) continue;
    placed++;
    flowers(ctx, x, y, random, theme);
  }
  // Kayalar ve çalılar.
  for (let i = 0, placed = 0; i < 400 && placed < theme.rocks; i++) {
    const x = r(20, w - 20);
    const y = r(20, h - 20);
    if (!free(x, y, 62, 22)) continue;
    placed++;
    rock(ctx, x, y, r(0.7, 1.4), random, theme);
  }
  for (let i = 0, placed = 0; i < 400 && placed < theme.bushes; i++) {
    const x = r(20, w - 20);
    const y = r(20, h - 20);
    if (!free(x, y, 70, 24)) continue;
    placed++;
    bush(ctx, x, y, r(0.8, 1.3), random, theme);
  }
  // Ağaç kümeleri: kenarlarda ve boş yerlerde; ön ağaçlar sonra çizilir (y'ye göre sıralı).
  const trees: Array<[number, number, number, boolean]> = [];
  for (let i = 0; i < 1400 && trees.length < theme.trees; i++) {
    const edge = random() < 0.75;
    const x = edge ? (random() < 0.5 ? r(-10, 70) : r(w - 70, w + 10)) : r(40, w - 40);
    const y = edge ? r(-10, h + 10) : r(40, h - 40);
    if (!free(x, y, 88, 34, 4) || !steady(x, y, 14)) continue;
    if (trees.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < 22)) continue;
    trees.push([x, y, r(0.85, 1.25), random() < theme.pineShare]);
  }
  trees.sort((a, b) => a[1] - b[1]);
  for (const [x, y, k, pine] of trees) tree(ctx, x, y, k, pine, random, theme);

  light(ctx, w, h, theme);
}

// ------------------------------------------------------------------ katmanlar

const rgba = ([cr, cg, cb]: RGB, a: number) => `rgba(${cr},${cg},${cb},${a})`;
const tint = (c: RGB, k: number): RGB => [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];

/** Üç ölçekte renk lekeleri: küçük tuvaller yumuşatılarak büyütülür. */
function grass(ctx: Ctx, w: number, h: number, random: () => number, theme: Theme): void {
  const g0 = theme.ground;
  const layer = (cols: number, alpha: number, pick: () => readonly number[]) => {
    const rows = Math.ceil((cols * h) / w);
    const c = document.createElement('canvas');
    c.width = cols;
    c.height = rows;
    const g = c.getContext('2d')!;
    const img = g.createImageData(cols, rows);
    for (let i = 0; i < cols * rows; i++) {
      const [cr, cg, cb] = pick();
      img.data[i * 4] = cr;
      img.data[i * 4 + 1] = cg;
      img.data[i * 4 + 2] = cb;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, cols, rows, -w / cols, -h / rows, w + (2 * w) / cols, h + (2 * h) / rows);
    ctx.restore();
  };
  const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  layer(22, 1, () => {
    const t = random();
    if (t < 0.12) return mix(g0.mid, g0.dry, 0.6 + 0.4 * random());
    return t < 0.55 ? mix(g0.dark, g0.mid, random()) : mix(g0.mid, g0.light, random());
  });
  layer(90, 0.35, () => mix(g0.dark, g0.light, random()));
  layer(360, 0.16, () => mix(g0.dark, g0.light, random()));
}

/** Şeklin yolunu açar. */
function outlinePath(ctx: Ctx, pts: readonly number[], dx = 0): void {
  ctx.beginPath();
  ctx.moveTo(pts[0] + dx, pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i] + dx, pts[i + 1]);
  ctx.closePath();
}

/**
 * Yükseltiler: yaylalar (kayalık yamaç, üstü yine çimen) ve çukurlar. Yaylanın üstü, çimen
 * katmanının bir kopyasından basılır; kuzeydekiler önce çizilir, öndeki arkadakini örter.
 */
function drawRelief(ctx: Ctx, list: readonly Relief[], theme: Theme): void {
  if (list.length === 0) return;
  const base = document.createElement('canvas');
  base.width = ctx.canvas.width;
  base.height = ctx.canvas.height;
  base.getContext('2d')!.drawImage(ctx.canvas, 0, 0);
  const sorted = [...list].sort((a, b) => a.y + a.ry - (b.y + b.ry));
  for (const r of sorted) {
    if (r.h > 0) plateau(ctx, base, r, theme);
    else hollow(ctx, base, r, theme);
  }
}

/** Çimen kopyasını verilen şekillerin kesişimine basar. */
function stamp(ctx: Ctx, base: HTMLCanvasElement, shapes: ReadonlyArray<readonly number[]>): void {
  ctx.save();
  for (const pts of shapes) {
    outlinePath(ctx, pts);
    ctx.clip();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(base, 0, 0);
  ctx.restore();
}

const mixRgb = (a: RGB, b: RGB, t: number): string =>
  `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;

/** Yayla: sağ alta gölge, üstten alta koyulaşan kayalık yamaç, katman çizgileri, çimenli üst. */
function plateau(ctx: Ctx, base: HTMLCanvasElement, r: Relief, theme: Theme): void {
  const h = r.h;
  const { cliff } = theme;
  const scale = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  ctx.save();
  ctx.filter = `blur(${(5 * scale).toFixed(1)}px)`;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  outlinePath(ctx, reliefOutline(r, h + 5), h * 0.45);
  ctx.fill();
  ctx.restore();
  // Yamaç: şekil aşağı doğru kat kat; alttaki kat koyu, üstteki açık.
  for (let k = h; k > 0; k -= 1) {
    ctx.fillStyle = mixRgb(cliff.top, cliff.bottom, k / h);
    outlinePath(ctx, reliefOutline(r, k));
    ctx.fill();
  }
  // Kaya katmanları ve yamacın dibi.
  for (const f of [0.4, 0.72]) {
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1;
    outlinePath(ctx, reliefOutline(r, h * f));
    ctx.stroke();
  }
  // Kaya dokusu: güneye bakan yamaçta dikey çatlaklar ve açık damarlar, eteğinde dökülmüş taşlar.
  const rim = reliefOutline(r, 0, 160);
  const noise = (i: number) => {
    const v = Math.sin(i * 12.9898 + r.x * 0.17 + r.y * 0.31) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < rim.length; i += 2) {
    const a = (i / rim.length) * Math.PI * 2;
    const facing = Math.sin(a); // 1: tam güney
    if (facing < 0.08) continue;
    const x = rim[i];
    const y = rim[i + 1];
    const n = noise(i);
    if (i % 6 === 0) {
      const lean = (n - 0.5) * 3;
      const len = h * (0.55 + 0.45 * noise(i + 1));
      line(ctx, 'rgba(0,0,0,0.2)', 1.1, [x, y + 2, x + lean, y + len]);
      line(ctx, 'rgba(255,240,210,0.14)', 1, [x + 1.4, y + 2, x + 1.4 + lean, y + len * 0.8]);
    }
    if (i % 10 === 4 && n < 0.6) pebble(ctx, x + (n - 0.3) * 6, y + h + 2 + n * 4, 1 + n * 1.4);
  }
  ctx.strokeStyle = cliff.line;
  ctx.lineWidth = 1.3;
  outlinePath(ctx, reliefOutline(r, h));
  ctx.stroke();
  // Üst: çimen, biraz daha aydınlık; kenarda parlak bir şerit ve kontur.
  const top = reliefOutline(r);
  stamp(ctx, base, [top]);
  ctx.save();
  outlinePath(ctx, top);
  ctx.clip();
  ctx.fillStyle = theme.snow ? 'rgba(255,255,255,0.16)' : 'rgba(255,246,214,0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,250,228,0.3)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = cliff.line;
  ctx.lineWidth = 1.3;
  outlinePath(ctx, top);
  ctx.stroke();
}

/** Çukur: kenar çizgisi, kuzeyde görünen iç duvar, gölgeli çimen taban. */
function hollow(ctx: Ctx, base: HTMLCanvasElement, r: Relief, theme: Theme): void {
  const d = -r.h;
  const { cliff } = theme;
  const rim = reliefOutline(r);
  const floor = reliefOutline(r, d);
  ctx.save();
  outlinePath(ctx, rim);
  ctx.clip();
  ctx.fillStyle = linear(ctx, 0, r.y - r.ry, 0, r.y - r.ry + d * 2.5, [
    [0, mixRgb(cliff.bottom, cliff.top, 0)],
    [1, mixRgb(cliff.bottom, cliff.top, 1)],
  ]);
  ctx.fill();
  ctx.restore();
  stamp(ctx, base, [rim, floor]);
  ctx.save();
  outlinePath(ctx, rim);
  ctx.clip();
  outlinePath(ctx, floor);
  ctx.fillStyle = 'rgba(10,20,10,0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,250,228,0.35)';
  ctx.lineWidth = 2.5;
  outlinePath(ctx, reliefOutline(r, 1.5));
  ctx.stroke();
  ctx.strokeStyle = cliff.line;
  ctx.lineWidth = 1.3;
  outlinePath(ctx, rim);
  ctx.stroke();
}

/** Binanın altındaki çiğnenmiş toprak ve kenarındaki taşlar. */
function plaza(ctx: Ctx, x: number, y: number, random: () => number, theme: Theme): void {
  const c = theme.plaza;
  fill(ctx, radial(ctx, x, y + 8, 46, [[0, rgba(tint(c, 1.07), 0.75)], [0.55, rgba(tint(c, 0.94), 0.55)], [1, rgba(tint(c, 0.86), 0)]]), () =>
    ctx.ellipse(x, y + 8, 46, 30, 0, 0, Math.PI * 2),
  );
  for (let i = 0; i < 14; i++) {
    const a = random() * Math.PI * 2;
    const d = 28 + random() * 10;
    const sx = x + Math.cos(a) * d * 1.25;
    const sy = y + 10 + Math.sin(a) * d * 0.72;
    pebble(ctx, sx, sy, 1.1 + random() * 1.4);
  }
}

/** Toprak yol: yumuşak kenar, açık orta şerit, iki tekerlek izi, kenarda çakıllar. */
function road(ctx: Ctx, p: Road, random: () => number, theme: Theme): void {
  if (p.length < 4) return;
  const [edge, body, center, rut] = theme.road;
  const path = (pts: readonly number[]) => {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const scale = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  ctx.filter = `blur(${(3 * scale).toFixed(1)}px)`;
  path(p);
  ctx.lineWidth = 22;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.filter = `blur(${(1 * scale).toFixed(1)}px)`;
  path(p);
  ctx.lineWidth = 14;
  ctx.strokeStyle = body;
  ctx.stroke();
  ctx.filter = 'none';
  path(p);
  ctx.lineWidth = 6;
  ctx.strokeStyle = center;
  ctx.stroke();
  for (const side of [-3.2, 3.2]) {
    path(offset(p, side));
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = rut;
    ctx.stroke();
  }
  ctx.restore();
  // Kenarlarda çakıl.
  for (let i = 0; i + 3 < p.length; i += 2) {
    const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
    for (let d = 0; d < len; d += 9) {
      if (random() > 0.35) continue;
      const t = d / len;
      const nx = -(p[i + 3] - p[i + 1]) / len;
      const ny = (p[i + 2] - p[i]) / len;
      const side = (random() < 0.5 ? -1 : 1) * (6 + random() * 3);
      pebble(ctx, p[i] + (p[i + 2] - p[i]) * t + nx * side, p[i + 1] + (p[i + 3] - p[i + 1]) * t + ny * side, 0.8 + random());
    }
  }
}

/** Çizgiyi yanal olarak kaydırır (köşelerde komşu parçaların ortalama normali). */
function offset(p: Road, d: number): number[] {
  const out: number[] = [];
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    let nx = 0;
    let ny = 0;
    for (const j of [i - 1, i]) {
      if (j < 0 || j + 1 >= n) continue;
      const dx = p[2 * j + 2] - p[2 * j];
      const dy = p[2 * j + 3] - p[2 * j + 1];
      const l = Math.hypot(dx, dy) || 1;
      nx += -dy / l;
      ny += dx / l;
    }
    const l = Math.hypot(nx, ny) || 1;
    out.push(p[2 * i] + (nx / l) * d, p[2 * i + 1] + (ny / l) * d);
  }
  return out;
}

/** Boş bir yerde küçük gölet: kıyı, su gradyanı, parıltı, nilüfer; kışın buz ve çatlaklar. */
function pond(ctx: Ctx, w: number, h: number, random: () => number, theme: Theme, ok: (x: number, y: number, rad: number) => boolean): void {
  for (let i = 0; i < 400; i++) {
    const rad = 34 + random() * 16;
    const x = random() * w;
    const y = random() * h;
    if (!ok(x, y, rad)) continue;
    const ry = rad * 0.62;
    const [top, middle, bottom] = theme.water;
    fill(ctx, radial(ctx, x, y, rad + 9, [[0.75, rgba(theme.shore, 0.8)], [1, rgba(theme.shore, 0)]]), () => ctx.ellipse(x, y, rad + 9, ry + 7, 0, 0, Math.PI * 2));
    fill(ctx, linear(ctx, x, y - ry, x, y + ry, [[0, top], [0.6, middle], [1, bottom]]), () => ctx.ellipse(x, y, rad, ry, 0, 0, Math.PI * 2), 1.2, 'rgba(60,48,30,0.7)');
    // Kıyıdaki koyu iç gölge.
    fill(ctx, theme.ice ? 'rgba(40,70,100,0.18)' : 'rgba(10,40,50,0.25)', () => ctx.ellipse(x - rad * 0.06, y - ry * 0.18, rad * 0.94, ry * 0.8, 0, Math.PI, Math.PI * 2));
    if (theme.ice) {
      // Buz çatlakları ve parlak lekeler.
      for (let k = 0; k < 4; k++) {
        let cx = x + (random() - 0.5) * rad * 0.8;
        let cy = y + (random() - 0.5) * ry * 0.7;
        const pts = [cx, cy];
        for (let s = 0; s < 3; s++) {
          cx += (random() - 0.5) * rad * 0.45;
          cy += (random() - 0.5) * ry * 0.4;
          pts.push(cx, cy);
        }
        line(ctx, 'rgba(255,255,255,0.75)', 0.8, pts);
      }
      fill(ctx, 'rgba(255,255,255,0.45)', () => ctx.ellipse(x - rad * 0.35, y - ry * 0.25, rad * 0.25, ry * 0.12, -0.2, 0, Math.PI * 2));
    } else {
      for (let k = 0; k < 3; k++) {
        const gx = x - rad * 0.4 + k * rad * 0.3;
        const gy = y + ry * (0.15 + 0.15 * k);
        line(ctx, 'rgba(255,255,255,0.45)', 1.2, [gx, gy, gx + rad * 0.22, gy]);
      }
    }
    const lily = theme.lily;
    if (lily) {
      for (let k = 0; k < 3; k++) {
        const lx = x + (random() - 0.2) * rad * 0.9;
        const ly = y + (random() - 0.5) * ry * 0.9;
        fill(ctx, lily, () => {
          ctx.moveTo(lx, ly);
          ctx.arc(lx, ly, 4, 0.4, Math.PI * 2 - 0.1);
          ctx.closePath();
        }, 0.6, 'rgba(30,60,25,0.8)');
      }
    }
    // Kıyıda sazlar.
    const [reedA, reedB, head] = theme.reed;
    for (let k = 0; k < 7; k++) {
      const a = Math.PI * (0.05 + 0.9 * random());
      const sx = x + Math.cos(a) * rad * 1.02;
      const sy = y + Math.sin(a) * ry * 1.02;
      line(ctx, reedA, 1.1, [sx, sy, sx - 1.5, sy - 9]);
      line(ctx, reedB, 1.1, [sx + 1.5, sy, sx + 2.5, sy - 7]);
      fill(ctx, head, () => ctx.ellipse(sx - 1.5, sy - 9.5, 0.9, 2.2, 0, 0, Math.PI * 2));
    }
    return;
  }
}

/** Genel ışık: sol üst açık, sağ alt koyu; kenarlarda vinyet. */
function light(ctx: Ctx, w: number, h: number, theme: Theme): void {
  fill(ctx, linear(ctx, 0, 0, w, h, [[0, `rgba(${theme.sun},0.12)`], [0.5, `rgba(${theme.sun},0)`], [1, `rgba(${theme.shade},0.16)`]]), () => ctx.rect(0, 0, w, h));
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.58);
  v.addColorStop(0, `rgba(${theme.shade},0)`);
  v.addColorStop(1, `rgba(${theme.shade},${theme.vignette})`);
  fill(ctx, v, () => ctx.rect(0, 0, w, h));
}

// ------------------------------------------------------------------ süsler

function pebble(ctx: Ctx, x: number, y: number, k: number): void {
  fill(ctx, 'rgba(40,30,15,0.3)', () => ctx.ellipse(x + 0.6, y + 0.7, 1.6 * k, 1 * k, 0, 0, Math.PI * 2));
  fill(ctx, linear(ctx, x, y - k, x, y + k, [[0, '#d8d0c0'], [1, '#8f877a']]), () => ctx.ellipse(x, y, 1.5 * k, 1 * k, 0, 0, Math.PI * 2));
}

function tuft(ctx: Ctx, x: number, y: number, k: number, random: () => number, theme: Theme): void {
  const dark = random() < 0.45;
  for (let i = -1; i <= 1; i++) {
    const tip = 4 + random() * 2.5;
    line(ctx, dark ? theme.tuft[0] : theme.tuft[1], 1.1, [x + i * 1.2 * k, y, x + (i * 2.4 + (random() - 0.5)) * k, y - tip * k]);
  }
}

/** Yere düşmüş tek yaprak. */
function leaf(ctx: Ctx, x: number, y: number, color: string, random: () => number): void {
  const a = random() * Math.PI;
  fill(ctx, color, () => ctx.ellipse(x, y, 1.9, 1, a, 0, Math.PI * 2));
}

function flowers(ctx: Ctx, x: number, y: number, random: () => number, theme: Theme): void {
  const colors = theme.flowers;
  const color = colors[Math.floor(random() * colors.length)];
  const n = 5 + Math.floor(random() * 8);
  for (let i = 0; i < n; i++) {
    const fx = x + (random() - 0.5) * 22;
    const fy = y + (random() - 0.5) * 12;
    line(ctx, 'rgba(40,80,30,0.8)', 0.8, [fx, fy + 3, fx, fy]);
    fill(ctx, color, () => ctx.arc(fx, fy, 1.4 + random() * 0.6, 0, Math.PI * 2));
    fill(ctx, 'rgba(255,255,255,0.7)', () => ctx.arc(fx - 0.4, fy - 0.4, 0.5, 0, Math.PI * 2));
  }
}

/** Kar örtüsü: şeklin üst yarısına beyaz, alt kenarı dalgalı. */
const SNOW = 'rgba(250,252,255,0.95)';
const SNOW_LINE = 'rgba(120,140,170,0.6)';

function rock(ctx: Ctx, x: number, y: number, k: number, random: () => number, theme: Theme): void {
  softShadow(ctx, x + 3 * k, y + 3 * k, 9 * k, 3.5 * k, 0.35, 1.5);
  const pts: number[] = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = (0.75 + random() * 0.35) * 7 * k;
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.62 - 2 * k);
  }
  const body = () => {
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, x - 7 * k, y - 7 * k, x + 7 * k, y + 5 * k, [[0, '#d2ccc0'], [0.5, '#a39d92'], [1, '#6e695f']]), body, 0.9, 'rgba(40,36,30,0.7)');
  fill(ctx, 'rgba(255,255,255,0.3)', () => ctx.ellipse(x - 2.5 * k, y - 4 * k, 3 * k, 1.5 * k, -0.3, 0, Math.PI * 2));
  if (theme.snow) fill(ctx, SNOW, () => ctx.ellipse(x - 0.5 * k, y - 5 * k, 5.5 * k, 2.4 * k, -0.1, 0, Math.PI * 2), 0.6, SNOW_LINE);
  else if (theme.moss && random() < 0.5) fill(ctx, theme.moss, () => ctx.ellipse(x + 2 * k, y - 5 * k, 2.5 * k, 1.1 * k, 0.2, 0, Math.PI * 2));
}

function bush(ctx: Ctx, x: number, y: number, k: number, random: () => number, theme: Theme): void {
  softShadow(ctx, x + 3 * k, y + 4 * k, 12 * k, 4 * k, 0.35, 1.5);
  const [lightC, midC, darkC, outline] = theme.bush;
  const blobs = [
    [-5, -2, 6],
    [5, -2, 6.5],
    [0, -6, 6.5],
    [0, 0, 6],
  ];
  for (const [dx, dy, br] of blobs) {
    const bx = x + dx * k;
    const by = y + dy * k;
    fill(ctx, radial(ctx, bx, by, br * k, [[0, lightC], [0.7, midC], [1, darkC]], bx - br * 0.35 * k, by - br * 0.4 * k), () => ctx.arc(bx, by, br * k, 0, Math.PI * 2), 0.8, outline);
  }
  if (theme.snow) {
    for (const [dx, dy, br] of blobs.slice(0, 3)) {
      fill(ctx, SNOW, () => ctx.ellipse(x + dx * k, y + (dy - br * 0.45) * k, br * 0.8 * k, br * 0.42 * k, 0, 0, Math.PI * 2));
    }
  } else if (random() < 0.45) {
    const berry = random() < 0.5 ? '#d6453f' : '#f2f0e6';
    for (let i = 0; i < 5; i++) fill(ctx, berry, () => ctx.arc(x + (random() - 0.5) * 14 * k, y - 3 * k + (random() - 0.5) * 8 * k, 1.1 * k, 0, Math.PI * 2));
  }
}

function tree(ctx: Ctx, x: number, y: number, k: number, pine: boolean, random: () => number, theme: Theme): void {
  softShadow(ctx, x + 10 * k, y + 2 * k, 20 * k, 7 * k, 0.4, 2.5);
  if (!pine && theme.leaves.length === 0) {
    bareTree(ctx, x, y, k, random, theme);
    return;
  }
  fill(ctx, linear(ctx, x - 2.5 * k, 0, x + 2.5 * k, 0, [[0, '#7a5534'], [1, '#4a3220']]), () => ctx.rect(x - 2.5 * k, y - 12 * k, 5 * k, 13 * k), 0.9, 'rgba(30,20,12,0.8)');
  if (pine) {
    const [lightC, midC, darkC] = theme.pine;
    for (let i = 0; i < 4; i++) {
      const top = y - (16 + i * 8) * k;
      const half = (15 - i * 3) * k;
      fill(
        ctx,
        linear(ctx, x - half, 0, x + half, 0, [[0, lightC], [0.45, midC], [1, darkC]]),
        () => {
          ctx.moveTo(x, top - 12 * k);
          ctx.lineTo(x - half, top + 5 * k);
          ctx.quadraticCurveTo(x, top + 8 * k, x + half, top + 5 * k);
          ctx.closePath();
        },
        0.9,
        'rgba(16,34,18,0.8)',
      );
      if (theme.snow) {
        // Katın üst yarısında kar: ortası aşağı sarkan dalgalı alt kenar.
        const half2 = half * 0.62;
        fill(ctx, SNOW, () => {
          ctx.moveTo(x, top - 12 * k);
          ctx.lineTo(x - half2, top - 1 * k);
          ctx.quadraticCurveTo(x - half2 * 0.5, top + 1.5 * k, x, top + 0.5 * k);
          ctx.quadraticCurveTo(x + half2 * 0.5, top + 2.5 * k, x + half2, top - 1 * k);
          ctx.closePath();
        });
      }
    }
    return;
  }
  const [lightC, midC, darkC, outline, glint] = theme.leaves[Math.floor(random() * theme.leaves.length)];
  const blobs = [
    [-8, -18, 9],
    [8, -18, 9.5],
    [0, -14, 9],
    [-4, -27, 10],
    [5, -27, 9.5],
  ];
  for (const [dx, dy, br] of blobs) {
    const bx = x + dx * k;
    const by = y + dy * k;
    fill(ctx, radial(ctx, bx, by, br * k, [[0, lightC], [0.65, midC], [1, darkC]], bx - br * 0.4 * k, by - br * 0.45 * k), () => ctx.arc(bx, by, br * k, 0, Math.PI * 2), 0.9, outline);
  }
  // Yaprak parıltıları.
  for (let i = 0; i < 6; i++) {
    fill(ctx, glint, () => ctx.arc(x + (random() - 0.6) * 14 * k, y - (20 + random() * 12) * k, 1.6 * k, 0, Math.PI * 2));
  }
}

/** Kışın yapraksız ağaç: çatallanan dallar, uçlarında kar. */
function bareTree(ctx: Ctx, x: number, y: number, k: number, random: () => number, theme: Theme): void {
  const ends: number[] = [];
  const branch = (x0: number, y0: number, a: number, len: number, width: number, depth: number) => {
    const x1 = x0 + Math.cos(a) * len;
    const y1 = y0 + Math.sin(a) * len;
    line(ctx, 'rgba(30,20,12,0.85)', width + 1.2 * k, [x0, y0, x1, y1]);
    line(ctx, '#6a4a30', width, [x0, y0, x1, y1]);
    if (depth === 0) {
      ends.push(x1, y1);
      return;
    }
    branch(x1, y1, a - 0.42 - random() * 0.25, len * 0.72, width * 0.62, depth - 1);
    branch(x1, y1, a + 0.42 + random() * 0.25, len * 0.72, width * 0.62, depth - 1);
  };
  ctx.lineCap = 'round';
  branch(x, y + 1 * k, -Math.PI / 2, 15 * k, 4 * k, 3);
  if (theme.snow) {
    for (let i = 0; i < ends.length; i += 2) fill(ctx, SNOW, () => ctx.ellipse(ends[i], ends[i + 1] - 0.5 * k, 2.2 * k, 1.2 * k, 0, 0, Math.PI * 2));
  }
}
