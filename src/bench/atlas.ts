import type * as Phaser from 'phaser';
import { drawDigits, drawUnit, OUTLINE, registerDigitFont, UNIT_W, UNIT_H } from '../render/sprites.ts';

/**
 * Test için tek doku atlası, çalışma anında tuvale çizilir.
 * Android'de Phaser her çizim grubunu tek dokuyla sınırlar (autoMobileTextures),
 * bu yüzden asker, bina ve rakamlar aynı dokuda durur.
 * Beyaz kısımlar takım rengiyle boyanır (tint), koyu kısımlar koyu kalır.
 */
export const ATLAS = 'bench-atlas';
export const FONT = 'bench-digits';
export const UNIT_FRAMES = ['u0', 'u1', 'u2', 'u3'] as const;

export { UNIT_H, UNIT_W } from '../render/sprites.ts';
const FONT_Y = 96;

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

  registerDigitFont(scene, FONT, ATLAS, 0, FONT_Y);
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
