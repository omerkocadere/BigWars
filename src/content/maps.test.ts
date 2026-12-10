import { describe, expect, it } from 'vitest';
import { World } from '../core/world.ts';
import type { MapData } from '../core/types.ts';
import { MAPS } from './maps/index.ts';
import { mapFor, MODES, MODE_IDS } from './modes.ts';

/**
 * Harita adaleti: her oyuncunun yeri simetriyle bir diğerine dönüşür ve dönüşen yerden
 * bütün yollar aynı uzunlukta, aynı paylaşımla kurulur.
 */
type Transform = (x: number, y: number) => [number, number];

/** Dönüşümün binaları binalara, sahipleri `owner` eşlemesine göre götürdüğünü denetler; bina eşlemesini döner. */
function mapping(map: MapData, f: Transform, owner: (o: number) => number, eps = 1e-5): number[] {
  return map.buildings.map((b, i) => {
    const [x, y] = f(b.x, b.y);
    const j = map.buildings.findIndex((c) => Math.abs(c.x - x) < eps && Math.abs(c.y - y) < eps);
    expect(j, `${map.name}: bina ${i} karşılıksız`).toBeGreaterThanOrEqual(0);
    const c = map.buildings[j];
    expect([c.type, c.level, c.units, c.owner]).toEqual([b.type, b.level, b.units, owner(b.owner)]);
    return j;
  });
}

/** Her yol ile simetrik karşılığı: aynı sayıda yol, aynı paylaşım, uzunluklar `tol` oranında eşit. */
function routesMatch(world: World, to: number[], tol: number): number {
  let worst = 0;
  for (const a of world.buildings) {
    for (const b of world.buildings) {
      if (a.id === b.id) continue;
      const r = world.route(a.id, b.id);
      const m = world.route(to[a.id], to[b.id]);
      expect(m.paths.length).toBe(r.paths.length);
      expect(m.share).toBeCloseTo(r.share, 5); // dönmede yuvarlama (1e-6) payı
      const la = r.paths.map((p) => p.length).sort((x, y) => x - y);
      const lb = m.paths.map((p) => p.length).sort((x, y) => x - y);
      la.forEach((l, i) => (worst = Math.max(worst, Math.abs(l - lb[i]) / l)));
    }
  }
  expect(worst).toBeLessThanOrEqual(tol);
  return worst;
}

/**
 * Yolların şekli de simetrik mi: her yolun her köşesi, dönüşmüş yolun karşılığına en fazla bu
 * kadar uzak. Uzunluk tek başına yetmez: bina tam ortadaysa iki yan aynı uzunluktadır ama sıranın
 * hangi yandan, hangi kulenin menzilinden geçtiği değişir.
 */
function shapeGap(world: World, to: number[], f: Transform): number {
  let worst = 0;
  for (const a of world.buildings) {
    for (const b of world.buildings) {
      if (a.id === b.id) continue;
      const r = world.route(a.id, b.id);
      const m = world.route(to[a.id], to[b.id]);
      r.paths.forEach((p, k) => {
        const q = m.paths[k].points;
        for (let i = 0; i < p.points.length; i += 2) {
          const [x, y] = f(p.points[i], p.points[i + 1]);
          let near = Infinity;
          for (let j = 0; j + 3 < q.length; j += 2) {
            const dx = q[j + 2] - q[j];
            const dy = q[j + 3] - q[j + 1];
            const l2 = dx * dx + dy * dy;
            const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - q[j]) * dx + (y - q[j + 1]) * dy) / l2)) : 0;
            near = Math.min(near, Math.hypot(x - q[j] - t * dx, y - q[j + 1] - t * dy));
          }
          worst = Math.max(worst, near);
        }
      });
    }
  }
  return worst;
}

describe('harita seçimi', () => {
  it('tohumdan seçilir (çevrimiçinde herkes aynı haritayı açar), adla sabitlenebilir', () => {
    const duel = MODES.duel;
    const duels = Object.keys(MAPS).filter((n) => n.startsWith('duel-'));
    expect(duels.length).toBeGreaterThanOrEqual(5);
    expect(new Set(duels.map((_, s) => mapFor(duel, s).name))).toEqual(new Set(duels));
    expect(mapFor(duel, 12345).name).toBe(mapFor(duel, 12345).name);
    expect(mapFor(duel, 0, 'duel-02').name).toBe('duel-02');
    expect(mapFor(duel, 0, 'quad-02').players).toBe(2); // başka türün haritası verilmez
    expect(mapFor(MODES.ffa3, 7).name).toMatch(/^trio-/);
  });

  it('köşelerdeki kartların ve sağdaki düğmelerin altında bina yok', () => {
    for (const map of Object.values(MAPS)) {
      for (const b of map.buildings) {
        const corner = b.x < 300 || b.x > 980;
        if (corner) expect(b.y, `${map.name} ${b.x},${b.y}`).toBeGreaterThanOrEqual(130);
        if (corner) expect(b.y, `${map.name} ${b.x},${b.y}`).toBeLessThanOrEqual(600);
        expect(b.y, `${map.name} ${b.x},${b.y}`).toBeGreaterThanOrEqual(110);
        if (b.y > 200 && b.y < 520) expect(b.x, `${map.name} ${b.x},${b.y}`).toBeLessThanOrEqual(1170);
      }
    }
  });
});

describe('haritalar', () => {
  it.each(Object.values(MAPS))('$name geçerli, binalar arası en az 120, kenardan en az 40', (map) => {
    expect(() => new World(map)).not.toThrow();
    for (const [i, a] of map.buildings.entries()) {
      expect(Math.min(a.x, a.y, map.width - a.x, map.height - a.y)).toBeGreaterThanOrEqual(40);
      for (const b of map.buildings.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(120);
    }
    for (let p = 1; p <= map.players; p++) expect(map.buildings.filter((b) => b.owner === p)).toHaveLength(1);
  });

  const family = (prefix: string) => Object.keys(MAPS).filter((n) => n.startsWith(prefix));

  it('her haritanın bilinen bir teması ve adı var; temalar türler içinde çeşitli', () => {
    for (const map of Object.values(MAPS)) {
      expect(['meadow', 'autumn', 'winter', 'steppe'], map.name).toContain(map.theme);
      expect(map.title, map.name).toBeTruthy();
    }
    for (const prefix of ['duel-', 'trio-', 'quad-']) {
      expect(new Set(family(prefix).map((n) => MAPS[n].theme)).size, prefix).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(family('duel-'))('%s: sol-sağ ayna, yollar birebir', (name) => {
    const map = MAPS[name];
    const to = mapping(map, (x, y) => [map.width - x, y], (o) => (o === 0 ? 0 : 3 - o));
    expect(routesMatch(new World(map), to, 0)).toBe(0);
  });

  it.each(family('quad-'))('%s: iki ayna, yollar birebir', (name) => {
    const map = MAPS[name];
    // Köşeler: 1 sol alt, 2 sağ üst, 3 sol üst, 4 sağ alt.
    const mx = [0, 4, 3, 2, 1];
    const my = [0, 3, 4, 1, 2];
    const world = new World(map);
    // Uzun, ikiye ayrılan yollarda yol bulucunun kavisleri aynada binde birkaç kayabiliyor (700
    // birimlik yolda 1-2 birim); üç oyunculu haritalardaki pay ile aynı.
    routesMatch(world, mapping(map, (x, y) => [map.width - x, y], (o) => mx[o]), 0.003);
    routesMatch(world, mapping(map, (x, y) => [x, map.height - y], (o) => my[o]), 0.003);
  });

  it.each(family('trio-'))('%s: merkez etrafında 120° dönme; yollar binde 3 içinde eşit, şekilleri örtüşüyor', (name) => {
    const map = MAPS[name];
    const c = map.center!;
    // Testte açı kullanmak serbest; çekirdek kullanmaz.
    const rot: Transform = (x, y) => {
      const a = (2 * Math.PI) / 3;
      const dx = x - c.x;
      const dy = y - c.y;
      return [c.x + dx * Math.cos(a) - dy * Math.sin(a), c.y + dx * Math.sin(a) + dy * Math.cos(a)];
    };
    // Saat yönünde 120°: 1 (sol alt) → 2 (üst) → 3 (sağ alt) → 1.
    const to = mapping(map, rot, (o) => (o === 0 ? 0 : (o % 3) + 1));
    const world = new World(map);
    routesMatch(world, to, 0.003);
    // Bina tam ortadaysa her oyuncu aynı yandan dolanır (kayan nokta gürültüsü yanı seçmez).
    expect(shapeGap(world, to, rot)).toBeLessThan(3);
  });

  it('her maç türünün takım listesi bütün haritalarının oyuncu sayısına uyuyor', () => {
    for (const id of MODE_IDS) {
      const mode = MODES[id];
      expect(mode.maps[0]).toBe(mode.map);
      for (const map of mode.maps) {
        expect(mode.teams).toHaveLength(map.players);
        expect(map.title, map.name).toBeTruthy();
        expect(() => new World(map, undefined, { teams: mode.teams })).not.toThrow();
      }
    }
    expect(new World(MODES.team2v2.map, undefined, { teams: MODES.team2v2.teams }).teamGame).toBe(true);
  });
});
