import type * as Phaser from 'phaser';
import { mulberry32 } from '../core/rng.ts';
import type { BuildingType } from '../core/types.ts';
import { drawGround, type GroundRect, type GroundSpot } from '../render/medieval.ts';
import { ART_SCALE, ATLAS, buildingFrame, buildingOrigin } from './art.ts';
import { DEPTH, RENDER_SCALE, VIEW } from './layout.ts';

const GROUND = 'ground';
/** Arayüzün altı: süs konmaz (güneşler, üst çubuk, yüzde düğmeleri, alt köşe yazıları). */
const HUD_AREAS: readonly GroundRect[] = [
  [0, 0, 300, 95],
  [380, 0, 520, 80],
  [960, 0, 320, 95],
  [1195, 200, 85, 370],
  [0, 680, 380, 40],
  [930, 655, 350, 65],
];
/** Zemin dokusu tek; başka bir harita açılınca aynı tuvale yeniden çizilir (bellek az). */
let drawnFor = '';

/**
 * Çimenli zemini ekler. `name` aynıysa doku yeniden çizilmez; `spots` binaların yerleri
 * (altları toprak, çevreleri boş kalır).
 */
export function addGround(scene: Phaser.Scene, name: string, spots: readonly GroundSpot[]): Phaser.GameObjects.Image {
  const w = VIEW.w * RENDER_SCALE;
  const h = VIEW.h * RENDER_SCALE;
  const tex = scene.textures.exists(GROUND)
    ? (scene.textures.get(GROUND) as Phaser.Textures.CanvasTexture)
    : scene.textures.createCanvas(GROUND, w, h);
  if (!tex) throw new Error('Zemin dokusu oluşturulamadı');
  if (drawnFor !== name) {
    drawnFor = name;
    const ctx = tex.context;
    ctx.save();
    ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    drawGround(ctx, VIEW.w, VIEW.h, spots, mulberry32(seedOf(name)), HUD_AREAS);
    ctx.restore();
    tex.refresh();
  }
  return scene.add.image(0, 0, GROUND).setOrigin(0).setScale(1 / RENDER_SCALE).setDepth(DEPTH.ground);
}

/** Menü ve kılavuz için bina resmi: kendi renkli çizim ve boyalı katman. */
export function addBuildingArt(
  scene: Phaser.Scene,
  type: BuildingType,
  x: number,
  y: number,
  color: number,
  scale = 1,
): [Phaser.GameObjects.Image, Phaser.GameObjects.Image] {
  const o = buildingOrigin(type);
  const art = scene.add.image(x, y, ATLAS, buildingFrame(type, 'art')).setOrigin(o.x, o.y).setScale(ART_SCALE * scale);
  const paint = scene.add
    .image(x, y, ATLAS, buildingFrame(type, 'paint'))
    .setOrigin(o.x, o.y)
    .setScale(ART_SCALE * scale)
    .setTint(color);
  return [art, paint];
}

function seedOf(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
