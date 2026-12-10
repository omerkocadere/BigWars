import type * as Phaser from 'phaser';
import type { BuildingType } from '../core/types.ts';
import { BUILDING_BOX, drawBuilding, type Layer } from '../render/buildings.ts';
import { drawWarrior, TIER_COUNT, WARRIOR } from '../render/medieval.ts';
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
/** Asker kareleri: [aşama][yürüme karesi]; 2 kat çözünürlükte (ekranda ART_SCALE ile). */
export const UNIT_FRAMES = Array.from({ length: TIER_COUNT }, (_, t) =>
  Array.from({ length: WARRIOR.frames }, (_, f) => `w${t}-${f}`),
);
/** Binanın atlas karesi: `art` kendi renginde, `paint` sahibin rengine boyanır. */
export const buildingFrame = (type: BuildingType, layer: Layer) => `b-${type}-${layer}`;
/** Bina resminin merkezi karede nerede (Phaser origin). */
export function buildingOrigin(type: BuildingType): { x: number; y: number } {
  const b = BUILDING_BOX[type];
  return { x: (BOX_PAD - b.x) / (b.w + 2 * BOX_PAD), y: (BOX_PAD - b.y) / (b.h + 2 * BOX_PAD) };
}
const BOX_PAD = 2;
/** Sık değişen sayılar (bina askeri, toplamlar, saat) bu yazı tipiyle yazılır; Text her değişimde dokuyu yeniden çizer. */
const FONT_CHARS = '0123456789:%';

/** Şekiller 2 kat çözünürlükte çizilir; ekranda `ART_SCALE` ile küçültülür (net görünsün). */
export const HD = 2;
export const ART_SCALE = 1 / HD;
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
  /** Menzil dairesi dokusunun yarıçapı (ekranda menzile ölçeklenir). */
  range: 126,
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

const W = 1024;
const H = 1024;

export function buildAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS)) return;
  const tex = scene.textures.createCanvas(ATLAS, W, H);
  if (!tex) throw new Error('Oyun atlası oluşturulamadı');
  const ctx = tex.context;
  const pack = new Shelf(W);

  // Askerler: 2 kat çözünürlük; Blitter ölçeklemez, bu yüzden WorldView onu yarım ölçekli
  // bir kabın içine koyar.
  const uw = WARRIOR.w * HD;
  const uh = WARRIOR.h * HD;
  UNIT_FRAMES.forEach((frames, tier) =>
    frames.forEach((name, f) => {
      const p = pack.place(uw, uh);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(HD, HD);
      drawWarrior(ctx, tier, f);
      ctx.restore();
      tex.add(name, 0, p.x, p.y, uw, uh);
    }),
  );

  // Binalar: iki katman, 2 kat çözünürlük.
  for (const type of ['village', 'tower', 'forge'] as const) {
    const box = BUILDING_BOX[type];
    const w = (box.w + 2 * BOX_PAD) * HD;
    const h = (box.h + 2 * BOX_PAD) * HD;
    for (const layer of ['art', 'paint'] as const) {
      const p = pack.place(w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(p.x, p.y, w, h);
      ctx.clip();
      ctx.translate(p.x + (BOX_PAD - box.x) * HD, p.y + (BOX_PAD - box.y) * HD);
      ctx.scale(HD, HD);
      drawBuilding(ctx, type, layer);
      ctx.restore();
      tex.add(buildingFrame(type, layer), 0, p.x, p.y, w, h);
    }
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

  // Menzil: soluk dolgu + kenar çizgisi. Tek doku, her menzile ölçeklenir.
  const rsize = SHAPE.range * 2 + 4;
  const rp = pack.place(rsize, rsize);
  const rc = rsize / 2;
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.arc(rp.x + rc, rp.y + rc, SHAPE.range, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  tex.add('range', 0, rp.x, rp.y, rsize, rsize);

  tex.refresh();
  registerDigitFont(scene, DIGIT_FONT, ATLAS, digits.x, digits.y, FONT_CHARS, HD);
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
