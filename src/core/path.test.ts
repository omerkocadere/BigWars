import { describe, expect, it } from 'vitest';
import { MAPS } from '../content/maps/index.ts';
import { buildPath, samplePath, type Path, type PathSample } from './path.ts';
import { World } from './world.ts';

const OPTS = { radius: 25, clearance: 60, centerX: 640, centerY: 360 };

/** Parçanın (x1,y1)–(x2,y2) noktaya en kısa uzaklığı. */
function segDist(x: number, y: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

/** Yolun bir noktaya en yakın geçtiği uzaklık. */
function clearanceOf(p: Path, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < p.points.length; i += 2) {
    best = Math.min(best, segDist(x, y, p.points[i], p.points[i + 1], p.points[i + 2], p.points[i + 3]));
  }
  return best;
}

describe('buildPath (K5.5)', () => {
  it('engel yoksa kenardan kenara düz çizgi', () => {
    const p = buildPath({ x: 100, y: 100 }, { x: 400, y: 500 }, [], OPTS);
    expect(p.points.length).toBe(4);
    expect(p.length).toBeCloseTo(500 - 2 * 25, 6);
    expect(p.points[0]).toBeCloseTo(100 + 0.6 * 25, 6);
    expect(p.points[1]).toBeCloseTo(100 + 0.8 * 25, 6);
  });

  it('aradaki binanın etrafından dolanır', () => {
    const obstacle = { x: 400, y: 300 };
    const p = buildPath({ x: 100, y: 300 }, { x: 700, y: 300 }, [obstacle], OPTS);
    expect(p.points.length).toBeGreaterThan(4);
    expect(clearanceOf(p, obstacle.x, obstacle.y)).toBeGreaterThanOrEqual(OPTS.clearance - 1e-9);
    expect(p.length).toBeGreaterThan(600 - 2 * 25);
  });

  it('engel tam ortadaysa harita merkezine doğru döner', () => {
    // Yol harita merkezinin üstünde; merkez aşağıda kaldığı için aşağıdan dolanmalı.
    const p = buildPath({ x: 200, y: 200 }, { x: 600, y: 200 }, [{ x: 400, y: 200 }], OPTS);
    expect(p.points[3]).toBeGreaterThan(200);
  });

  it('kenara değmeyen bina yolu bozmaz', () => {
    const p = buildPath({ x: 100, y: 300 }, { x: 700, y: 300 }, [{ x: 400, y: 380 }], OPTS);
    expect(p.points.length).toBe(4);
  });
});

describe('samplePath', () => {
  it('uçları, yönü ve parça ipucunu doğru verir', () => {
    const p = buildPath({ x: 100, y: 300 }, { x: 700, y: 300 }, [{ x: 400, y: 300 }], OPTS);
    const s: PathSample = { x: 0, y: 0, dx: 0, dy: 0 };
    expect(samplePath(p, 0, 0, s)).toBe(0);
    expect(s.x).toBeCloseTo(p.points[0], 9);
    expect(s.y).toBeCloseTo(p.points[1], 9);
    const last = samplePath(p, p.length, 0, s);
    expect(last).toBe(p.cum.length - 2);
    expect(s.x).toBeCloseTo(p.points[p.points.length - 2], 9);
    expect(s.y).toBeCloseTo(p.points[p.points.length - 1], 9);
    expect(Math.hypot(s.dx, s.dy)).toBeCloseTo(1, 6);
    // Geride kalan ipucu da doğru parçayı bulur.
    expect(samplePath(p, 1, last, s)).toBe(0);
  });
});

describe('duel-01 yolları', () => {
  const world = new World(MAPS['duel-01']);
  const { buildings } = world;
  const clearance = world.rules.radius + 35;

  it('hiçbir yol başka bir binaya yaklaşmaz ve harita dışına çıkmaz', () => {
    for (const a of buildings) {
      for (const b of buildings) {
        if (a.id === b.id) continue;
        const p = world.path(a.id, b.id);
        for (const c of buildings) {
          if (c.id === a.id || c.id === b.id) continue;
          expect(clearanceOf(p, c.x, c.y)).toBeGreaterThanOrEqual(clearance - 1e-6);
        }
        for (let i = 0; i < p.points.length; i += 2) {
          expect(p.points[i]).toBeGreaterThanOrEqual(0);
          expect(p.points[i]).toBeLessThanOrEqual(world.map.width);
          expect(p.points[i + 1]).toBeGreaterThanOrEqual(0);
          expect(p.points[i + 1]).toBeLessThanOrEqual(world.map.height);
        }
      }
    }
  });

  it('ayna haritada iki tarafın yolları eşit uzunlukta', () => {
    const mirror = (id: number) =>
      buildings.find((m) => m.x === world.map.width - buildings[id].x && m.y === buildings[id].y)!.id;
    for (const a of buildings) {
      for (const b of buildings) {
        if (a.id === b.id) continue;
        expect(world.path(mirror(a.id), mirror(b.id)).length).toBe(world.path(a.id, b.id).length);
      }
    }
  });
});
