import * as Phaser from 'phaser';

/**
 * Çalışma anında tuvale çizilen ortak görseller (asker, rakamlar). Beyaz kısımlar takım
 * rengiyle boyanır (tint), koyu kısımlar koyu kalır. Gerçek çizimler Faz 5'te gelecek.
 */

export const UNIT_W = 16;
export const UNIT_H = 20;
export const UNIT_FRAME_COUNT = 4;
export const GLYPH_W = 14;
export const GLYPH_H = 20;
export const DIGITS = '0123456789';
export const OUTLINE = '#1a1a22';

/** Küçük bir asker: gölge, iki bacak, gövde, baş. `frame` 0..3 yürüme karesi. */
export function drawUnit(ctx: CanvasRenderingContext2D, ox: number, oy: number, frame: number): void {
  const step = [-1.5, 0, 1.5, 0][frame];
  const bob = [0, -1, 0, -1][frame];
  const cx = ox + UNIT_W / 2;

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, oy + 18, 5, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = OUTLINE;
  ctx.fillRect(cx - 3.5 + step, oy + 13 + bob, 2.5, 5 - bob);
  ctx.fillRect(cx + 1 - step, oy + 13 + bob, 2.5, 5 - bob);

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(cx, oy + 10.5 + bob, 4.5, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e8e8e8';
  ctx.beginPath();
  ctx.arc(cx, oy + 4.5 + bob, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/**
 * Sabit genişlikli karakterler (rakamlar ve birkaç işaret): beyaz dolgu, koyu kontur.
 * `scale` > 1 ise hücreler büyür; ekranda küçültülerek net görünür.
 */
export function drawDigits(ctx: CanvasRenderingContext2D, ox: number, oy: number, chars: string = DIGITS, scale = 1): void {
  const w = GLYPH_W * scale;
  const h = GLYPH_H * scale;
  ctx.font = `bold ${17 * scale}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3 * scale;
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < chars.length; i++) {
    const x = ox + i * w + w / 2;
    const y = oy + h / 2 + scale;
    ctx.strokeText(chars[i], x, y);
    ctx.fillText(chars[i], x, y);
  }
}

/** `drawDigits` ile (ox, oy)'ye aynı `chars` ve `scale` ile çizilmiş karakterleri yazı tipi olarak kaydeder. */
export function registerDigitFont(
  scene: Phaser.Scene,
  fontKey: string,
  atlasKey: string,
  ox: number,
  oy: number,
  chars: string = DIGITS,
  scale = 1,
): void {
  const parsed: unknown = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: atlasKey,
    width: GLYPH_W * scale,
    height: GLYPH_H * scale,
    chars,
    charsPerRow: chars.length,
    // Phaser bu anahtarları GetValue ile okur; düz "offset.x" yazımı tip tanımıyla uyumlu.
    'offset.x': ox,
    'offset.y': oy,
    'spacing.x': 0,
    'spacing.y': 0,
    lineSpacing: 0,
  });
  // Phaser 4.2.1: tip tanımı BitmapFontData der, ama Parse aslında {data, frame, texture}
  // kaydını döndürüyor (src/gameobjects/bitmaptext/ParseRetroFont.js). İki biçimi de kabul et.
  const data =
    typeof parsed === 'object' && parsed !== null && 'data' in parsed ? (parsed as { data: unknown }).data : parsed;
  scene.cache.bitmapFont.add(fontKey, { data, texture: atlasKey, frame: null });
}
