import * as Phaser from 'phaser';
import { MODES, type ModeId } from '../content/modes.ts';
import type { MapData } from '../core/types.ts';
import { World } from '../core/world.ts';
import { roadsOf } from './ground.ts';
import { VIEW } from './layout.ts';
import { COLOR, CSS, lighten, PlayerColors } from './palette.ts';
import { Overlay, textStyle } from './ui.ts';

/** "Haritayı maç seçsin": her maçta türün haritalarından biri tohumla seçilir. */
export const RANDOM_MAP = 'random';

/** Önizlemenin renkleri ve mevsimin adı. */
const LOOK: Readonly<Record<string, { ground: number; road: number; name: string }>> = {
  meadow: { ground: 0x4f7d3b, road: 0xa3875a, name: 'Yaz' },
  autumn: { ground: 0x8c8040, road: 0xa3875a, name: 'Sonbahar' },
  winter: { ground: 0xd3dce8, road: 0x9a8a72, name: 'Kış' },
  steppe: { ground: 0xae9a5c, road: 0xc8a870, name: 'Bozkır' },
};
const lookOf = (map: MapData) => LOOK[map.theme ?? 'meadow'] ?? LOOK.meadow;

/** Seçili haritanın menüde görünen adı. */
export function mapLabel(mode: ModeId, name: string): string {
  const map = MODES[mode].maps.find((m) => m.name === name);
  return map ? `${map.title ?? map.name} · ${lookOf(map).name}` : 'Rastgele';
}

/** Rengi koyulaştırır (kanalları k ile çarpar). */
const scale = (c: number, k: number) => (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);

/** Kart ve önizleme ölçüleri (dünya birimi). */
const CARD = { w: 360, h: 236, gapX: 24, gapY: 22, top: 104 } as const;
const MINI = { w: 320, h: 180 } as const;

/**
 * Harita seçme paneli: türün haritaları önizlemeleriyle (zemin, yollar, binalar oyuncu
 * renginde) ve "Rastgele" kartı. Seçince panel kapanır ve `onPick` haritanın adıyla çağrılır.
 */
export function showMapPicker(scene: Phaser.Scene, mode: ModeId, current: string, onPick: (name: string) => void): Overlay {
  const o = new Overlay(scene, 0.92);
  o.text(VIEW.w / 2, 52, 'Harita seç', textStyle(40, '#ffd23f'));
  const maps = MODES[mode].maps;
  const entries: Array<MapData | null> = [null, ...maps];
  const cols = 3;
  const rows = Math.ceil(entries.length / cols);
  const left = VIEW.w / 2 - ((cols - 1) * (CARD.w + CARD.gapX)) / 2;
  entries.forEach((map, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    // Son satır eksikse ortalanır.
    const inRow = row === rows - 1 ? entries.length - row * cols : cols;
    const x = left + (col + (cols - inRow) / 2) * (CARD.w + CARD.gapX);
    const y = CARD.top + CARD.h / 2 + row * (CARD.h + CARD.gapY);
    const name = map?.name ?? RANDOM_MAP;
    card(scene, o, x, y, mode, map, name === current);
    o.adopt(scene.add.zone(x, y, CARD.w, CARD.h).setInteractive({ useHandCursor: true })).on('pointerdown', () => {
      o.destroy();
      onPick(name);
    });
  });
  o.button(VIEW.w / 2, VIEW.h - 42, 260, 56, 'Geri', COLOR.panel, () => o.destroy());
  return o;
}

function card(scene: Phaser.Scene, o: Overlay, x: number, y: number, mode: ModeId, map: MapData | null, selected: boolean): void {
  const g = o.adopt(scene.add.graphics());
  g.fillStyle(0x1b2130, 1).fillRoundedRect(x - CARD.w / 2, y - CARD.h / 2, CARD.w, CARD.h, 14);
  g.lineStyle(selected ? 5 : 2, selected ? COLOR.sun : 0x3a4458, 1).strokeRoundedRect(x - CARD.w / 2, y - CARD.h / 2, CARD.w, CARD.h, 14);
  const mx = x - MINI.w / 2;
  const my = y - CARD.h / 2 + 14;
  const title = (s: string) => o.text(x, y + CARD.h / 2 - 22, s, textStyle(22, selected ? '#ffd23f' : CSS.text));
  if (!map) {
    g.fillStyle(0x2a3244, 1).fillRoundedRect(mx, my, MINI.w, MINI.h, 8);
    o.text(x, my + MINI.h / 2, '?', textStyle(96, '#ffd23f'));
    title('Rastgele');
    return;
  }
  const look = lookOf(map);
  const k = MINI.w / map.width;
  g.fillStyle(look.ground, 1).fillRoundedRect(mx, my, MINI.w, MINI.h, 8);
  // Yükseltiler: yayla açık, altında koyu yamaç; çukur koyu.
  // Elips önizlemenin içine kırpılır (kenardaki yaylalar karttan taşmasın): dışbükey şekilde
  // kenar noktalarını dikdörtgene sıkıştırmak kesişimi verir.
  const ellipse = (cx: number, cy: number, rx: number, ry: number, color: number) => {
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const px = Phaser.Math.Clamp(cx + Math.cos(a) * rx, mx, mx + MINI.w);
      const py = Phaser.Math.Clamp(cy + Math.sin(a) * ry, my, my + MINI.h);
      pts.push(new Phaser.Math.Vector2(px, py));
    }
    g.fillStyle(color, 1).fillPoints(pts, true);
  };
  for (const r of map.relief ?? []) {
    const ex = mx + r.x * k;
    const ey = my + r.y * k;
    if (r.h > 0) {
      ellipse(ex, ey + r.h * k, r.rx * k, r.ry * k, scale(look.ground, 0.62));
      ellipse(ex, ey, r.rx * k, r.ry * k, lighten(look.ground, 0.16));
    } else {
      ellipse(ex, ey, r.rx * k, r.ry * k, scale(look.ground, 0.72));
    }
  }
  // Önizleme dünyası: yollar ve oyuncu renkleri maçtakiyle aynı.
  const world = new World(map, undefined, { teams: MODES[mode].teams });
  const colors = new PlayerColors(world, 1);
  g.lineStyle(3, look.road, 1);
  for (const road of roadsOf(world)) {
    g.beginPath();
    g.moveTo(mx + road[0] * k, my + road[1] * k);
    for (let i = 2; i < road.length; i += 2) g.lineTo(mx + road[i] * k, my + road[i + 1] * k);
    g.strokePath();
  }
  for (const b of world.buildings) {
    const bx = mx + b.x * k;
    const by = my + b.y * k;
    const r = 4 + b.level;
    g.fillStyle(colors.fill[b.owner], 1).lineStyle(2, COLOR.outline, 1);
    if (b.type === 'tower') {
      g.fillTriangle(bx, by - r - 2, bx - r, by + r, bx + r, by + r).strokeTriangle(bx, by - r - 2, bx - r, by + r, bx + r, by + r);
    } else if (b.type === 'forge') {
      g.fillRect(bx - r, by - r, 2 * r, 2 * r).strokeRect(bx - r, by - r, 2 * r, 2 * r);
    } else {
      g.fillCircle(bx, by, r).strokeCircle(bx, by, r);
    }
  }
  title(`${map.title ?? map.name} · ${look.name}`);
}
