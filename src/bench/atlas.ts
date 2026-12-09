import * as Phaser from 'phaser';

/**
 * Test için tek doku atlası, çalışma anında tuvale çizilir.
 * Android'de Phaser her çizim grubunu tek dokuyla sınırlar (autoMobileTextures),
 * bu yüzden asker, bina ve rakamlar aynı dokuda durur.
 * Beyaz kısımlar takım rengiyle boyanır (tint), koyu kısımlar koyu kalır.
 */
export const ATLAS = 'bench-atlas';
export const FONT = 'bench-digits';
export const UNIT_FRAMES = ['u0', 'u1', 'u2', 'u3'] as const;

export const UNIT_W = 16;
export const UNIT_H = 20;
const GLYPH_W = 14;
const GLYPH_H = 20;
const DIGITS = '0123456789';
const FONT_Y = 96;
const OUTLINE = '#1a1a22';

export function buildAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS)) return;
  const tex = scene.textures.createCanvas(ATLAS, 256, 128);
  if (!tex) throw new Error('Atlas dokusu oluşturulamadı');
  const ctx = tex.context;

  UNIT_FRAMES.forEach((name, f) => {
    drawUnit(ctx, f * UNIT_W, 0, f);
    tex.add(name, 0, f * UNIT_W, 0, UNIT_W, UNIT_H);
  });
  drawBuilding(ctx, 64, 0);
  tex.add('building', 0, 64, 0, 64, 64);
  drawShadow(ctx, 128, 0);
  tex.add('shadow', 0, 128, 0, 64, 24);
  drawDigits(ctx, 0, FONT_Y);
  tex.refresh();

  const parsed: unknown = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: ATLAS,
    width: GLYPH_W,
    height: GLYPH_H,
    chars: DIGITS,
    charsPerRow: DIGITS.length,
    // Phaser bu anahtarları GetValue ile okur; düz "offset.x" yazımı tip tanımıyla uyumlu.
    'offset.x': 0,
    'offset.y': FONT_Y,
    'spacing.x': 0,
    'spacing.y': 0,
    lineSpacing: 0,
  });
  // Phaser 4.2.1: tip tanımı BitmapFontData der, ama Parse aslında {data, frame, texture}
  // kaydını döndürüyor (src/gameobjects/bitmaptext/ParseRetroFont.js). İki biçimi de kabul et.
  const data =
    typeof parsed === 'object' && parsed !== null && 'data' in parsed ? (parsed as { data: unknown }).data : parsed;
  scene.cache.bitmapFont.add(FONT, { data, texture: ATLAS, frame: null });
}

/** Küçük bir asker: gölge, iki bacak, gövde, baş. 4 kare yürüme. */
function drawUnit(ctx: CanvasRenderingContext2D, ox: number, oy: number, frame: number): void {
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

/** Bina: yuvarlak gövde, iç halka, kapı. */
function drawBuilding(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  const cx = ox + 32;
  const cy = oy + 32;
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#c8c8c8';
  ctx.beginPath();
  ctx.arc(cx, cy - 3, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = OUTLINE;
  ctx.fillRect(cx - 5, cy + 10, 10, 12);
}

function drawShadow(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(ox + 32, oy + 12, 30, 10, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Sabit genişlikli rakam yazı tipi (RetroFont), beyaz dolgu + koyu kontur. */
function drawDigits(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < DIGITS.length; i++) {
    const x = ox + i * GLYPH_W + GLYPH_W / 2;
    const y = oy + GLYPH_H / 2 + 1;
    ctx.strokeText(DIGITS[i], x, y);
    ctx.fillText(DIGITS[i], x, y);
  }
}
