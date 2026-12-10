import { describe, expect, it } from 'vitest';
import { MAPS } from '../content/maps/index.ts';
import { buildPath, buildRoute, samplePath, type Path, type PathSample } from './path.ts';
import { World } from './world.ts';

const OPTS = { radius: 25, clearance: 60, splitClearance: 37, centerX: 640, centerY: 360, width: 1280, height: 720 };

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
    expect(clearanceOf(p, obstacle.x, obstacle.y)).toBeGreaterThanOrEqual(OPTS.splitClearance - 1e-9);
    expect(p.length).toBeGreaterThan(600 - 2 * 25);
  });

  it('engel tam ortadaysa harita merkezine doğru döner', () => {
    // Yol harita merkezinin üstünde; merkez aşağıda kaldığı için kısa yol aşağıdan dolanmalı.
    const p = buildPath({ x: 200, y: 200 }, { x: 600, y: 200 }, [{ x: 400, y: 200 }], OPTS);
    const ys = p.points.filter((_, i) => i % 2 === 1);
    expect(Math.max(...ys)).toBeGreaterThan(200 + OPTS.clearance / 2);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(200 - 1e-6);
  });

  it('kenara değmeyen bina yolu bozmaz', () => {
    const r = buildRoute({ x: 100, y: 300 }, { x: 700, y: 300 }, [{ x: 400, y: 380 }], OPTS);
    expect(r.paths).toHaveLength(1);
    expect(r.paths[0].points.length).toBe(4);
    expect(r.share).toBe(1);
  });

  it('köşeleri kavisle döner: ardışık parçalar arası açı küçük', () => {
    const p = buildPath({ x: 100, y: 300 }, { x: 700, y: 300 }, [{ x: 400, y: 300 }], OPTS);
    for (let i = 2; i + 3 < p.points.length; i += 2) {
      const ax = p.points[i] - p.points[i - 2];
      const ay = p.points[i + 1] - p.points[i - 1];
      const bx = p.points[i + 2] - p.points[i];
      const by = p.points[i + 3] - p.points[i + 1];
      const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
      expect(cos).toBeGreaterThan(Math.cos((20 * Math.PI) / 180));
    }
  });
});

describe('iki yanlı yol (K5.5)', () => {
  it('bina tam ortadaysa iki yandan yarı yarıya', () => {
    const obstacle = { x: 400, y: 300 };
    const r = buildRoute({ x: 100, y: 300 }, { x: 700, y: 300 }, [obstacle], OPTS);
    expect(r.paths).toHaveLength(2);
    expect(r.share).toBe(0.5);
    expect(r.sides[0]).toBe(-r.sides[1]);
    // Binaya yaklaşana kadar ve binayı geçtikten sonra iki yol aynı çizgide (sıra birlikte yürür).
    const [a, b] = r.paths;
    expect(a.points.slice(0, 4)).toEqual(b.points.slice(0, 4));
    expect(a.points.slice(-4)).toEqual(b.points.slice(-4));
    expect(a.points[1]).toBe(300);
    const side = (p: Path) => Math.sign(p.points[p.points.length / 2 | 1] - obstacle.y);
    // İki yol binanın ayrı yanlarından geçer; yarım sıralar binaya bütün sıradan daha çok yaklaşır.
    expect(side(r.paths[0])).toBe(-side(r.paths[1]));
    for (const p of r.paths) {
      const d = clearanceOf(p, obstacle.x, obstacle.y);
      expect(d).toBeGreaterThanOrEqual(OPTS.splitClearance - 1e-6);
      expect(d).toBeLessThan(OPTS.clearance);
    }
  });

  it('bina ortaya yakınsa yine bölünür, askerlerin çoğu kısa yandan gider', () => {
    const r = buildRoute({ x: 100, y: 300 }, { x: 700, y: 300 }, [{ x: 400, y: 312 }], OPTS);
    expect(r.paths).toHaveLength(2);
    expect(r.share).toBeCloseTo(0.6, 6);
    expect(r.paths[0].points[r.paths[0].points.length / 2 | 1]).toBeLessThan(300); // kısa yan: yukarı
    expect(r.paths[1].length).toBeGreaterThan(r.paths[0].length);
  });

  it.each([20, 30, 45])('bina yoldan %i uzaktaysa sıra bölünmez: herkes kısa yandan, geniş yayla', (off) => {
    // Bölünseydi uzun yandaki yarım sıra, bütün sıranın kısa yandan yürüyeceğinden uzun yürürdü.
    const obstacle = { x: 400, y: 300 + off };
    const r = buildRoute({ x: 100, y: 300 }, { x: 700, y: 300 }, [obstacle], OPTS);
    expect(r.paths).toHaveLength(1);
    expect(r.share).toBe(1);
    const p = r.paths[0];
    expect(p.points[p.points.length / 2 | 1]).toBeLessThan(300); // kısa yan: yukarı
    expect(clearanceOf(p, obstacle.x, obstacle.y)).toBeGreaterThanOrEqual(OPTS.clearance - 1e-6);
  });

  it('bir yan haritadan taşıyorsa yalnızca öbür yan kalır', () => {
    const inMap = (p: Path) => p.points.every((v, i) => v >= 0 && v <= (i % 2 ? 720 : 1280));
    // Uzun yan (yukarı) taşıyor: yalnızca kısa yan.
    const a = buildRoute({ x: 100, y: 30 }, { x: 700, y: 30 }, [{ x: 400, y: 20 }], OPTS);
    expect(a.paths).toHaveLength(1);
    expect(inMap(a.paths[0])).toBe(true);
    // Kısa yan (yukarı) taşıyor: herkes öbür yandan.
    const b = buildRoute({ x: 100, y: 30 }, { x: 700, y: 30 }, [{ x: 400, y: 36 }], OPTS);
    expect(b.paths).toHaveLength(1);
    expect(inMap(b.paths[0])).toBe(true);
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

describe.each(Object.keys(MAPS))('%s yolları', (name) => {
  const world = new World(MAPS[name]);
  const { buildings } = world;
  const clearance = world.rules.radius + 35;

  it('hiçbir yol başka bir binaya yaklaşmaz ve harita dışına çıkmaz', () => {
    for (const a of buildings) {
      for (const b of buildings) {
        if (a.id === b.id) continue;
        const route = world.route(a.id, b.id);
        for (const p of route.paths) {
          let near = 0;
          for (const c of buildings) {
            if (c.id === a.id || c.id === b.id) continue;
            // Kavisler köşeyi biraz keser; askerlerin yanal yayılımı (±19) yine de binaya değmez.
            // İkiye ayrılan yolda yarım sıralar, yolu kesen tek binaya daha çok yaklaşabilir.
            const d = clearanceOf(p, c.x, c.y);
            if (d < clearance - 5) {
              near++;
              expect(route.paths).toHaveLength(2);
              expect(d).toBeGreaterThanOrEqual(world.rules.radius + 12 - 1e-6);
            }
          }
          expect(near).toBeLessThanOrEqual(1);
          for (let i = 0; i < p.points.length; i += 2) {
            expect(p.points[i]).toBeGreaterThanOrEqual(0);
            expect(p.points[i]).toBeLessThanOrEqual(world.map.width);
            expect(p.points[i + 1]).toBeGreaterThanOrEqual(0);
            expect(p.points[i + 1]).toBeLessThanOrEqual(world.map.height);
          }
        }
      }
    }
  });

  it.runIf(name === 'duel-01')('ayna haritada iki tarafın yolları ve paylaşımı birebir aynı', () => {
    const mirror = (id: number) =>
      buildings.find((m) => m.x === world.map.width - buildings[id].x && m.y === buildings[id].y)!.id;
    for (const a of buildings) {
      for (const b of buildings) {
        if (a.id === b.id) continue;
        const r = world.route(a.id, b.id);
        const m = world.route(mirror(a.id), mirror(b.id));
        expect(m.share).toBe(r.share);
        expect(m.paths.map((p) => p.length)).toEqual(r.paths.map((p) => p.length));
      }
    }
  });
});
