import type * as Phaser from 'phaser';
import { BUILDING_TYPES, type BuildingType } from '../core/types.ts';
import { ART_LEVELS, DRAW_BOX, drawBuilding, type Layer } from '../render/buildings.ts';
import { drawWarrior, TIER_COUNT, WARRIOR } from '../render/medieval.ts';
import { RENDER_SCALE } from './layout.ts';
import { toCss, UNIT_COLORS } from './palette.ts';
import { drawDigits, GLYPH_H, GLYPH_W, OUTLINE, registerDigitFont } from '../render/sprites.ts';
import { drawArrow, drawBead, drawPanel, drawPanelRing, drawPill, drawRoundButton, drawSpark, drawStar, drawSun, PANEL, PILL, ROUND } from '../render/ui-art.ts';

/**
 * Oyunun tek doku atlası, açılışta tuvale bir kez çizilir.
 * - Android'de her çizim grubu tek dokuyla sınırlı (autoMobileTextures): her şey aynı dokuda.
 * - Phaser 4'te Graphics her karede yeniden üçgenlenir ve pahalıdır; sabit şekiller bu
 *   yüzden burada resim olarak durur, ekranda yalnızca boyanır (tint) ve ölçeklenir.
 * Beyaz kısımlar sahibin rengini alır, koyu kontur koyu kalır.
 */
export const ATLAS = 'game-atlas';
export const DIGIT_FONT = 'game-digits';
/**
 * Asker kareleri: [aşama][yürüme karesi], oyuncu rengine göre. Askerler boyanmaz (tint): giysi
 * takım renginde, silah ve zırh aşamanın malzemesinde çizilir. 2 kat çözünürlükte (ekranda
 * ART_SCALE ile).
 */
export function unitFrames(color: number): string[][] {
  return Array.from({ length: TIER_COUNT }, (_, t) => Array.from({ length: WARRIOR.frames }, (_, f) => `w${color.toString(16)}-${t}-${f}`));
}
/** Binanın atlas karesi: `art` kendi renginde, `paint` sahibin rengine boyanır. Her seviyenin kendi çizimi var. */
export const buildingFrame = (type: BuildingType, layer: Layer, level = 1) => `b-${type}${artLevel(type, level)}-${layer}`;
const artLevel = (type: BuildingType, level: number) => Math.min(ART_LEVELS[type], Math.max(1, level));
/** Kırpılmış bina karelerinde merkezin yeri (Phaser origin); atlas çizilirken dolar. */
const ORIGINS = new Map<string, { x: number; y: number }>();
/** Bina resminin merkezi karede nerede (Phaser origin). */
export function buildingOrigin(type: BuildingType, level = 1): { x: number; y: number } {
  return ORIGINS.get(`${type}${artLevel(type, level)}`) ?? { x: 0.5, y: 0.5 };
}
/** Sık değişen sayılar (bina askeri, toplamlar, saat) bu yazı tipiyle yazılır; Text her değişimde dokuyu yeniden çizer. */
const FONT_CHARS = '0123456789:%';

/** Şekiller 2 kat çözünürlükte çizilir; ekranda `ART_SCALE` ile küçültülür (net görünsün). */
export const HD = 2;
export const ART_SCALE = 1 / HD;
/**
 * Askerler tam ekran çözünürlüğünde çizilir: bir doku pikseli bir ekran pikseline düşer ve
 * WorldView yerlerini tam piksele yuvarlar. Küçültülen doku yürürken titreşip bulanıklaşıyordu.
 */
export const UNIT_HD = RENDER_SCALE;
export const UNIT_SCALE = 1 / UNIT_HD;
/** Rakam yazı tipinin doğal boyu (dünya birimi); BitmapText'e bunun katları verilir. */
export const DIGIT_SIZE = GLYPH_H;

/** Dünya birimi ölçüleri (bina yarıçapı 25). */
export const SHAPE = {
  /** Düz daire (güneşler, yuvarlak düğmeler) yarıçapı, kontur dahil. */
  disc: 27,
  /** Baca dumanı yarıçapı. */
  puff: 6,
  /** Seçim halkası yarıçapı ve kalınlığı. */
  ring: 37,
  ringWidth: 4,
  /** Seviye noktası yarıçapı. */
  pip: 4,
  /** Menzil halkası dokusunun yarıçapı (ekranda menzile küçültülür; çizgiler keskin kalsın diye büyük). */
  range: 200,
  /** Parıltı yarıçapı. */
  spark: 6,
  /** Seviye yıldızının dış yarıçapı. */
  star: 5,
  /** İlerleme boncuğunun yarıçapı (hale hariç). */
  bead: 2.8,
} as const;

/** Moral güneşinin atlasta çizildiği gövde yarıçapı. */
export const SUN_ART = 11;

export type Frame =
  | 'disc'
  | 'ring'
  | 'pip'
  | 'pixel'
  | 'range'
  | 'puff'
  | 'pill-l'
  | 'pill-m'
  | 'pill-r'
  | 'btn'
  | 'btn-on'
  | 'panel'
  | 'panel-ring'
  | 'sun-on'
  | 'sun-off'
  | 'arrow'
  | 'spark'
  | 'star'
  | 'bead';

const W = 2048;
const H = 2048;

export function buildAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS)) return;
  const tex = scene.textures.createCanvas(ATLAS, W, H);
  if (!tex) throw new Error('Oyun atlası oluşturulamadı');
  const ctx = tex.context;
  const pack = new Shelf(W);

  // Menzil: çok soluk dolgu, koyu ince kontur ve üstünde kesik çizgili halka. Beyaz kısımlar
  // sahibin rengini alır, kontur koyu kalır (çimende de görünsün). Tek doku, her menzile ölçeklenir.
  const rsize = SHAPE.range * 2 + 10;
  const rp = pack.place(rsize, rsize);
  const rx = rp.x + rsize / 2;
  const ry = rp.y + rsize / 2;
  const R = SHAPE.range;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.arc(rx, ry, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.beginPath();
  ctx.arc(rx, ry, R - 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(16,20,12,0.4)';
  ctx.beginPath();
  ctx.arc(rx, ry, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ffffff';
  ctx.setLineDash([16, 10]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(rx, ry, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  tex.add('range', 0, rp.x, rp.y, rsize, rsize);

  // Binalar: her tür ve seviye için iki katman, 2 kat çözünürlük. Geniş kutuda çizilir, boş
  // kenarları kırpılır (iki katmanın birleşik sınırına göre; aynı merkezi paylaşsınlar). Raflar
  // dolu olsun diye boydan kısaya yerleştirilir.
  const bw = DRAW_BOX.w * HD;
  const bh = DRAW_BOX.h * HD;
  const scratch = document.createElement('canvas');
  scratch.width = bw * 2;
  scratch.height = bh;
  const sc = scratch.getContext('2d', { willReadFrequently: true });
  if (!sc) throw new Error('Bina çizim tuvali oluşturulamadı');
  const pieces: Array<{ type: BuildingType; level: number; image: HTMLCanvasElement; w: number; h: number }> = [];
  for (const type of BUILDING_TYPES) {
    for (let level = 1; level <= ART_LEVELS[type]; level++) {
      sc.clearRect(0, 0, bw * 2, bh);
      (['art', 'paint'] as const).forEach((layer, i) => {
        sc.save();
        sc.translate(i * bw - DRAW_BOX.x * HD, -DRAW_BOX.y * HD);
        sc.scale(HD, HD);
        drawBuilding(sc, type, level, layer);
        sc.restore();
      });
      const box = trimBox(sc, bw, bh);
      const image = document.createElement('canvas');
      image.width = box.w * 2;
      image.height = box.h;
      const ic = image.getContext('2d');
      if (!ic) throw new Error('Bina çizim tuvali oluşturulamadı');
      ic.drawImage(scratch, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      ic.drawImage(scratch, bw + box.x, box.y, box.w, box.h, box.w, 0, box.w, box.h);
      pieces.push({ type, level, image, w: box.w, h: box.h });
      ORIGINS.set(`${type}${level}`, { x: (-DRAW_BOX.x * HD - box.x) / box.w, y: (-DRAW_BOX.y * HD - box.y) / box.h });
    }
  }
  pieces.sort((a, b) => b.h - a.h);
  for (const piece of pieces) {
    const p = pack.place(piece.w * 2 + 2, piece.h);
    ctx.drawImage(piece.image, 0, 0, piece.w, piece.h, p.x, p.y, piece.w, piece.h);
    ctx.drawImage(piece.image, piece.w, 0, piece.w, piece.h, p.x + piece.w + 2, p.y, piece.w, piece.h);
    tex.add(buildingFrame(piece.type, 'art', piece.level), 0, p.x, p.y, piece.w, piece.h);
    tex.add(buildingFrame(piece.type, 'paint', piece.level), 0, p.x + piece.w + 2, p.y, piece.w, piece.h);
  }

  // Askerler: her oyuncu rengi için ayrı kareler, ekran çözünürlüğünde (UNIT_HD); Blitter
  // ölçeklemez, bu yüzden WorldView onu UNIT_SCALE ölçekli bir kabın içine koyar.
  const uw = WARRIOR.w * UNIT_HD;
  const uh = WARRIOR.h * UNIT_HD;
  for (const color of UNIT_COLORS) {
    const team = { main: toCss(color), shade: toCss(darken(color, 0.7)) };
    unitFrames(color).forEach((frames, tier) =>
      frames.forEach((name, f) => {
        const p = pack.place(uw, uh);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(UNIT_HD, UNIT_HD);
        drawWarrior(ctx, tier, f, team);
        ctx.restore();
        tex.add(name, 0, p.x, p.y, uw, uh);
      }),
    );
  }

  const digits = pack.place(GLYPH_W * HD * FONT_CHARS.length, GLYPH_H * HD);
  drawDigits(ctx, digits.x, digits.y, FONT_CHARS, HD);

  // Şekiller: 2 kat çözünürlük, merkezleri hücre ortasında.
  const shape = (name: Frame, radius: number, draw: (cx: number, cy: number) => void) => {
    const size = Math.ceil(radius * 2 * HD) + 8;
    const p = pack.place(size, size);
    ctx.save();
    draw(p.x + size / 2, p.y + size / 2);
    ctx.restore();
    tex.add(name, 0, p.x, p.y, size, size);
  };
  const outlined = (path: () => void) => {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 * HD;
    ctx.strokeStyle = OUTLINE;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    path();
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  shape('disc', SHAPE.disc, (cx, cy) => outlined(() => ctx.arc(cx, cy, (SHAPE.disc - 1.5) * HD, 0, Math.PI * 2)));
  shape('puff', SHAPE.puff, (cx, cy) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, SHAPE.puff * HD);
    g.addColorStop(0, 'rgba(235,235,235,0.9)');
    g.addColorStop(0.6, 'rgba(210,210,210,0.55)');
    g.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, SHAPE.puff * HD, 0, Math.PI * 2);
    ctx.fill();
  });
  shape('ring', SHAPE.ring + SHAPE.ringWidth, (cx, cy) => {
    ctx.lineWidth = SHAPE.ringWidth * HD;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, SHAPE.ring * HD, 0, Math.PI * 2);
    ctx.stroke();
  });
  shape('pip', SHAPE.pip + 1, (cx, cy) => outlined(() => ctx.arc(cx, cy, SHAPE.pip * HD - 1.5 * HD, 0, Math.PI * 2)));

  // Arayüz: doğal renkli ya da boyanan parçalar, 2 kat çözünürlük.
  const piece = (w: number, h: number, ox: number, oy: number, draw: () => void) => {
    const p = pack.place(Math.ceil(w * HD), Math.ceil(h * HD));
    ctx.save();
    ctx.translate(p.x + ox * HD, p.y + oy * HD);
    ctx.scale(HD, HD);
    ctx.lineJoin = 'round';
    draw();
    ctx.restore();
    return p;
  };
  // Rozet: kapsül çizilir, sol uç / tek sütunluk orta / sağ uç olarak kesilir. Orta sütun yana uzar.
  const pillW = PILL.h + 4;
  const pill = piece(pillW, PILL.h, 0, 0, () => drawPill(ctx, pillW));
  const cap = (PILL.h / 2) * HD;
  tex.add('pill-l', 0, pill.x, pill.y, cap, PILL.h * HD);
  tex.add('pill-m', 0, pill.x + (pillW / 2) * HD - 1, pill.y, 2, PILL.h * HD);
  tex.add('pill-r', 0, pill.x + pillW * HD - cap, pill.y, cap, PILL.h * HD);
  const round = (ROUND.r + ROUND.pad) * 2;
  for (const on of [false, true]) {
    const p = piece(round, round, round / 2, round / 2, () => drawRoundButton(ctx, on));
    tex.add(on ? 'btn-on' : 'btn', 0, p.x, p.y, round * HD, round * HD);
  }
  const panel = PANEL.w + 2 * PANEL.pad;
  for (const [name, draw] of [['panel', drawPanel], ['panel-ring', drawPanelRing]] as const) {
    const p = piece(panel, panel, 0, 0, () => draw(ctx));
    tex.add(name, 0, p.x, p.y, panel * HD, panel * HD);
  }
  const sun = Math.ceil(SUN_ART * 1.5 + 2) * 2;
  for (const on of [false, true]) {
    const p = piece(sun, sun, sun / 2, sun / 2, () => drawSun(ctx, SUN_ART, on));
    tex.add(on ? 'sun-on' : 'sun-off', 0, p.x, p.y, sun * HD, sun * HD);
  }
  const star = SHAPE.star * 2 + 2;
  const sp = piece(star, star, star / 2, star / 2, () => drawStar(ctx, SHAPE.star));
  tex.add('star', 0, sp.x, sp.y, star * HD, star * HD);
  const bead = Math.ceil(SHAPE.bead * 3.6) + 2;
  const bp = piece(bead, bead, bead / 2, bead / 2, () => drawBead(ctx, SHAPE.bead));
  tex.add('bead', 0, bp.x, bp.y, bead * HD, bead * HD);
  const arrow = piece(20, 8, 10, 4, () => drawArrow(ctx));
  tex.add('arrow', 0, arrow.x, arrow.y, 20 * HD, 8 * HD);
  const spark = piece(SHAPE.spark * 2 + 2, SHAPE.spark * 2 + 2, SHAPE.spark + 1, SHAPE.spark + 1, () => drawSpark(ctx, SHAPE.spark));
  tex.add('spark', 0, spark.x, spark.y, (SHAPE.spark * 2 + 2) * HD, (SHAPE.spark * 2 + 2) * HD);

  const px = pack.place(8, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(px.x, px.y, 8, 8);
  tex.add('pixel', 0, px.x + 2, px.y + 2, 4, 4);

  if (import.meta.env.DEV) (window as unknown as { __atlasUsed?: number }).__atlasUsed = pack.used;
  tex.refresh();
  registerDigitFont(scene, DIGIT_FONT, ATLAS, digits.x, digits.y, FONT_CHARS, HD);
}

/**
 * İki yan yana katmanın (her biri `w`×`h`) birleşik dolu alanı, bir piksel pay ile. Aynı kutu
 * iki katmana da uygulanır.
 */
function trimBox(c: CanvasRenderingContext2D, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const data = c.getImageData(0, 0, w * 2, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w * 2; x++) {
      if (data[(y * w * 2 + x) * 4 + 3] === 0) continue;
      const lx = x % w;
      if (lx < x0) x0 = lx;
      if (lx > x1) x1 = lx;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w: 1, h: 1 };
  x0 = Math.max(0, x0 - 1);
  y0 = Math.max(0, y0 - 1);
  x1 = Math.min(w - 1, x1 + 1);
  y1 = Math.min(h - 1, y1 + 1);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Rengi `k` oranına koyulaştırır. */
function darken(color: number, k: number): number {
  return (Math.round(((color >> 16) & 0xff) * k) << 16) | (Math.round(((color >> 8) & 0xff) * k) << 8) | Math.round((color & 0xff) * k);
}

/** Basit raf yerleştirici: kareleri soldan sağa, dolunca alt rafa dizer. */
class Shelf {
  private x = 0;
  private y = 0;
  private rowH = 0;
  private readonly width: number;

  constructor(width: number) {
    this.width = width;
  }

  /** Kullanılan yükseklik (ölçüm için). */
  get used(): number {
    return this.y + this.rowH;
  }

  place(w: number, h: number): { x: number; y: number } {
    const gap = 2;
    if (this.x + w > this.width) {
      this.x = 0;
      this.y += this.rowH + gap;
      this.rowH = 0;
    }
    const at = { x: this.x, y: this.y };
    this.x += w + gap;
    this.rowH = Math.max(this.rowH, h);
    if (at.y + h > H) throw new Error('Atlas dolu');
    return at;
  }
}
