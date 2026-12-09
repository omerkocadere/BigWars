import type * as Phaser from 'phaser';
import { drawDigits, drawUnit, GLYPH_H, GLYPH_W, OUTLINE, registerDigitFont, UNIT_FRAME_COUNT, UNIT_H, UNIT_W } from '../render/sprites.ts';

/**
 * Oyunun tek doku atlası, açılışta tuvale bir kez çizilir.
 * - Android'de her çizim grubu tek dokuyla sınırlı (autoMobileTextures): her şey aynı dokuda.
 * - Phaser 4'te Graphics her karede yeniden üçgenlenir ve pahalıdır; sabit şekiller bu
 *   yüzden burada resim olarak durur, ekranda yalnızca boyanır (tint) ve ölçeklenir.
 * Beyaz kısımlar sahibin rengini alır, koyu kontur koyu kalır.
 */
export const ATLAS = 'game-atlas';
export const DIGIT_FONT = 'game-digits';
export const UNIT_FRAMES = Array.from({ length: UNIT_FRAME_COUNT }, (_, i) => `unit${i}`);
/** Sık değişen sayılar (bina askeri, toplamlar, saat) bu yazı tipiyle yazılır; Text her değişimde dokuyu yeniden çizer. */
const FONT_CHARS = '0123456789:%';

/** Şekiller 2 kat çözünürlükte çizilir; ekranda `ART_SCALE` ile küçültülür (net görünsün). */
export const HD = 2;
export const ART_SCALE = 1 / HD;
/** Rakam yazı tipinin doğal boyu (dünya birimi); BitmapText'e bunun katları verilir. */
export const DIGIT_SIZE = GLYPH_H;

/** Dünya birimi ölçüleri (bina yarıçapı 25). */
export const SHAPE = {
  /** Köy dairesi yarıçapı (kontur dahil). */
  village: 27,
  /** Seçim halkası yarıçapı ve kalınlığı. */
  ring: 37,
  ringWidth: 4,
  /** Seviye noktası yarıçapı. */
  pip: 4,
  /** Menzil dairesi dokusunun yarıçapı (ekranda menzile ölçeklenir). */
  range: 126,
} as const;

export type Frame = 'village' | 'tower' | 'forge' | 'ring' | 'pip' | 'pixel' | 'range';

const W = 1024;
const H = 512;

export function buildAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS)) return;
  const tex = scene.textures.createCanvas(ATLAS, W, H);
  if (!tex) throw new Error('Oyun atlası oluşturulamadı');
  const ctx = tex.context;
  const pack = new Shelf(W);

  // Askerler ve rakamlar: dünya ölçüsünde (küçük ve çok sayıda; Blitter ölçeklemez).
  UNIT_FRAMES.forEach((name, f) => {
    const p = pack.place(UNIT_W, UNIT_H);
    drawUnit(ctx, p.x, p.y, f);
    tex.add(name, 0, p.x, p.y, UNIT_W, UNIT_H);
  });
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
  shape('village', SHAPE.village, (cx, cy) => outlined(() => ctx.arc(cx, cy, (SHAPE.village - 1.5) * HD, 0, Math.PI * 2)));
  shape('tower', 34, (cx, cy) =>
    outlined(() => {
      // Kulenin üçgeni; merkez, binanın dünya konumuna denk gelir.
      ctx.moveTo(cx, cy - 33 * HD);
      ctx.lineTo(cx - 30 * HD, cy + 23 * HD);
      ctx.lineTo(cx + 30 * HD, cy + 23 * HD);
    }),
  );
  shape('forge', 27, (cx, cy) => outlined(() => ctx.rect(cx - 25 * HD, cy - 25 * HD, 50 * HD, 50 * HD)));
  shape('ring', SHAPE.ring + SHAPE.ringWidth, (cx, cy) => {
    ctx.lineWidth = SHAPE.ringWidth * HD;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, SHAPE.ring * HD, 0, Math.PI * 2);
    ctx.stroke();
  });
  shape('pip', SHAPE.pip + 1, (cx, cy) => outlined(() => ctx.arc(cx, cy, SHAPE.pip * HD - 1.5 * HD, 0, Math.PI * 2)));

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
