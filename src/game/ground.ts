import type * as Phaser from 'phaser';
import { mulberry32 } from '../core/rng.ts';
import type { BuildingType, Relief } from '../core/types.ts';
import type { World } from '../core/world.ts';
import { drawGround, isThemeId, THEMES, type GroundRect, type GroundSpot, type Road } from '../render/terrain.ts';
import { ART_SCALE, ATLAS, buildingFrame, buildingOrigin } from './art.ts';
import { DEPTH, RENDER_SCALE, VIEW } from './layout.ts';

const GROUND = 'ground';
/** Arayüzün altı: süs konmaz (köşe kartları, üst çubuk, yüzde düğmeleri). */
const HUD_AREAS: readonly GroundRect[] = [
  [0, 0, 345, 80], // sol üst kart ve duraklat
  [375, 0, 530, 68], // asker çubuğu ve saat
  [995, 0, 285, 80], // sağ üst kart
  [1200, 210, 80, 300], // yüzde düğmeleri
  [0, 640, 285, 80], // sol alt kart
  [995, 640, 285, 80], // sağ alt kart
];
/** Zemin dokusu tek; başka bir harita açılınca aynı tuvale yeniden çizilir (bellek az). */
let drawnFor = '';

/**
 * Zemini ekler. `name` aynıysa doku yeniden çizilmez; `spots` binaların yerleri (altları toprak
 * meydan), `roads` binalar arası toprak yollar, `theme` mevsim (bilinmeyen ad: yaz çayırı),
 * `relief` yaylalar ve çukurlar.
 */
export function addGround(
  scene: Phaser.Scene,
  name: string,
  spots: readonly GroundSpot[],
  roads: readonly Road[] = [],
  theme = 'meadow',
  relief: readonly Relief[] = [],
): Phaser.GameObjects.Image {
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
    drawGround(ctx, VIEW.w, VIEW.h, spots, mulberry32(seedOf(name)), HUD_AREAS, roads, THEMES[isThemeId(theme) ? theme : 'meadow'], relief);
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
  level = 1,
): [Phaser.GameObjects.Image, Phaser.GameObjects.Image] {
  const o = buildingOrigin(type, level);
  const art = scene.add.image(x, y, ATLAS, buildingFrame(type, 'art', level)).setOrigin(o.x, o.y).setScale(ART_SCALE * scale);
  const paint = scene.add
    .image(x, y, ATLAS, buildingFrame(type, 'paint', level))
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

/**
 * Zemindeki yollar: her bina en yakın iki komşusuna, askerlerin gerçekten yürüdüğü yoldan
 * bağlanır (dolanmalar dahil).
 */
export function roadsOf(world: World): Road[] {
  const roads: Road[] = [];
  const seen = new Set<string>();
  for (const a of world.buildings) {
    const near = world.buildings
      .filter((b) => b !== a)
      .sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y) || p.id - q.id)
      .slice(0, 2);
    for (const b of near) {
      const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      roads.push(Array.from(world.path(a.id, b.id).points));
    }
  }
  return roads;
}
