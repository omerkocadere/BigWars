/**
 * Binalar: hafif yukarıdan, eğik bakışla (ön yüz ve sağ yan yüz görünür). Işık sol üstten.
 * Her bina iki katmandır:
 * - `art`: kendi renginde (duvar, taş, ahşap, ateş) ve yere düşen gölge.
 * - `paint`: çatı ve flama, gri tonlarda; ekranda sahibin rengiyle çarpılır (beyaz = tam renk).
 * Ölçüler tasarım birimidir; `K` ile büyütülüp dünya birimine çevrilir.
 */
import { clipped, fill, hash01, line, linear, poly, radial, softShadow, type Ctx } from './paint.ts';

export type BuildingArt = 'village' | 'tower' | 'forge';
export type Layer = 'art' | 'paint';

/** Binalar aşağıdaki ölçülerin bu katı büyüklükte çizilir. */
const K = 1.22;

/** Her türün kaç seviye çizimi var: köy 1–5, kule 1–4, demirhane tek. Bina geliştikçe büyür. */
export const ART_LEVELS: Record<BuildingArt, number> = { village: 5, tower: 4, forge: 1 };

/**
 * Çizimin sığdığı geniş kutu (merkeze göre, dünya birimi): sol, üst, genişlik, yükseklik. Atlasa
 * konurken boş kenarlar kırpılır.
 */
export const DRAW_BOX = { x: -50, y: -92, w: 104, h: 136 } as const;

/** Köy biraz daha büyük çizilir (en çok görünen bina). */
const HUT = 1.12;

/** Köyün seviye çizimleri: büyüklük, ikinci kat, yan sundurma, taş temel, fıçı, baca, alt kat taş, flama. */
interface HouseSpec {
  readonly s: number;
  readonly storey: number;
  readonly annex: boolean;
  readonly stone: boolean;
  readonly barrel: boolean;
  readonly chimney: boolean;
  readonly keep: boolean;
}
const HOUSES: readonly HouseSpec[] = [
  { s: 0.86, storey: 0, annex: false, stone: false, barrel: false, chimney: false, keep: false },
  { s: 1, storey: 0, annex: false, stone: true, barrel: true, chimney: false, keep: false },
  { s: 1, storey: 0, annex: true, stone: true, barrel: true, chimney: false, keep: false },
  { s: 1.04, storey: 9, annex: true, stone: true, barrel: true, chimney: true, keep: false },
  { s: 1.08, storey: 9, annex: true, stone: true, barrel: true, chimney: true, keep: true },
];

/** Kulenin seviye çizimleri: büyüklük, gövde uzaması, mazgal, kuşak ve sancak, yan kule. */
interface TowerSpec {
  readonly s: number;
  readonly lift: number;
  readonly crenel: boolean;
  readonly banner: boolean;
  readonly turret: boolean;
}
const TOWERS: readonly TowerSpec[] = [
  { s: 0.92, lift: -5, crenel: false, banner: false, turret: false },
  { s: 1, lift: 0, crenel: true, banner: false, turret: false },
  { s: 1, lift: 9, crenel: true, banner: true, turret: false },
  { s: 1.05, lift: 13, crenel: true, banner: true, turret: true },
];

const house = (level: number) => HOUSES[Math.min(HOUSES.length, Math.max(1, level)) - 1];
const tower = (level: number) => TOWERS[Math.min(TOWERS.length, Math.max(1, level)) - 1];

/** Sayı rozetinin yeri (merkeze göre, dünya birimi): ön duvarın ortası, tabanın hizası. */
export function labelAt(type: BuildingArt, level: number): { x: number; y: number } {
  if (type === 'village') {
    const k = HUT * K * house(level).s;
    return { x: -3 * k, y: 16 * k };
  }
  if (type === 'tower') return { x: 0, y: 20.5 * K * tower(level).s };
  return { x: -7 * K, y: 17 * K };
}

/** Kulede okçunun yeri (okun çıktığı nokta), merkeze göre dünya birimi. */
export function archerY(level: number): number {
  const t = tower(level);
  return (t.crenel ? -17 - t.lift : -9 - t.lift) * K * t.s;
}

/**
 * Duman çıkan baca ağzı (merkeze göre, dünya birimi): demirhane ve bacalı köyler (4–5. seviye);
 * bacasız binada null.
 */
export function smokeAt(type: BuildingArt, level: number): { x: number; y: number } | null {
  if (type === 'forge') return { x: -14.5 * K, y: -36 * K };
  if (type !== 'village' || !house(level).chimney) return null;
  const h = house(level);
  const k = HUT * K * h.s;
  // houseChimney ile aynı yer: mahyanın 0,6'sı arkada, ağzın ortası.
  return { x: (-3 + 9 * 0.6 + 0.5 + 1.9) * k, y: (-h.storey - 17.6 - 6 * 0.6 - 8.4) * k };
}

/** Bina katmanı; (0,0) binanın merkezi. */
export function drawBuilding(ctx: Ctx, type: BuildingArt, level: number, layer: Layer): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.scale(K, K);
  if (type === 'village') drawHut(ctx, layer, house(level));
  else if (type === 'tower') drawTower(ctx, layer, tower(level));
  else drawSmithy(ctx, layer);
}

// ------------------------------------------------------------------ parçalar

/** Ahşap kiriş: üstü açık, altı koyu. */
function beam(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const vertical = h > w;
  fill(ctx, vertical ? linear(ctx, x, 0, x + w, 0, [[0, '#8a6242'], [1, '#553722']]) : linear(ctx, 0, y, 0, y + h, [[0, '#8a6242'], [1, '#553722']]), () =>
    ctx.rect(x, y, w, h),
  );
}

/** İçi sıcak ışıkla aydınlanan pencere: çerçeve, haç kayıt. */
function warmWindow(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  fill(ctx, '#4a3020', () => ctx.rect(x - 0.9, y - 0.9, w + 1.8, h + 1.8));
  fill(ctx, radial(ctx, x + w * 0.4, y + h * 0.45, Math.max(w, h) * 0.8, [[0, '#fff2b0'], [0.5, '#ffc25a'], [1, '#d9792a']]), () => ctx.rect(x, y, w, h));
  line(ctx, '#4a3020', 0.8, [x + w / 2, y, x + w / 2, y + h]);
  line(ctx, '#4a3020', 0.8, [x, y + h / 2, x + w, y + h / 2]);
  // Pencere altı tahtası.
  fill(ctx, '#6e4a2f', () => ctx.rect(x - 1.4, y + h + 0.6, w + 2.8, 1.3));
}

/** Kemerli ahşap kapı; `bottom` eşiğin yüksekliği. */
function door(ctx: Ctx, x: number, top: number, w: number, bottom: number): void {
  const path = () => {
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, top + w / 2);
    ctx.arc(x + w / 2, top + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(x + w, bottom);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, x, 0, x + w, 0, [[0, '#8b5a33'], [1, '#5c3a20']]), path, 0.8);
  clipped(ctx, path, () => {
    for (let px = x + w / 3; px < x + w - 0.5; px += w / 3) line(ctx, 'rgba(40,24,12,0.55)', 0.5, [px, top, px, bottom]);
  });
  fill(ctx, '#e0c070', () => ctx.arc(x + w * 0.78, (top + bottom) / 2 + 1.5, 0.55, 0, Math.PI * 2));
}

/** Taş sırası (temel): rastgele tonlu, yuvarlak köşeli taşlar. */
function stones(ctx: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  fill(ctx, '#6f675c', () => ctx.rect(x, y, w, h));
  let i = 0;
  for (let px = x; px < x + w; i++) {
    const sw = 2.6 + hash01(seed + i) * 2.4;
    const tone = 150 + Math.floor(hash01(seed + i * 7) * 50);
    fill(ctx, linear(ctx, 0, y, 0, y + h, [[0, `rgb(${tone + 25},${tone + 20},${tone + 10})`], [1, `rgb(${tone - 30},${tone - 34},${tone - 40})`]]), () =>
      ctx.roundRect(px + 0.25, y + 0.3, Math.min(sw, x + w - px) - 0.5, h - 0.6, 0.8),
    );
    px += sw;
  }
}

/** Yüzeye taş örgüsü: sıralar, şaşırtmalı derzler, tek tek açık-koyu taşlar. */
function masonry(ctx: Ctx, x: number, y: number, w: number, h: number, row: number, seed: number, curve = 0): void {
  for (let r = 0, py = y; py < y + h; py += row, r++) {
    const len = row * 1.9;
    for (let c = 0, px = x - (r % 2) * len * 0.5; px < x + w; px += len, c++) {
      const n = hash01(seed + r * 31 + c);
      if (n > 0.55) {
        fill(ctx, n > 0.8 ? 'rgba(255,248,230,0.14)' : 'rgba(40,30,20,0.12)', () => ctx.rect(px + 0.4, py + 0.4, len - 0.8, row - 0.8));
      }
      line(ctx, 'rgba(60,50,40,0.45)', 0.45, [px, py, px, py + row]);
    }
    // Sıra çizgisi; yuvarlak gövdede hafif aşağı kavisli.
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.quadraticCurveTo(x + w / 2, py + curve, x + w, py);
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = 'rgba(60,50,40,0.5)';
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ köy

/**
 * Köy: alnı öne bakan yarım ahşap ev; saz çatı oyuncunun rengi. Seviye arttıkça büyür:
 * 1 kulübe, 2 taş temelli ev, 3 yanına odunluk, 4 iki katlı ve bacalı, 5 alt katı taş, çatıda flama.
 */
function drawHut(ctx: Ctx, layer: Layer, h: HouseSpec): void {
  ctx.scale(HUT * h.s, HUT * h.s);
  const L = -15;
  const R = 9;
  const B = 17;
  const T = -h.storey; // duvarın üstü; iki katlıda yukarıda
  const cx = (L + R) / 2;
  const peak = T - 14; // ön alnın tepesi
  const deep = { x: 9, y: -6 }; // ev derin: arka kenar daha çok kayar
  // Çatı kenarları: saçaklar alından taşar.
  const eaveL = [L - 3.2, T + 2.4];
  const eaveR = [R + 3.2, T + 2.4];
  const apex = [cx, peak - 3.6];
  const back = (p: number[]) => [p[0] + deep.x, p[1] + deep.y];
  const gable = [L, B, L, T, cx, peak, R, T, R, B];
  if (layer === 'art') {
    softShadow(ctx, h.annex ? 3 : 7, B + 0.5, h.annex ? 34 : 28, 7);
    if (h.chimney) houseChimney(ctx, apex, deep);
    if (h.annex) annexWall(ctx, L, B);
    // Sağ yan duvar (gölgede): sıva, ahşap direk, küçük pencere, taş taban.
    const side = [R, T, R + deep.x, T + deep.y, R + deep.x, B + deep.y, R, B];
    fill(ctx, linear(ctx, R, 0, R + deep.x, 0, [[0, '#c9b087'], [1, '#a28a63']]), () => poly(ctx, side));
    fill(ctx, radial(ctx, R + 4.5, 5, 3.5, [[0, '#ffe39a'], [1, '#d9842f']]), () => poly(ctx, [R + 3, 3.4, R + 6, 1.4, R + 6, 6.9, R + 3, 8.9]), 0.5);
    beam(ctx, R + deep.x - 1.5, T + deep.y, 1.5, B - T);
    if (h.storey > 0) line(ctx, '#6a4528', 1.4, [R, 0, R + deep.x, deep.y]);
    fill(ctx, linear(ctx, R, 0, R + deep.x, 0, [[0, '#8e877b'], [1, '#6c655b']]), () =>
      poly(ctx, [R, B - 2.6, R + deep.x, B - 2.6 + deep.y, R + deep.x, B + deep.y + 0.8, R, B + 0.8]),
    );
    // Ön alın: sıva, alt kenarda koyulaşma.
    fill(ctx, linear(ctx, L, peak, R, B, [[0, '#fbf2dc'], [1, '#d8c095']]), () => poly(ctx, gable));
    if (h.keep) {
      // Alt kat yontma taş.
      const ground = () => ctx.rect(L, 0, R - L, B);
      fill(ctx, linear(ctx, L, 0, R, B, [[0, '#d3cbbb'], [1, '#9c9487']]), ground);
      clipped(ctx, ground, () => masonry(ctx, L, 0, R - L, B, 3.4, 71));
    }
    fill(ctx, linear(ctx, 0, B - 6, 0, B, [[0, 'rgba(80,50,25,0)'], [1, 'rgba(80,50,25,0.32)']]), () => poly(ctx, gable));
    // Çatkı: köşe direkleri, alın kirişi, (iki katlıda) kat kirişi, tepe direği, payandalar.
    beam(ctx, L, T, 2.3, B - T);
    beam(ctx, R - 2.3, T, 2.3, B - T);
    beam(ctx, L, T - 0.4, R - L, 2.2);
    if (h.storey > 0) beam(ctx, L, -0.6, R - L, 2.2);
    beam(ctx, cx - 1, peak + 2, 2, T - peak - 2);
    line(ctx, '#6a4528', 1.5, [L + 2, T, cx - 1, peak + 4.5]);
    line(ctx, '#6a4528', 1.5, [R - 2, T, cx + 1, peak + 4.5]);
    if (h.storey > 0) {
      warmWindow(ctx, L + 3.4, T + 2.6, 4, 4);
      warmWindow(ctx, R - 7.4, T + 2.6, 4, 4);
    }
    warmWindow(ctx, L + 3.6, 3.8, 5, 5);
    door(ctx, R - 7.4, 6.6, 4.8, B - 2.4);
    if (h.stone) stones(ctx, L - 0.6, B - 2.4, R - L + 0.6, 3.2, 11);
    else beam(ctx, L - 0.6, B - 1.6, R - L + 0.6, 1.8);
    fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, [L - 0.6, B + 0.8, L - 0.6, T, cx, peak, R, T, R + deep.x, T + deep.y, R + deep.x, B + deep.y + 0.8, R, B + 0.8]), 0.9);
    if (h.barrel) {
      if (h.annex) barrel(ctx, R + deep.x + 2.8, B - 1.6);
      else barrel(ctx, L - 3.6, B - 0.4);
    }
    return;
  }
  if (h.annex) annexRoof(ctx, L);
  // Saz çatı: sağ eğim (görünen), sol eğimin üstte kalan şeridi, mahya; alnın önü kesilir.
  const right = [...apex, ...eaveR, ...back(eaveR), ...back(apex)];
  const left = [...eaveL, ...apex, ...back(apex), ...back(eaveL)];
  const thatch = (pts: number[], light: string, dark: string, seed: number) => {
    fill(ctx, linear(ctx, apex[0], apex[1], eaveR[0], eaveR[1], [[0, light], [1, dark]]), () => poly(ctx, pts));
    clipped(ctx, () => poly(ctx, pts), () => {
      // Saz demetleri: eğim boyunca sıralar, kısa çizgiler.
      for (let r = 0; r < 9; r++) {
        const t = (r + 0.5) / 9;
        const x0 = pts[0] + (pts[2] - pts[0]) * t;
        const y0 = pts[1] + (pts[3] - pts[1]) * t;
        for (let i = 0; i < 14; i++) {
          const u = (i + (r % 2) * 0.5) / 13;
          const x = x0 + deep.x * u;
          const y = y0 + deep.y * u;
          line(ctx, hash01(seed + r * 31 + i) > 0.5 ? 'rgba(110,110,110,0.5)' : 'rgba(255,255,255,0.4)', 0.6, [x, y, x + (pts[2] - pts[0]) * 0.08, y + (pts[3] - pts[1]) * 0.08]);
        }
      }
    });
    fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, pts), 0.9);
  };
  thatch(left, '#c8c8c8', '#9a9a9a', 3);
  thatch(right, '#ffffff', '#c4c4c4', 7);
  // Alın önündeki çatı kesilir (alın sanat katmanında görünsün).
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  fill(ctx, '#000', () => poly(ctx, [L - 0.2, T + 3, L - 0.2, T, cx, peak, R + 0.2, T, R + 0.2, T + 3]));
  ctx.restore();
  // Saçak tahtaları (alın kenarı) ve mahya.
  line(ctx, '#9c9c9c', 2.6, [...eaveL, ...apex, ...eaveR]);
  line(ctx, 'rgba(255,255,255,0.6)', 0.7, [eaveL[0] + 0.6, eaveL[1] - 1.2, apex[0], apex[1] - 1.1, eaveR[0] - 0.6, eaveR[1] - 1.2]);
  line(ctx, '#f4f4f4', 2, [...apex, ...back(apex)]);
  if (h.keep) pennant(ctx, apex[0] + deep.x * 0.25, apex[1] + deep.y * 0.25, 11);
}

/** Mahyanın arkasından yükselen taş baca; alt kısmını çatı örter. */
function houseChimney(ctx: Ctx, apex: number[], deep: { x: number; y: number }): void {
  const x = apex[0] + deep.x * 0.6 + 0.5;
  const top = apex[1] + deep.y * 0.6 - 7;
  const body = () => ctx.rect(x, top, 3.8, 14);
  fill(ctx, linear(ctx, x, 0, x + 3.8, 0, [[0, '#cfc7b8'], [0.5, '#aaa293'], [1, '#7a7368']]), body, 0.7);
  clipped(ctx, body, () => masonry(ctx, x, top, 3.8, 14, 2.4, 61));
  fill(ctx, '#4a443d', () => ctx.rect(x - 0.6, top - 1.4, 5, 1.8), 0.6);
}

/** Yan sundurma: evin soluna yaslanan ahşap ek; açık bölmede odun yığını. */
function annexWall(ctx: Ctx, L: number, B: number): void {
  const x0 = L - 11;
  const wall = [x0, B, x0, 9.4, L, 4.2, L, B];
  fill(ctx, linear(ctx, x0, 0, L, 0, [[0, '#a8825a'], [1, '#7c5a3a']]), () => poly(ctx, wall), 0.8);
  clipped(ctx, () => poly(ctx, wall), () => {
    for (let x = x0 + 2.2; x < L; x += 2.2) line(ctx, 'rgba(50,30,15,0.45)', 0.5, [x, 0, x, B]);
  });
  const open = { x: x0 + 1.8, y: 11.4, w: 7, h: B - 11.4 - 0.4 };
  fill(ctx, '#3b2a1c', () => ctx.rect(open.x, open.y, open.w, open.h), 0.5);
  // Odun uçları: üç sıra, şaşırtmalı.
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 3 - (r % 2); i++) {
      const lx = open.x + 1.3 + i * 2.2 + (r % 2) * 1.1;
      const ly = open.y + open.h - 1.1 - r * 1.9;
      fill(ctx, radial(ctx, lx - 0.2, ly - 0.2, 1.1, [[0, '#e9c98c'], [0.6, '#c99a5c'], [1, '#8a5d33']]), () => ctx.arc(lx, ly, 1.05, 0, Math.PI * 2), 0.35);
    }
  }
}

/** Sundurmanın sola inen tek eğimli çatısı (oyuncunun rengi); evin arkasında kalan kısmı çizilmez. */
function annexRoof(ctx: Ctx, L: number): void {
  const f = [L + 0.5, 2.8, L - 13, 8.8];
  const pts = [f[0], f[1], f[2], f[3], f[2] + 9, f[3] - 6, f[0] + 9, f[1] - 6];
  clipped(ctx, () => ctx.rect(L - 20, -40, 20, 60), () => {
    fill(ctx, linear(ctx, 0, f[1] - 6, 0, f[3], [[0, '#f2f2f2'], [1, '#a9a9a9']]), () => poly(ctx, pts), 0.9);
    clipped(ctx, () => poly(ctx, pts), () => {
      for (let i = 1; i < 5; i++) {
        const t = i / 5;
        line(ctx, 'rgba(90,90,90,0.5)', 0.5, [f[0] + 9 * t, f[1] - 6 * t, f[2] + 9 * t, f[3] - 6 * t]);
      }
    });
  });
}

function barrel(ctx: Ctx, x: number, y: number): void {
  softShadow(ctx, x + 1.5, y + 0.5, 3.6, 1.4, 0.35, 1);
  fill(ctx, linear(ctx, x - 2.6, 0, x + 2.6, 0, [[0, '#a0703f'], [0.4, '#8a5a30'], [1, '#52341c']]), () => ctx.roundRect(x - 2.6, y - 6.5, 5.2, 6.8, 1.6), 0.7);
  line(ctx, '#3d3a3a', 0.8, [x - 2.6, y - 4.8, x + 2.6, y - 4.8]);
  line(ctx, '#3d3a3a', 0.8, [x - 2.6, y - 1.6, x + 2.6, y - 1.6]);
  fill(ctx, '#6e4626', () => ctx.ellipse(x, y - 6.4, 2.4, 0.8, 0, 0, Math.PI * 2));
}

/** Direkte dalgalanan flama (boyalı katmanda; direk koyu kalır). (x, y) direğin dibi. */
function pennant(ctx: Ctx, x: number, y: number, height: number): void {
  const top = y - height;
  line(ctx, '#4a3b30', 1.2, [x, y, x, top]);
  const flag = () => {
    ctx.moveTo(x + 0.4, top);
    ctx.quadraticCurveTo(x + 4, top - 1.5, x + 7, top + 0.4);
    ctx.quadraticCurveTo(x + 9.5, top + 1.8, x + 12, top + 0.8);
    ctx.lineTo(x + 11, top + 5.4);
    ctx.quadraticCurveTo(x + 8.5, top + 6.4, x + 6.2, top + 5);
    ctx.quadraticCurveTo(x + 3.5, top + 3.6, x + 0.4, top + 4.8);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, 0, top - 1, 0, top + 6, [[0, '#ffffff'], [1, '#bdbdbd']]), flag, 0.8);
}

// ------------------------------------------------------------------ kule

/** Yuvarlak taş gövdenin ışığı: soldan sağa açık-orta-koyu. */
function roundStone(ctx: Ctx, x0: number, x1: number): CanvasGradient {
  return linear(ctx, x0, 0, x1, 0, [
    [0, '#9b9386'],
    [0.22, '#dcd5c6'],
    [0.5, '#c3bba9'],
    [0.82, '#8f877a'],
    [1, '#6c655b'],
  ]);
}

/**
 * Kule: yuvarlak taş gözcü kulesi; konik çatı ve flama oyuncunun rengi. Seviye arttıkça:
 * 1 kısa, mazgalsız; 2 mazgallı; 3 daha uzun, kuşaklı, önünde sancak; 4 yanında küçük kule.
 */
function drawTower(ctx: Ctx, layer: Layer, t: TowerSpec): void {
  ctx.scale(t.s, t.s);
  const top = -8 - t.lift; // gövdenin üstü
  if (layer === 'art') {
    softShadow(ctx, t.turret ? 10 : 6, 22, t.turret ? 25 : 19, 5.5);
    if (t.turret) turretArt(ctx);
    // Taban.
    fill(ctx, roundStone(ctx, -13.5, 13.5), () => {
      ctx.moveTo(-13.5, 17.5);
      ctx.lineTo(13.5, 17.5);
      ctx.lineTo(13.5, 21);
      ctx.quadraticCurveTo(0, 24.5, -13.5, 21);
      ctx.closePath();
    }, 0.9);
    const body = [-11.5, 18, -9.6, top, 9.6, top, 11.5, 18];
    fill(ctx, roundStone(ctx, -11.5, 11.5), () => poly(ctx, body));
    clipped(ctx, () => poly(ctx, body), () => masonry(ctx, -12, top, 24, 18 - top, 4.2, 5, 1.4));
    door(ctx, -3.2, 11, 6.4, 18);
    if (t.banner) {
      // Kuşak taşı ve iki yanda ok delikleri (ortayı sancak örter).
      const y = top + (18 - top) * 0.52;
      fill(ctx, roundStone(ctx, -11, 11), () => ctx.rect(-10.8, y, 21.6, 2.2), 0.6);
      for (const x of [-7.2, 5.2]) fill(ctx, '#2b2622', () => ctx.roundRect(x, top + 4, 2, 5.5, 1));
    } else {
      fill(ctx, '#2b2622', () => ctx.roundRect(-1, top + 2.5, 2, 6, 1));
    }
    fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, body), 0.9);
    if (!t.crenel) return;
    // Mazgallı üst kat: konsollar, parapet, dişler.
    for (let x = -11; x <= 9; x += 4) fill(ctx, roundStone(ctx, x, x + 2), () => ctx.roundRect(x, top - 1.6, 2.2, 3.2, 0.8), 0.5);
    fill(ctx, roundStone(ctx, -14, 14), () => ctx.rect(-14, top - 8.5, 28, 7.5), 0.9);
    clipped(ctx, () => ctx.rect(-14, top - 8.5, 28, 7.5), () => masonry(ctx, -14, top - 8.5, 28, 7.5, 3.75, 9, 0.8));
    for (const x of [-14, -5.2, 3.6]) fill(ctx, roundStone(ctx, x, x + 5.4), () => ctx.rect(x, top - 12, 5.4 + (x > 0 ? 5 : 0) * 0.08, 3.6), 0.8);
    fill(ctx, roundStone(ctx, 10.5, 14), () => ctx.rect(10.5, top - 12, 3.5, 3.6), 0.8);
    return;
  }
  if (t.turret) turretCone(ctx);
  // Konik çatı: mazgallı kulede parapetin üstünde, kısa kulede doğrudan gövdenin üstünde.
  const base = t.crenel ? top - 9.5 : top + 0.5;
  const half = t.crenel ? 16 : 13.5;
  const apex = base - (t.crenel ? 26.5 : 23) - (t.banner ? 3 : 0);
  const cone = () => {
    ctx.moveTo(-half, base);
    ctx.lineTo(0, apex);
    ctx.lineTo(half, base);
    ctx.quadraticCurveTo(0, base + 4.5, -half, base);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, -half, 0, half, 0, [[0, '#f0f0f0'], [0.3, '#ffffff'], [0.65, '#d2d2d2'], [1, '#909090']]), cone);
  clipped(ctx, cone, () => {
    // Pul kiremit sıraları: aşağı kavisli.
    const h = base - apex;
    for (let y = apex + 4; y < base + 3; y += 3.4) {
      const w = ((y - apex) / h) * half;
      ctx.beginPath();
      ctx.moveTo(-w - 1, y);
      ctx.quadraticCurveTo(0, y + 3.2 * (w / half), w + 1, y);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(95,95,95,0.55)';
      ctx.stroke();
    }
    line(ctx, 'rgba(255,255,255,0.55)', 1.2, [-1.5, apex + 3, -half * 0.5, base - 1.5]);
  });
  fill(ctx, 'rgba(0,0,0,0)', cone, 1);
  pennant(ctx, 0, apex + 1, 11);
  if (t.banner) {
    // Parapetin altından sarkan sancak, çatallı uç.
    const y0 = top + 0.8;
    const y1 = top + Math.min(13, (18 - top) * 0.45);
    const cloth = () => {
      ctx.moveTo(-4.2, y0);
      ctx.lineTo(4.2, y0);
      ctx.lineTo(4.2, y1);
      ctx.lineTo(0, y1 - 2.6);
      ctx.lineTo(-4.2, y1);
      ctx.closePath();
    };
    fill(ctx, linear(ctx, -4.2, 0, 4.2, 0, [[0, '#ffffff'], [1, '#c2c2c2']]), cloth, 0.8);
    // Arma: koyu çapraz şerit (boyanınca rengin koyusu).
    line(ctx, 'rgba(70,70,70,0.75)', 1.1, [-2.2, y0 + 2.5, 2.2, y0 + 6.5]);
    line(ctx, 'rgba(70,70,70,0.75)', 1.1, [2.2, y0 + 2.5, -2.2, y0 + 6.5]);
    fill(ctx, '#5a4a3a', () => ctx.rect(-5, y0 - 0.9, 10, 1.4));
  }
}

/** 4. seviyede ana kulenin sağ arkasındaki küçük kule (gövde). */
function turretArt(ctx: Ctx): void {
  const body = [17.2, 15, 18, -6, 28, -6, 28.8, 15];
  fill(ctx, roundStone(ctx, 17, 29), () => poly(ctx, body));
  clipped(ctx, () => poly(ctx, body), () => masonry(ctx, 17, -6, 12, 21, 3.6, 81, 1));
  fill(ctx, '#2b2622', () => ctx.roundRect(22.2, 0, 1.8, 4.6, 0.9));
  fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, body), 0.9);
  fill(ctx, roundStone(ctx, 16.4, 29.6), () => ctx.rect(16.4, -10.5, 13.2, 4.8), 0.8);
}

/** Küçük kulenin konik çatısı ve flaması (boyalı katman). */
function turretCone(ctx: Ctx): void {
  const cone = () => {
    ctx.moveTo(15.4, -10.2);
    ctx.lineTo(23, -27);
    ctx.lineTo(30.6, -10.2);
    ctx.quadraticCurveTo(23, -7.6, 15.4, -10.2);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, 15.4, 0, 30.6, 0, [[0, '#f0f0f0'], [0.35, '#ffffff'], [1, '#8e8e8e']]), cone, 0.9);
  pennant(ctx, 23, -26.4, 8);
}

// ------------------------------------------------------------------ demirhane

/** Demirhane: taş atölye, akkor ocak, tüten baca, örs; kiremit çatı oyuncunun rengi. */
function drawSmithy(ctx: Ctx, layer: Layer): void {
  const L = -25;
  const R = 11;
  const T = 0;
  const B = 18;
  const ridge = -19;
  // Eğik bakışın derinlik yönü: arka kenar sağa ve yukarı kayar; atölye derin, yan yüz ve alın görünsün.
  const D = { x: 10, y: -7 };
  if (layer === 'art') {
    softShadow(ctx, 6, B + 1, 32, 7.5);
    // Ocağın yere vuran ışığı.
    fill(ctx, radial(ctx, R - 6, B + 2, 13, [[0, 'rgba(255,150,60,0.45)'], [1, 'rgba(255,150,60,0)']]), () => ctx.ellipse(R - 6, B + 2, 13, 5, 0, 0, Math.PI * 2));
    // Baca (çatının arkasında; çatı alt kısmını örter).
    const chimney = () => ctx.rect(-18, -34.5, 7, 30);
    fill(ctx, linear(ctx, -18, 0, -11, 0, [[0, '#cfc7b8'], [0.5, '#aaa293'], [1, '#7a7368']]), chimney, 0.9);
    clipped(ctx, chimney, () => masonry(ctx, -18, -34.5, 7, 30, 3.2, 21));
    fill(ctx, '#4a443d', () => ctx.rect(-19, -36.5, 9, 2.6), 0.8);
    fill(ctx, radial(ctx, -14.5, -36, 3, [[0, '#ffd27a'], [1, '#e0602a']]), () => ctx.rect(-17.4, -36.6, 5.8, 1.2));
    // Yan yüz.
    fill(ctx, linear(ctx, R, 0, R + D.x, 0, [[0, '#9a9285'], [1, '#756e63']]), () => poly(ctx, [R, T, R + D.x, T + D.y, R + D.x, B + D.y, R, B]), 0.9);
    clipped(ctx, () => poly(ctx, [R, T, R + D.x, T + D.y, R + D.x, B + D.y, R, B]), () => masonry(ctx, R, T - 6, D.x, B + 6, 3.6, 41));
    // Sağdaki üçgen alın: çatının yan kenarı bunun üstüne oturur.
    const gable = [R, T + 0.5, R + D.x, T + D.y, R + D.x / 2 + 1.2, ridge + 2.2];
    fill(ctx, linear(ctx, R, ridge, R + D.x, T, [[0, '#a59d90'], [1, '#7d766b']]), () => poly(ctx, gable), 0.8);
    clipped(ctx, () => poly(ctx, gable), () => masonry(ctx, R - 1, ridge, D.x + 2, T - ridge + 1, 3.4, 51));
    // Ön yüz: taş duvar.
    const front = () => ctx.rect(L, T, R - L, B - T);
    fill(ctx, linear(ctx, L, T, R, B, [[0, '#d3cbbb'], [1, '#9c9487']]), front);
    clipped(ctx, front, () => masonry(ctx, L, T, R - L, B - T, 3.6, 33));
    fill(ctx, linear(ctx, 0, B - 6, 0, B, [[0, 'rgba(50,35,20,0)'], [1, 'rgba(50,35,20,0.3)']]), front);
    // Ocak ağzı (sağda): kemer, akkor ateş, üstünde ahşap lento.
    const mouth = () => {
      ctx.moveTo(R - 11, B);
      ctx.lineTo(R - 11, 8);
      ctx.arc(R - 6.5, 8, 4.5, Math.PI, 0);
      ctx.lineTo(R - 2, B);
      ctx.closePath();
    };
    fill(ctx, radial(ctx, R - 6.5, B - 2, 9, [[0, '#fff4b8'], [0.35, '#ffb347'], [0.75, '#e2541c'], [1, '#6b1f0e']]), mouth, 0.9);
    fill(ctx, 'rgba(255,240,180,0.8)', () => ctx.ellipse(R - 6.5, B - 1.5, 2.6, 1.3, 0, 0, Math.PI * 2));
    beam(ctx, R - 12.5, 2.4, 12, 2);
    fill(ctx, 'rgba(0,0,0,0)', front, 0.9);
    // Örs (önde solda) ve kömür kovası.
    anvil(ctx, L + 7, B + 1.5);
    return;
  }
  // Kiremit çatı: ön eğim, sırt, sağda kenar.
  const eL = L - 3.5;
  const eR = R + 2.5;
  const eY = T + 3.5;
  const front = [eL, eY, eR, eY, eR + D.x / 2, ridge, eL + D.x / 2, ridge];
  const verge = [eR + D.x / 2, ridge, eR + D.x + 0.8, eY + D.y, eR + D.x - 0.8, eY + D.y + 1.8, eR + D.x / 2 - 1, ridge + 2.2];
  fill(ctx, linear(ctx, 0, ridge, 0, eY, [[0, '#c9c9c9'], [1, '#8a8a8a']]), () => poly(ctx, verge), 0.8);
  fill(ctx, linear(ctx, eL, ridge, eR, eY, [[0, '#ffffff'], [0.6, '#e3e3e3'], [1, '#b0b0b0']]), () => poly(ctx, front));
  clipped(ctx, () => poly(ctx, front), () => {
    // Oluklu kiremit sıraları: her sıranın alt kenarı kavisli.
    for (let r = 0, y = ridge + 3; y < eY + 3; y += 3.3, r++) {
      for (let x = eL - 6 + (r % 2) * 1.8; x < eR + 8; x += 3.6) {
        ctx.beginPath();
        ctx.arc(x + 1.8, y - 0.6, 1.8, 0, Math.PI);
        ctx.lineWidth = 0.6;
        ctx.strokeStyle = 'rgba(90,90,90,0.6)';
        ctx.stroke();
      }
      line(ctx, 'rgba(255,255,255,0.4)', 0.5, [eL - 6, y - 2.6, eR + 8, y - 2.6]);
    }
  });
  fill(ctx, linear(ctx, 0, eY, 0, eY + 2, [[0, '#a4a4a4'], [1, '#777777']]), () => poly(ctx, [eL, eY, eR, eY, eR, eY + 1.8, eL, eY + 1.8]), 0.8);
  line(ctx, '#ececec', 2, [eL + D.x / 2, ridge + 0.6, eR + D.x / 2, ridge + 0.6]);
  fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, front), 1);
}

function anvil(ctx: Ctx, x: number, y: number): void {
  softShadow(ctx, x + 1.5, y, 6, 1.6, 0.4, 1);
  const shape = [x - 5.5, y - 6, x + 5.5, y - 6, x + 3.8, y - 4.2, x + 1.6, y - 4.2, x + 1.6, y - 2, x + 3.6, y, x - 3.6, y, x - 1.6, y - 2, x - 1.6, y - 4.2, x - 4, y - 4.2];
  fill(ctx, linear(ctx, 0, y - 6, 0, y, [[0, '#6e6c78'], [1, '#2e2d35']]), () => poly(ctx, shape), 0.7);
  line(ctx, 'rgba(255,255,255,0.55)', 0.6, [x - 5, y - 5.7, x + 5, y - 5.7]);
}
