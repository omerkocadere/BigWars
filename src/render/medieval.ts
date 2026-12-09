/**
 * Orta çağ teması: savaşçılar, binalar ve zemin, çalışma anında tuvale çizilir.
 * Bütün ölçüler dünya birimidir; çağıran, tuvali `scale` ile büyütüp çizer (net görünsün).
 *
 * Boyama kuralı: oyuncunun rengini alacak her şey gri tonlarda çizilir (beyaz = tam renk,
 * gri = koyu ton), kontur koyu kalır. Bina boyası (çatı, bayrak) ayrı katmandır; duvar, taş
 * ve ateş kendi renginde kalır.
 */
export const OUTLINE = '#1a1a22';

/** Savaşçı karesi (dünya birimi) ve ayaklarının karedeki yeri. */
export const WARRIOR = { w: 22, h: 28, footX: 10, footY: 26, frames: 4 } as const;

/** Demirhane sayısına göre asker aşamaları (0 demirhane = köylü). */
export const TIER_NAMES = ['Köylü', 'Mızrakçı', 'Muhafız', 'Şövalye', 'Paladin'] as const;
export const TIER_COUNT = TIER_NAMES.length;
/** Sayılan demirhane sayısından asker aşaması. */
export const tierFor = (forges: number): number => Math.max(0, Math.min(TIER_COUNT - 1, forges));

/** Boyanacak tonlar: beyaz tam takım rengi olur, griler koyusu. */
const TEAM = '#ffffff';
const TEAM_SHADE = '#c4c4c4';
const SKIN = '#efefef';
const METAL = '#f6f6f6';
const METAL_SHADE = '#b0b0b0';
const DARK = '#474752';
const WOOD = '#6c6c74';
/** Yalnızca kontur çizmek için saydam dolgu. */
const CLEAR = 'rgba(0,0,0,0)';

type Ctx = CanvasRenderingContext2D;

function shape(ctx: Ctx, fill: string, line = 1.1, draw: () => void): void {
  ctx.beginPath();
  draw();
  ctx.fillStyle = fill;
  ctx.fill();
  if (line > 0) {
    ctx.lineWidth = line;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
}

function stroke(ctx: Ctx, color: string, width: number, pts: number[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function poly(ctx: Ctx, pts: number[]): void {
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

/**
 * Sağa yürüyen bir savaşçı; (0,0) karenin sol üstü. `tier` 0..4, `frame` 0..3 yürüme karesi.
 * Aşamalar: köylü (sopa), mızrakçı (miğfer, mızrak), muhafız (burunluklu miğfer, yuvarlak
 * kalkan, kılıç), şövalye (kapalı miğfer, sorguç, pelerin, üçgen kalkan), paladin (omuzluk,
 * büyük sorguç, flamalı mızrak).
 */
export function drawWarrior(ctx: Ctx, tier: number, frame: number): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const step = [-1.7, 0, 1.7, 0][frame];
  const b = [0, -0.7, 0, -0.7][frame];
  // Çizim ölçüleri ayağı (footX, 23) kabul eder; sorguç ve mızrak ucu için üstte pay bırakılır.
  ctx.translate(0, WARRIOR.footY - 23);
  const x = WARRIOR.footX;
  const foot = 23;

  // Gölge.
  ctx.fillStyle = 'rgba(0,0,0,0.33)';
  ctx.beginPath();
  ctx.ellipse(x, foot, 5.6, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pelerin (şövalye ve paladin): gövdenin arkasında.
  if (tier >= 3) {
    shape(ctx, TEAM_SHADE, 1, () => poly(ctx, [x - 2.5, 10.5 + b, x - 7, 20.5 + b, x - 4.5, 21 + b, x + 1, 19 + b]));
  }

  // Bacaklar.
  ctx.fillStyle = DARK;
  ctx.fillRect(x - 3.4 + step, 16.5 + b, 2.7, foot - 16.5 - b);
  ctx.fillRect(x + 0.7 - step, 16.5 + b, 2.7, foot - 16.5 - b);

  // Gövde ve kemer.
  shape(ctx, TEAM, 1.1, () => ctx.roundRect(x - 4.6, 10 + b, 9.2, 7.6, 2.6));
  if (tier >= 2) stroke(ctx, TEAM_SHADE, 1.2, [x - 3, 12.2 + b, x + 3.2, 12.2 + b]); // zırh çizgisi
  stroke(ctx, DARK, 1.3, [x - 4.3, 15.3 + b, x + 4.3, 15.3 + b]);
  if (tier >= 4) {
    // Omuzluklar.
    shape(ctx, METAL, 0.9, () => ctx.arc(x - 3.8, 11 + b, 2.1, 0, Math.PI * 2));
  }

  // Baş.
  shape(ctx, SKIN, 1.05, () => ctx.arc(x + 0.4, 6.8 + b, 3.4, 0, Math.PI * 2));
  drawHeadgear(ctx, tier, x + 0.4, 6.8 + b);

  // Ön el ve silah.
  drawWeapon(ctx, tier, x, b);
}

function drawHeadgear(ctx: Ctx, tier: number, hx: number, hy: number): void {
  if (tier === 0) {
    // Saç: başın üstünde koyu yarım kapak.
    shape(ctx, WOOD, 0.9, () => {
      ctx.arc(hx, hy, 3.4, Math.PI * 1.05, Math.PI * 1.95);
      ctx.closePath();
    });
    return;
  }
  if (tier === 1 || tier === 2) {
    // Yuvarlak miğfer; muhafızınki burunluklu.
    shape(ctx, METAL, 1, () => {
      ctx.arc(hx, hy - 0.2, 3.8, Math.PI, Math.PI * 2);
      ctx.closePath();
    });
    if (tier === 1) stroke(ctx, OUTLINE, 1.5, [hx - 4.6, hy - 0.2, hx + 4.8, hy - 0.2]);
    else shape(ctx, METAL_SHADE, 0.7, () => ctx.rect(hx + 2.4, hy - 0.4, 1, 3.4));
    return;
  }
  // Şövalye ve paladin: kapalı miğfer, göz yarığı, sorguç.
  shape(ctx, METAL, 1.05, () => ctx.roundRect(hx - 3.6, hy - 4.2, 7.4, 7.8, 1.6));
  stroke(ctx, OUTLINE, 1.1, [hx + 0.2, hy - 0.6, hx + 3.6, hy - 0.6]);
  const big = tier >= 4 ? 1.3 : 1;
  shape(ctx, TEAM, 0.9, () => {
    ctx.moveTo(hx - 0.6, hy - 4.2);
    ctx.quadraticCurveTo(hx - 3 * big, hy - 7.5 * big, hx - 7 * big, hy - 5 * big);
    ctx.quadraticCurveTo(hx - 5 * big, hy - 3.2, hx - 3.4, hy - 2.6);
    ctx.closePath();
  });
}

function drawWeapon(ctx: Ctx, tier: number, x: number, b: number): void {
  switch (tier) {
    case 0: // sopa
      stroke(ctx, WOOD, 1.8, [x + 3.4, 15 + b, x + 6.8, 8.6 + b]);
      shape(ctx, WOOD, 0.8, () => ctx.arc(x + 7, 8.2 + b, 1.7, 0, Math.PI * 2));
      shape(ctx, SKIN, 0.8, () => ctx.arc(x + 3.8, 14.2 + b, 1.3, 0, Math.PI * 2));
      return;
    case 1: // mızrak
      stroke(ctx, WOOD, 1.3, [x + 5.6, 21.5 + b, x + 5.6, 2.6 + b]);
      shape(ctx, METAL, 0.8, () => poly(ctx, [x + 5.6, 0.4 + b, x + 4.3, 3.6 + b, x + 6.9, 3.6 + b]));
      shape(ctx, SKIN, 0.8, () => ctx.arc(x + 5.3, 13.6 + b, 1.3, 0, Math.PI * 2));
      return;
    case 2: // kılıç ve yuvarlak kalkan
      stroke(ctx, METAL, 1.4, [x + 6.6, 12 + b, x + 9, 4.6 + b]);
      stroke(ctx, OUTLINE, 0.6, [x + 6.6, 12 + b, x + 9, 4.6 + b]);
      stroke(ctx, DARK, 1.3, [x + 5.3, 11.4 + b, x + 7.9, 12.4 + b]);
      shape(ctx, TEAM, 1.1, () => ctx.arc(x + 3.7, 14 + b, 4.3, 0, Math.PI * 2));
      shape(ctx, TEAM_SHADE, 0, () => ctx.arc(x + 3.7, 14 + b, 2.8, 0, Math.PI * 2));
      shape(ctx, METAL, 0.8, () => ctx.arc(x + 3.7, 14 + b, 1.2, 0, Math.PI * 2));
      return;
    default: {
      // Şövalye: kılıç; paladin: flamalı mızrak. İkisinde de üçgen kalkan.
      if (tier >= 4) {
        stroke(ctx, WOOD, 1.3, [x + 7.2, 21.5 + b, x + 7.2, 1.6 + b]);
        shape(ctx, TEAM, 0.8, () => poly(ctx, [x + 7.2, 1.2 + b, x + 11.4, 2.8 + b, x + 7.2, 4.6 + b]));
        shape(ctx, METAL, 0.7, () => poly(ctx, [x + 7.2, -0.6 + b, x + 6.4, 1.6 + b, x + 8, 1.6 + b]));
      } else {
        stroke(ctx, METAL, 1.4, [x + 7, 11 + b, x + 9.6, 2.8 + b]);
        stroke(ctx, OUTLINE, 0.6, [x + 7, 11 + b, x + 9.6, 2.8 + b]);
        stroke(ctx, DARK, 1.3, [x + 5.6, 10.4 + b, x + 8.4, 11.4 + b]);
      }
      shape(ctx, TEAM, 1.1, () => poly(ctx, [x + 0.8, 9.8 + b, x + 7.2, 9.8 + b, x + 7.2, 14.2 + b, x + 4, 19.8 + b, x + 0.8, 14.2 + b]));
      stroke(ctx, DARK, 1.1, [x + 4, 10.6 + b, x + 4, 18 + b]);
      stroke(ctx, DARK, 1.1, [x + 1.6, 13 + b, x + 6.4, 13 + b]);
    }
  }
}

// ------------------------------------------------------------------ binalar

export type BuildingArt = 'village' | 'tower' | 'forge';
export type Layer = 'art' | 'paint';

/** Binalar aşağıdaki ölçülerin bu katı büyüklükte çizilir. */
const K = 1.22;
const scaled = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x * K, y: b.y * K, w: b.w * K, h: b.h * K });

/** Her binanın çizim kutusu (merkeze göre, dünya birimi): sol, üst, genişlik, yükseklik. */
export const BUILDING_BOX: Record<BuildingArt, { x: number; y: number; w: number; h: number }> = {
  village: scaled({ x: -30, y: -28, w: 60, h: 56 }),
  tower: scaled({ x: -22, y: -50, w: 44, h: 78 }),
  forge: scaled({ x: -31, y: -40, w: 62, h: 66 }),
};

/** Sayının binadaki dikey yeri, sayıyı duvarın ortasına koyar. */
export const LABEL_Y: Record<BuildingArt, number> = { village: 8 * K, tower: 8 * K, forge: 9 * K };
/** Seviye noktalarının dikey yeri: köyde çatının üstü, kulede mazgalların üstü. */
export const PIP_Y: Record<BuildingArt, number> = { village: -30 * K, tower: -12.5 * K, forge: 0 };
/** Demirhane bacasının ağzı (duman buradan çıkar). */
export const CHIMNEY = { x: -14.5 * K, y: -35 * K } as const;

/** Bina katmanı; (0,0) binanın merkezi. `art` kendi renginde, `paint` boyanır. */
export function drawBuilding(ctx: Ctx, type: BuildingArt, layer: Layer): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.scale(K, K);
  if (type === 'village') drawHut(ctx, layer);
  else if (type === 'tower') drawWatchtower(ctx, layer);
  else drawSmithy(ctx, layer);
}

function shadow(ctx: Ctx, y: number, rx: number, ry: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Köy: ahşap çatkılı kulübe; çatı oyuncunun rengi. */
function drawHut(ctx: Ctx, layer: Layer): void {
  if (layer === 'art') {
    shadow(ctx, 20, 27, 6);
    shape(ctx, '#ead9b2', 1.7, () => ctx.rect(-21, -4, 42, 23));
    // Çatkı: köşe direkleri ve üst kiriş.
    ctx.fillStyle = '#7b5636';
    ctx.fillRect(-21, -4, 3.2, 23);
    ctx.fillRect(17.8, -4, 3.2, 23);
    ctx.fillRect(-21, -4, 42, 3);
    // Pencere (sol) ve kapı (sağ); sayı ortada kalır.
    shape(ctx, '#39343f', 1, () => ctx.rect(-16.5, 3, 5, 6));
    stroke(ctx, '#ead9b2', 0.9, [-14, 3.2, -14, 8.8]);
    shape(ctx, '#6a4426', 1.2, () => {
      ctx.moveTo(10.5, 19);
      ctx.lineTo(10.5, 8.5);
      ctx.arc(14, 8.5, 3.5, Math.PI, 0);
      ctx.lineTo(17.5, 19);
      ctx.closePath();
    });
    return;
  }
  // Saz çatı: dolgu, saz sıraları, en üstte kontur.
  const roof = [-27, 0, -15, -24, 15, -24, 27, 0];
  shape(ctx, TEAM, 0, () => poly(ctx, roof));
  ctx.save();
  ctx.beginPath();
  poly(ctx, roof);
  ctx.clip();
  for (let y = -18; y < 0; y += 6) stroke(ctx, TEAM_SHADE, 1.3, [-30, y, 30, y]);
  ctx.restore();
  shape(ctx, CLEAR, 1.8, () => poly(ctx, roof));
  stroke(ctx, OUTLINE, 2.2, [-15, -24, 15, -24]);
  // Saçak gölgesi çizgisi.
  stroke(ctx, TEAM_SHADE, 1.6, [-24.5, -2, 24.5, -2]);
}

/** Kule: taş gözcü kulesi; sivri çatı ve flama oyuncunun rengi. */
function drawWatchtower(ctx: Ctx, layer: Layer): void {
  if (layer === 'art') {
    shadow(ctx, 22, 19, 5);
    const body = [-12, 22, -10, -9, 10, -9, 12, 22];
    shape(ctx, '#aca69b', 0, () => poly(ctx, body));
    ctx.save();
    ctx.beginPath();
    poly(ctx, body);
    ctx.clip();
    // Taş sıraları.
    for (let row = 0, y = -3; y < 22; y += 6, row++) {
      stroke(ctx, '#8c867b', 0.9, [-14, y, 14, y]);
      for (let x = -12 + (row % 2) * 4; x < 12; x += 8) stroke(ctx, '#8c867b', 0.9, [x, y, x, y + 6]);
    }
    ctx.restore();
    shape(ctx, CLEAR, 1.7, () => poly(ctx, body));
    // Mazgallı üst kat.
    shape(ctx, '#bdb7ab', 1.6, () => ctx.rect(-14, -17, 28, 8.5));
    for (const x of [-9, -1, 7]) shape(ctx, '#5b574f', 0, () => ctx.rect(x, -17, 3, 3.2));
    // Ok deliği.
    shape(ctx, '#2f2c34', 0, () => ctx.roundRect(-1.2, -6, 2.4, 6, 1));
    return;
  }
  // Sivri çatı ve flama.
  stroke(ctx, DARK, 1.4, [0, -40, 0, -49]);
  shape(ctx, TEAM, 0.9, () => poly(ctx, [0, -49, 9, -46, 0, -43]));
  shape(ctx, TEAM, 1.7, () => poly(ctx, [-16, -17, 0, -40, 16, -17]));
  stroke(ctx, TEAM_SHADE, 1.5, [-4, -24, 0, -38]);
  stroke(ctx, TEAM_SHADE, 1.5, [-13.5, -19, 13.5, -19]);
}

/** Demirhane: taş atölye, yanan ocak, tüten baca; çatı oyuncunun rengi. */
function drawSmithy(ctx: Ctx, layer: Layer): void {
  if (layer === 'art') {
    shadow(ctx, 21, 29, 6);
    // Baca: çatının arkasında; boyalı çatı alt kısmını örter.
    shape(ctx, '#8a8276', 1.6, () => ctx.rect(-18, -33, 7, 26));
    shape(ctx, '#3a3640', 1.2, () => ctx.rect(-19, -35, 9, 3));
    shape(ctx, '#ff9b3d', 0, () => ctx.rect(-17.2, -33.4, 5.4, 1.4));
    // Duvar.
    shape(ctx, '#a0978a', 0, () => ctx.rect(-24, -3, 48, 22));
    ctx.save();
    ctx.beginPath();
    ctx.rect(-24, -3, 48, 22);
    ctx.clip();
    for (let row = 0, y = 3; y < 19; y += 5.5, row++) {
      stroke(ctx, '#857d71', 0.9, [-26, y, 26, y]);
      for (let x = -24 + (row % 2) * 5; x < 24; x += 10) stroke(ctx, '#857d71', 0.9, [x, y, x, y + 5.5]);
    }
    ctx.restore();
    shape(ctx, CLEAR, 1.7, () => ctx.rect(-24, -3, 48, 22));
    // Ocak ağzı (sağda): akkor ateş.
    const glow = ctx.createLinearGradient(0, 4, 0, 19);
    glow.addColorStop(0, '#ffd36b');
    glow.addColorStop(1, '#ff6a1f');
    ctx.beginPath();
    ctx.moveTo(12, 19);
    ctx.lineTo(12, 8);
    ctx.arc(17, 8, 5, Math.PI, 0);
    ctx.lineTo(22, 19);
    ctx.closePath();
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    // Örs (solda).
    shape(ctx, '#3c3a44', 1, () => poly(ctx, [-21, 10, -11, 10, -12.5, 12.5, -15, 12.5, -15, 16, -12, 18.5, -20, 18.5, -17.5, 16, -17.5, 12.5, -19, 12.5]));
    return;
  }
  // Kiremit çatı.
  const roof = [-29, 0, -19, -19, 19, -19, 29, 0];
  shape(ctx, TEAM, 0, () => poly(ctx, roof));
  ctx.save();
  ctx.beginPath();
  poly(ctx, roof);
  ctx.clip();
  for (let x = -26; x < 28; x += 6.5) stroke(ctx, TEAM_SHADE, 1.2, [x, 0, x * 0.66, -19]);
  ctx.restore();
  shape(ctx, CLEAR, 1.8, () => poly(ctx, roof));
  stroke(ctx, OUTLINE, 2.2, [-19, -19, 19, -19]);
}

// ------------------------------------------------------------------ zemin

export interface GroundSpot {
  readonly x: number;
  readonly y: number;
}

/** Süs konmayacak dikdörtgen (arayüzün altı): x, y, genişlik, yükseklik. */
export type GroundRect = readonly [number, number, number, number];

/**
 * Çimenli zemin: ton lekeleri, ot öbekleri, çiçekler, taşlar, çalılar ve kenarlarda ağaçlar.
 * Binaların altında toprak, çevresi ve aralarındaki doğrular boş kalır (askerler okunur).
 * `random` tohumlu olmalı: aynı harita hep aynı görünür.
 */
export function drawGround(
  ctx: Ctx,
  w: number,
  h: number,
  spots: readonly GroundSpot[],
  random: () => number,
  avoid: readonly GroundRect[] = [],
): void {
  const r = (a: number, b: number) => a + (b - a) * random();
  const near = (x: number, y: number, d: number) =>
    spots.some((s) => (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y) < d * d) ||
    avoid.some(([ax, ay, aw, ah]) => x > ax - d / 3 && x < ax + aw + d / 3 && y > ay - d / 3 && y < ay + ah + d / 3);
  // Binaların arasındaki doğrulara uzaklık: çalı ve taşlar yolların üstüne düşmesin.
  const onLane = (x: number, y: number, d: number) => {
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const a = spots[i];
        const c = spots[j];
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const len2 = dx * dx + dy * dy;
        if (len2 > 500 * 500) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
        const px = a.x + t * dx - x;
        const py = a.y + t * dy - y;
        if (px * px + py * py < d * d) return true;
      }
    }
    return false;
  };

  ctx.fillStyle = '#3d6a3a';
  ctx.fillRect(0, 0, w, h);
  // Yumuşak ton lekeleri: kenarı saydama giden daireler.
  for (let i = 0; i < 90; i++) {
    const x = r(0, w);
    const y = r(0, h);
    const rad = r(40, 130);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const tone = random() < 0.5 ? '96,140,74' : '38,78,40';
    g.addColorStop(0, `rgba(${tone},0.22)`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Binaların altında çiğnenmiş toprak.
  for (const s of spots) {
    ctx.fillStyle = 'rgba(110,92,58,0.35)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + 10, 44, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(128,104,64,0.55)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + 12, 33, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ot öbekleri.
  ctx.lineCap = 'round';
  for (let i = 0; i < 900; i++) {
    const x = r(0, w);
    const y = r(0, h);
    if (near(x, y, 38)) continue;
    ctx.strokeStyle = random() < 0.6 ? 'rgba(104,152,84,0.75)' : 'rgba(36,74,38,0.7)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x - 2, y - 3.5);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 0.4, y - 4.5);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 2.4, y - 3.2);
    ctx.stroke();
  }
  // Çiçekler.
  const petals = ['#f4f1e4', '#ffd75e', '#f29bb8', '#b9a6ff'];
  for (let i = 0; i < 140; i++) {
    const x = r(0, w);
    const y = r(0, h);
    if (near(x, y, 45)) continue;
    ctx.fillStyle = petals[Math.floor(random() * petals.length)];
    ctx.beginPath();
    ctx.arc(x, y, r(1, 1.7), 0, Math.PI * 2);
    ctx.fill();
  }
  // Taşlar.
  for (let i = 0, placed = 0; i < 200 && placed < 16; i++) {
    const x = r(20, w - 20);
    const y = r(20, h - 20);
    if (near(x, y, 70) || onLane(x, y, 26)) continue;
    placed++;
    const rx = r(3, 7);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + 1, y + 2, rx, rx * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8e8f88';
    ctx.strokeStyle = 'rgba(26,26,34,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, rx * 0.65, r(-0.4, 0.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.3, y - rx * 0.25, rx * 0.4, rx * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Çalılar.
  for (let i = 0, placed = 0; i < 300 && placed < 22; i++) {
    const x = r(20, w - 20);
    const y = r(20, h - 20);
    if (near(x, y, 80) || onLane(x, y, 30)) continue;
    placed++;
    bush(ctx, x, y, r(0.8, 1.3), random);
  }
  // Ağaçlar: sol ve sağ kenarda, arayüzün altından uzak.
  for (let i = 0, placed = 0; i < 400 && placed < 12; i++) {
    const left = random() < 0.5;
    const x = left ? r(8, 60) : r(w - 60, w - 8);
    const y = r(150, h - 90);
    if (near(x, y, 95) || onLane(x, y, 40)) continue;
    placed++;
    tree(ctx, x, y, r(0.85, 1.2), random);
  }
}

function bush(ctx: Ctx, x: number, y: number, k: number, random: () => number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(x, y + 4 * k, 11 * k, 4 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  const blobs = [
    [-5, 0, 6],
    [4, -1, 6.5],
    [0, -5, 6],
  ];
  for (const [dx, dy, br] of blobs) {
    ctx.fillStyle = '#2f5d2e';
    ctx.strokeStyle = 'rgba(20,36,22,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x + dx * k, y + dy * k, br * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(140,190,110,0.35)';
  ctx.beginPath();
  ctx.arc(x - 1.5 * k, y - 6 * k, 3 * k, 0, Math.PI * 2);
  ctx.fill();
  if (random() < 0.4) {
    ctx.fillStyle = '#d6453f';
    for (const [dx, dy] of [
      [-4, -1],
      [3, -4],
      [1, 1],
    ]) {
      ctx.beginPath();
      ctx.arc(x + dx * k, y + dy * k, 1.1 * k, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function tree(ctx: Ctx, x: number, y: number, k: number, random: () => number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x + 4 * k, y + 2 * k, 20 * k, 7 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5b3f27';
  ctx.strokeStyle = 'rgba(20,16,14,0.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.rect(x - 2.5 * k, y - 12 * k, 5 * k, 13 * k);
  ctx.fill();
  ctx.stroke();
  const pine = random() < 0.4;
  if (pine) {
    for (let i = 0; i < 3; i++) {
      const top = y - (22 + i * 9) * k;
      const half = (15 - i * 3.5) * k;
      ctx.fillStyle = i % 2 ? '#2b5a35' : '#285231';
      ctx.beginPath();
      ctx.moveTo(x, top - 12 * k);
      ctx.lineTo(x - half, top + 6 * k);
      ctx.lineTo(x + half, top + 6 * k);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    return;
  }
  const blobs = [
    [0, -26, 12],
    [-9, -18, 9],
    [9, -18, 9.5],
    [0, -14, 9],
  ];
  for (const [dx, dy, br] of blobs) {
    ctx.fillStyle = '#346a33';
    ctx.beginPath();
    ctx.arc(x + dx * k, y + dy * k, br * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(150,200,110,0.3)';
  ctx.beginPath();
  ctx.arc(x - 4 * k, y - 29 * k, 5 * k, 0, Math.PI * 2);
  ctx.fill();
}
