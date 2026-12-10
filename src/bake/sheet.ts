/**
 * Bütün oyun resimlerini çizer, tek bir sayfaya (sprite sheet) dizer ve kaydeder:
 * `src/assets/baked/sprites.png` ve yerlerini anlatan `sprites.json` (biçimi: `BakedSheet`).
 */
import type * as THREE from 'three';
import type { BakedBuilding, BakedSheet, Rect } from '../game/baked.ts';
import { BUILDINGS, compose, UNIT, UNITS, unitModel } from './specs.ts';
import { canvas, Stage, type Layers } from './stage.ts';

export interface BakeHost {
  show(label: string, ...images: HTMLCanvasElement[]): void;
  preview(art: HTMLCanvasElement, paint: HTMLCanvasElement, color: string): HTMLCanvasElement;
  readonly save: boolean;
  status(text: string): void;
}

/** Atlas çözünürlüğü: dünya biriminde 2 piksel (oyundaki HD). */
const HD = 2;
/** Binalarda metre başına dünya birimi. */
const BUILDING_M = 26;
/** Bina resminin çizildiği geniş kutu (dünya birimi, merkeze göre). */
const BOX = { x: -60, y: -110, w: 120, h: 150 };
/** Asker resminin çizildiği kutu (dünya birimi, ayağa göre). */
const UNIT_BOX = { x: -20, y: -36, w: 40, h: 44 };
/** Sayfa genişliği. */
const SHEET_W = 1024;

const TEAMS = ['#4f8cff', '#ff8a2a', '#9a9a9a'];

interface Piece {
  readonly art: HTMLCanvasElement;
  readonly paint: HTMLCanvasElement;
  /** Sayfada yerleri (doldurulur). */
  artAt?: Rect;
  paintAt?: Rect;
}

export async function bakeAll(host: BakeHost): Promise<void> {
  const stage = new Stage();
  const only = new URLSearchParams(location.search).get('only');
  const pieces: Piece[] = [];
  const buildings: Array<{ name: string; piece: Piece; meta: Omit<BakedBuilding, 'art' | 'paint'> }> = [];
  const tiers: Piece[][] = [];
  let unitBox: BakedSheet['units']['box'] = { w: 0, h: 0, footX: 0, footY: 0 };
  const toWorld = (l: Layers, p: THREE.Vector3, box: { x: number; y: number }) => {
    const q = l.project(p);
    return { x: round((q.x - box.x) / HD), y: round((q.y - box.y) / HD) };
  };

  // Binalar: her tür ve seviye ayrı resim; iki katman aynı kutuya kırpılır.
  for (const spec of BUILDINGS) {
    const name = `${spec.type}${spec.level}`;
    if (only && !name.startsWith(only)) continue;
    host.status(name);
    const layers = stage.shoot(await compose(spec.pieces, spec.recolor), {
      pxPerM: BUILDING_M * HD,
      w: BOX.w * HD,
      h: BOX.h * HD,
      originX: -BOX.x * HD,
      originY: -BOX.y * HD,
      outline: 1.5,
      shadow: 0.28,
    });
    const box = trimBox([layers.art, layers.paint]);
    const piece = { art: crop(layers.art, box), paint: crop(layers.paint, box) };
    pieces.push(piece);
    // Kökeni ve işaret noktaları, kırpılmış resmin sol üstüne göre değil merkeze göre dünya biriminde.
    const o = { x: layers.origin.x, y: layers.origin.y };
    buildings.push({
      name,
      piece,
      meta: {
        origin: [round((o.x - box.x) / box.w, 4), round((o.y - box.y) / box.h, 4)],
        label: xy(toWorld(layers, spec.label, o)),
        archer: spec.archer ? toWorld(layers, spec.archer, o).y : null,
        smoke: spec.smoke ? xy(toWorld(layers, spec.smoke, o)) : null,
      },
    });
    host.show(name, ...TEAMS.map((c) => marked(host.preview(piece.art, piece.paint, c), layers, spec, box)), piece.paint);
  }

  // Askerler: aşama × yürüme karesi; hepsi aynı kutuda (ayak aynı yerde kalsın).
  if (!only || only === 'unit') {
    const frames: Array<{ tier: number; layers: Layers }> = [];
    stage.lightSpan(1.5);
    for (const [tier, spec] of UNITS.entries()) {
      host.status(`asker ${tier}`);
      const unit = await unitModel(spec);
      for (let f = 0; f < UNIT.frames; f++) {
        unit.pose(f / UNIT.frames);
        const layers = stage.shoot(unit.root, {
          pxPerM: UNIT.m * HD,
          w: UNIT_BOX.w * HD,
          h: UNIT_BOX.h * HD,
          originX: -UNIT_BOX.x * HD,
          originY: -UNIT_BOX.y * HD,
          outline: 1.25,
          shadow: 0.18,
          elevation: UNIT.elevation,
        });
        frames.push({ tier, layers });
      }
    }
    stage.lightSpan(5);
    const box = trimBox(frames.flatMap((f) => [f.layers.art, f.layers.paint]));
    unitBox = { w: box.w / HD, h: box.h / HD, footX: round((-UNIT_BOX.x * HD - box.x) / HD), footY: round((-UNIT_BOX.y * HD - box.y) / HD) };
    for (const { tier, layers } of frames) {
      const piece = { art: crop(layers.art, box), paint: crop(layers.paint, box) };
      pieces.push(piece);
      (tiers[tier] ??= []).push(piece);
    }
    for (const [tier, list] of tiers.entries()) {
      host.show(`asker ${tier}`, ...TEAMS.slice(0, 2).flatMap((c) => list.map((p) => zoom(host.preview(p.art, p.paint, c), 2))));
    }
  }

  // Sayfaya diz: boydan kısaya raflar.
  const order = [...pieces].sort((a, b) => b.art.height - a.art.height);
  let x = 0;
  let y = 0;
  let rowH = 0;
  const place = (c: HTMLCanvasElement): Rect => {
    if (x + c.width > SHEET_W) {
      x = 0;
      y += rowH + 2;
      rowH = 0;
    }
    const at: Rect = [x, y, c.width, c.height];
    x += c.width + 2;
    rowH = Math.max(rowH, c.height);
    return at;
  };
  for (const p of order) {
    p.artAt = place(p.art);
    p.paintAt = place(p.paint);
  }
  const out = canvas(SHEET_W, y + rowH);
  const g = out.getContext('2d')!;
  for (const p of order) {
    g.drawImage(p.art, p.artAt![0], p.artAt![1]);
    g.drawImage(p.paint, p.paintAt![0], p.paintAt![1]);
  }

  // Yerleri JSON'a yaz.
  const at = (p: Piece) => ({ art: p.artAt!, paint: p.paintAt! });
  const sheet: BakedSheet = {
    hd: HD,
    buildings: Object.fromEntries(buildings.map((b) => [b.name, { ...b.meta, ...at(b.piece) }])),
    units: { frames: UNIT.frames, box: unitBox, tiers: tiers.map((list) => list.map(at)) },
  };

  host.show(`sayfa ${out.width}×${out.height}`, out);
  if (host.save && !only) {
    host.status('kaydediliyor');
    const png = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('PNG yok'))), 'image/png'));
    await post('sprites.png', png);
    await post('sprites.json', new Blob([JSON.stringify(sheet, null, 1) + '\n'], { type: 'application/json' }));
    host.status(`kaydedildi (${Math.round(png.size / 1024)} KB)`);
  }
}

async function post(name: string, body: Blob): Promise<void> {
  const r = await fetch(`/__bake/${name}`, { method: 'POST', body });
  if (!r.ok) throw new Error(`${name} kaydedilemedi: ${r.status}`);
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const xy = (p: { x: number; y: number }): [number, number] => [p.x, p.y];

/** Resimlerin birleşik dolu alanı (1 piksel payla). */
function trimBox(images: readonly HTMLCanvasElement[]): { x: number; y: number; w: number; h: number } {
  const w = images[0].width;
  const h = images[0].height;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (const img of images) {
    const d = img.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] < 4) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  }
  if (x1 < 0) return { x: 0, y: 0, w: 1, h: 1 };
  x0 = Math.max(0, x0 - 1);
  y0 = Math.max(0, y0 - 1);
  x1 = Math.min(w - 1, x1 + 1);
  y1 = Math.min(h - 1, y1 + 1);
  // Atlas karesi çift boyutlu olsun (yarım ölçekte piksel kaymasın).
  const bw = x1 - x0 + 1 + ((x1 - x0 + 1) % 2);
  const bh = y1 - y0 + 1 + ((y1 - y0 + 1) % 2);
  return { x: x0, y: y0, w: bw, h: bh };
}

function crop(img: HTMLCanvasElement, b: { x: number; y: number; w: number; h: number }): HTMLCanvasElement {
  const c = canvas(b.w, b.h);
  c.getContext('2d')!.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  return c;
}

function zoom(img: HTMLCanvasElement, k: number): HTMLCanvasElement {
  const c = canvas(img.width * k, img.height * k);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Önizlemede rozet, okçu ve duman yerlerini sarı noktayla gösterir. */
function marked(
  view: HTMLCanvasElement,
  layers: Layers,
  spec: { label: THREE.Vector3; archer?: THREE.Vector3; smoke?: THREE.Vector3 },
  box: { x: number; y: number },
): HTMLCanvasElement {
  const g = view.getContext('2d')!;
  g.fillStyle = '#ff0';
  for (const p of [spec.label, spec.archer, spec.smoke]) {
    if (!p) continue;
    const q = layers.project(p);
    g.fillRect(q.x - box.x - 1.5, q.y - box.y - 1.5, 3, 3);
  }
  return view;
}
