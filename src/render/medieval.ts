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

/** Askerin takım renkleri: giysi, kalkan yüzü, pelerin, sorguç. */
export interface TeamPaint {
  readonly main: string;
  readonly shade: string;
}

/** Malzemeler [açık, koyu]. Aşama yükseldikçe silah ve zırh tahtadan altına gider. */
const MAT = {
  wood: ['#a8743f', '#6b4520'],
  iron: ['#a3a9b2', '#5f6672'],
  steel: ['#eef3f8', '#93a6ba'],
  gold: ['#ffd84a', '#c08a12'],
} as const;
type Mat = keyof typeof MAT;
const SKIN = '#f3c9a1';
const HAIR = '#5b3920';
const LEG = '#3d3b48';
const BOOT = '#2a2530';
const LEATHER = '#8a5a2e';

/**
 * Aşamaya göre malzemeler: köylü tahta sopa; mızrakçı demir uç ve miğfer; muhafız çelik kılıç,
 * demir çemberli kalkan; şövalye çelik, kalkanı altın kenarlı; paladin altın miğfer, altın
 * omuzluk ve altın uçlu mızrak.
 */
const GEAR: ReadonlyArray<{ weapon: Mat; helm: Mat | null; rim: Mat }> = [
  { weapon: 'wood', helm: null, rim: 'wood' },
  { weapon: 'iron', helm: 'iron', rim: 'wood' },
  { weapon: 'steel', helm: 'steel', rim: 'iron' },
  { weapon: 'steel', helm: 'steel', rim: 'gold' },
  { weapon: 'gold', helm: 'gold', rim: 'gold' },
];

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

/** Konturlu çubuk (sap, kılıç ağzı): önce koyu kalın, üstüne renkli ince çizgi. */
function rod(ctx: Ctx, color: string, width: number, pts: number[]): void {
  stroke(ctx, OUTLINE, width + 1.1, pts);
  stroke(ctx, color, width, pts);
}

function poly(ctx: Ctx, pts: number[]): void {
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

/**
 * Sağa yürüyen bir savaşçı; (0,0) karenin sol üstü. `tier` 0..4, `frame` 0..3 yürüme karesi.
 * Takım rengi giysi, kalkan yüzü, pelerin ve sorguçtadır; silah, miğfer ve zırh aşamanın
 * malzemesindedir (bkz. GEAR), böylece aşama renkten de okunur.
 */
export function drawWarrior(ctx: Ctx, tier: number, frame: number, team: TeamPaint): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const gear = GEAR[tier];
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
    shape(ctx, team.shade, 1, () => poly(ctx, [x - 2.5, 10.5 + b, x - 7.4, 20.8 + b, x - 4.5, 21.3 + b, x + 1, 19 + b]));
  }

  // Bacaklar ve çizmeler.
  ctx.fillStyle = LEG;
  ctx.fillRect(x - 3.4 + step, 16.5 + b, 2.7, foot - 16.5 - b);
  ctx.fillRect(x + 0.7 - step, 16.5 + b, 2.7, foot - 16.5 - b);
  ctx.fillStyle = tier >= 3 ? MAT.steel[1] : BOOT;
  ctx.fillRect(x - 3.6 + step, foot - 2, 3.1, 2);
  ctx.fillRect(x + 0.5 - step, foot - 2, 3.1, 2);

  // Gövde: takım renginde giysi; muhafızdan sonra göğüste zırh.
  shape(ctx, team.main, 1.1, () => ctx.roundRect(x - 4.6, 10 + b, 9.2, 7.6, 2.6));
  if (tier === 2) stroke(ctx, MAT.iron[0], 1.6, [x - 3.2, 11.6 + b, x + 3.4, 11.6 + b]); // zincir yaka
  if (tier >= 3) {
    const plate = MAT[tier >= 4 ? 'gold' : 'steel'];
    shape(ctx, plate[0], 0.8, () => ctx.roundRect(x - 1.2, 10.8 + b, 4.6, 4.2, 1.4));
  }
  // Kemer: köylüde ip, sonra deri; paladinde altın toka.
  stroke(ctx, tier === 0 ? MAT.wood[1] : LEATHER, 1.4, [x - 4.3, 15.3 + b, x + 4.3, 15.3 + b]);
  if (tier >= 4) shape(ctx, MAT.gold[0], 0.6, () => ctx.rect(x - 0.9, 14.5 + b, 1.8, 1.6));
  if (tier >= 2) {
    // Omuzluk: aşamanın malzemesinde.
    const pad = MAT[tier >= 4 ? 'gold' : tier >= 3 ? 'steel' : 'iron'];
    shape(ctx, pad[0], 0.9, () => ctx.arc(x - 3.6, 11.1 + b, tier >= 4 ? 2.4 : 1.9, 0, Math.PI * 2));
  }

  // Baş.
  shape(ctx, SKIN, 1.05, () => ctx.arc(x + 0.4, 6.8 + b, 3.4, 0, Math.PI * 2));
  drawHeadgear(ctx, tier, x + 0.4, 6.8 + b, gear.helm, team);

  // Ön el ve silah.
  drawWeapon(ctx, tier, x, b, gear, team);
}

function drawHeadgear(ctx: Ctx, tier: number, hx: number, hy: number, helm: Mat | null, team: TeamPaint): void {
  if (!helm) {
    // Saç: başın üstünde koyu yarım kapak.
    shape(ctx, HAIR, 0.9, () => {
      ctx.arc(hx, hy, 3.4, Math.PI * 1.05, Math.PI * 1.95);
      ctx.closePath();
    });
    return;
  }
  const [light, dark] = MAT[helm];
  if (tier <= 2) {
    // Yuvarlak miğfer: mızrakçınınki siperlikli demir, muhafızınki burunluklu çelik.
    shape(ctx, light, 1, () => {
      ctx.arc(hx, hy - 0.2, 3.8, Math.PI, Math.PI * 2);
      ctx.closePath();
    });
    if (tier === 1) stroke(ctx, dark, 1.5, [hx - 4.6, hy - 0.2, hx + 4.8, hy - 0.2]);
    else shape(ctx, dark, 0.7, () => ctx.rect(hx + 2.4, hy - 0.4, 1, 3.4));
    return;
  }
  // Şövalye ve paladin: kapalı miğfer, göz yarığı, takım renginde sorguç.
  shape(ctx, light, 1.05, () => ctx.roundRect(hx - 3.6, hy - 4.2, 7.4, 7.8, 1.6));
  stroke(ctx, OUTLINE, 1.1, [hx + 0.2, hy - 0.6, hx + 3.6, hy - 0.6]);
  shape(ctx, dark, 0, () => ctx.rect(hx - 3.1, hy + 1.6, 1.6, 1.6)); // kulak siperi perçini
  const big = tier >= 4 ? 1.3 : 1;
  shape(ctx, team.main, 0.9, () => {
    ctx.moveTo(hx - 0.6, hy - 4.2);
    ctx.quadraticCurveTo(hx - 3 * big, hy - 7.5 * big, hx - 7 * big, hy - 5 * big);
    ctx.quadraticCurveTo(hx - 5 * big, hy - 3.2, hx - 3.4, hy - 2.6);
    ctx.closePath();
  });
}

function drawWeapon(ctx: Ctx, tier: number, x: number, b: number, gear: (typeof GEAR)[number], team: TeamPaint): void {
  const [blade, bladeDark] = MAT[gear.weapon];
  const hand = () => shape(ctx, SKIN, 0.8, () => ctx.arc(x + 3.8, 14.2 + b, 1.3, 0, Math.PI * 2));
  switch (tier) {
    case 0: // tahta sopa
      rod(ctx, MAT.wood[0], 1.6, [x + 3.4, 15 + b, x + 6.8, 8.6 + b]);
      shape(ctx, MAT.wood[0], 0.8, () => ctx.arc(x + 7, 8.2 + b, 1.8, 0, Math.PI * 2));
      hand();
      return;
    case 1: // tahta saplı, demir uçlu mızrak
      rod(ctx, MAT.wood[0], 1.2, [x + 5.6, 21.5 + b, x + 5.6, 3.2 + b]);
      shape(ctx, blade, 0.8, () => poly(ctx, [x + 5.6, 0 + b, x + 4.1, 3.8 + b, x + 7.1, 3.8 + b]));
      shape(ctx, SKIN, 0.8, () => ctx.arc(x + 5.3, 13.6 + b, 1.3, 0, Math.PI * 2));
      return;
    case 2: {
      // Çelik kılıç ve demir çemberli yuvarlak kalkan.
      rod(ctx, blade, 1.3, [x + 6.6, 12 + b, x + 9, 4.6 + b]);
      stroke(ctx, bladeDark, 0.5, [x + 7.2, 10.6 + b, x + 8.8, 5.4 + b]);
      stroke(ctx, MAT.iron[1], 1.3, [x + 5.3, 11.4 + b, x + 7.9, 12.4 + b]);
      const [rim] = MAT[gear.rim];
      shape(ctx, rim, 1.1, () => ctx.arc(x + 3.7, 14 + b, 4.4, 0, Math.PI * 2));
      shape(ctx, team.main, 0.6, () => ctx.arc(x + 3.7, 14 + b, 3.2, 0, Math.PI * 2));
      shape(ctx, MAT.iron[0], 0.7, () => ctx.arc(x + 3.7, 14 + b, 1.2, 0, Math.PI * 2));
      return;
    }
    default: {
      // Şövalye: çelik kılıç, altın balçak; paladin: altın uçlu, flamalı mızrak.
      if (tier >= 4) {
        rod(ctx, MAT.wood[0], 1.2, [x + 7.2, 21.5 + b, x + 7.2, 1.8 + b]);
        shape(ctx, team.main, 0.8, () => poly(ctx, [x + 7.2, 1.4 + b, x + 11.6, 3 + b, x + 7.2, 4.8 + b]));
        shape(ctx, blade, 0.7, () => poly(ctx, [x + 7.2, -1 + b, x + 6.2, 1.8 + b, x + 8.2, 1.8 + b]));
      } else {
        rod(ctx, blade, 1.3, [x + 7, 11 + b, x + 9.6, 2.8 + b]);
        stroke(ctx, bladeDark, 0.5, [x + 7.6, 9.6 + b, x + 9.4, 3.6 + b]);
        stroke(ctx, MAT.gold[1], 1.5, [x + 5.6, 10.4 + b, x + 8.4, 11.4 + b]);
      }
      // Üçgen kalkan: takım renginde yüz, aşamanın malzemesinde kenar ve haç.
      const [rim, rimDark] = MAT[gear.rim];
      const outline = [x + 0.6, 9.6 + b, x + 7.4, 9.6 + b, x + 7.4, 14.3 + b, x + 4, 20.1 + b, x + 0.6, 14.3 + b];
      shape(ctx, rim, 1.1, () => poly(ctx, outline));
      shape(ctx, team.main, 0, () => poly(ctx, [x + 1.6, 10.6 + b, x + 6.4, 10.6 + b, x + 6.4, 14 + b, x + 4, 18.4 + b, x + 1.6, 14 + b]));
      stroke(ctx, rimDark, 1, [x + 4, 11 + b, x + 4, 17.6 + b]);
      stroke(ctx, rimDark, 1, [x + 2, 13 + b, x + 6, 13 + b]);
    }
  }
}
