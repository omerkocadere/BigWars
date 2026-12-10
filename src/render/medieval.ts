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
