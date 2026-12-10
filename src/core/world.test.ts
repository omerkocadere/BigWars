import { describe, expect, it } from 'vitest';
import { compileRules, DEFAULT_BALANCE } from './rules.ts';
import type { BuildingType, GameEvent, MapBuilding, MapData } from './types.ts';
import { World } from './world.ts';

// Testlerin ortak yardımcıları. Kural numaraları: docs/kurallar.md
const rules = compileRules();
const b = (type: BuildingType, level: number, owner: number, units: number, x: number, y: number): MapBuilding => ({
  type,
  level,
  owner,
  units,
  x,
  y,
});
/** Oyuncu 2 için uzak köşede, hiçbir yola değmeyen bir köy ekler (harita doğrulaması için). */
const P2_CORNER = b('village', 1, 2, 0, 1270, 710);
const world = (buildings: MapBuilding[], recordEvents = false) => {
  const map: MapData = { name: 'test', width: 1280, height: 720, players: 2, buildings };
  return new World(map, rules, { recordEvents });
};
const steps = (w: World, n: number, onStep?: (events: GameEvent[]) => void) => {
  for (let i = 0; i < n; i++) {
    w.step();
    onStep?.(w.events);
  }
};
/** Tüm gönderimler ve yoldaki sıralar bitene kadar ilerler. */
const settle = (w: World, limit = 5000) => {
  for (let i = 0; i < limit && (w.dispatches.length > 0 || w.rows.length > 0); i++) w.step();
  expect(w.dispatches.length + w.rows.length).toBe(0);
};

describe('denge dosyası', () => {
  it('geçerli ve adım birimine doğru çevriliyor', () => {
    expect(rules.ticksPerSecond).toBe(20);
    expect(rules.village.levels.map((l) => l.productionTicks)).toEqual([60, 30, 20, 15, 12]);
    expect(rules.conversionTicks).toBe(100);
    expect(rules.morale.maxPoints).toBe(15500);
  });

  it('bozuk denge dosyasını reddediyor', () => {
    const broken = structuredClone(DEFAULT_BALANCE);
    broken.morale.levels[2].threshold = 100;
    expect(() => compileRules(broken)).toThrow(/artan/);
  });
});

describe('üretim ve nüfus (K3)', () => {
  it('1. seviye köy 3 sn\'de 1 asker üretiyor', () => {
    const w = world([b('village', 1, 1, 0, 100, 100), P2_CORNER]);
    steps(w, 59);
    expect(w.buildings[0].units).toBe(0);
    steps(w, 1);
    expect(w.buildings[0].units).toBe(1);
    steps(w, 60);
    expect(w.buildings[0].units).toBe(2);
  });

  it('köy kendi kapasitesinde üretmiyor', () => {
    const w = world([b('village', 1, 1, 20, 100, 100), P2_CORNER]);
    steps(w, 300);
    expect(w.buildings[0].units).toBe(20);
  });

  it('küresel tavanda hiçbir köy üretmiyor', () => {
    // Köy 15 + kule 5 = 20 = tek köyün kapasitesi.
    const w = world([b('village', 1, 1, 15, 100, 100), b('tower', 1, 1, 5, 100, 300), P2_CORNER]);
    steps(w, 300);
    expect(w.buildings[0].units).toBe(15);
    expect(w.totalUnits(1)).toBe(w.populationCap(1));
  });

  it('tarafsız köy üretmiyor', () => {
    const w = world([b('village', 3, 0, 5, 600, 300), b('village', 1, 1, 0, 100, 100), P2_CORNER]);
    steps(w, 400);
    expect(w.buildings[0].units).toBe(5);
  });
});

describe('yükseltme ve dönüşüm (K4)', () => {
  it('yükseltme sırasında üretim eski hızla sürüyor, sayaç sıfırlanmıyor', () => {
    const w = world([b('village', 1, 1, 10, 100, 100), P2_CORNER]);
    steps(w, 30); // sayaç 30/60
    expect(w.command({ kind: 'upgrade', player: 1, building: 0 })).toEqual({ ok: true });
    expect(w.buildings[0].units).toBe(5);
    steps(w, 30); // sayaç 60 → eski hızla (3 sn) üretim
    expect(w.buildings[0].units).toBe(6);
    expect(w.buildings[0].level).toBe(1);
    steps(w, 60);
    expect(w.buildings[0].units).toBe(7);
    steps(w, 10); // 5 sn doldu → 2. seviye
    expect(w.buildings[0].level).toBe(2);
    steps(w, 20); // yeni hız: 1.5 sn
    expect(w.buildings[0].units).toBe(8);
  });

  it('dönüşüm 30 asker ve 5 sn sürüyor, yeni bina 1. seviye; bu sürede köy üretmiyor', () => {
    const w = world([b('village', 3, 1, 40, 100, 100), P2_CORNER]);
    expect(w.command({ kind: 'convert', player: 1, building: 0, to: 'tower' })).toEqual({ ok: true });
    expect(w.buildings[0].units).toBe(10);
    steps(w, 99);
    expect(w.buildings[0].type).toBe('village');
    expect(w.buildings[0].units).toBe(10);
    steps(w, 1);
    expect(w.buildings[0]).toMatchObject({ type: 'tower', level: 1, task: null });
    expect(w.players[1].points).toBe(100); // kule Sv1 puanı (K9.4)
  });

  it('komut şartları denetleniyor', () => {
    const w = world([
      b('village', 1, 1, 4, 100, 100),
      b('village', 4, 1, 50, 100, 300),
      b('forge', 1, 1, 50, 100, 500),
      b('village', 1, 2, 50, 1200, 600),
    ]);
    expect(w.command({ kind: 'upgrade', player: 1, building: 0 })).toEqual({ ok: false, error: 'not-enough-units' });
    expect(w.command({ kind: 'upgrade', player: 1, building: 1 })).toEqual({ ok: false, error: 'max-level' });
    expect(w.command({ kind: 'upgrade', player: 1, building: 2 })).toEqual({ ok: false, error: 'not-upgradable' });
    expect(w.command({ kind: 'upgrade', player: 1, building: 3 })).toEqual({ ok: false, error: 'not-owner' });
    expect(w.command({ kind: 'convert', player: 1, building: 1, to: 'village' })).toEqual({ ok: false, error: 'same-type' });
    expect(w.command({ kind: 'convert', player: 1, building: 1, to: 'forge' })).toEqual({ ok: true });
    expect(w.command({ kind: 'upgrade', player: 1, building: 1 })).toEqual({ ok: false, error: 'busy' });
    expect(w.command({ kind: 'send', player: 1, from: [1], to: 1, percent: 50 })).toEqual({ ok: false, error: 'same-building' });
    expect(w.command({ kind: 'send', player: 1, from: [1], to: 3, percent: 30 as 25 })).toEqual({ ok: false, error: 'bad-percent' });
    expect(w.command({ kind: 'send', player: 0, from: [1], to: 3, percent: 50 })).toEqual({ ok: false, error: 'unknown-player' });
    expect(w.log).toHaveLength(1);
  });
});

describe('gönderme (K5)', () => {
  it('askerler 8\'lik sıralarla, aralıklı çıkıyor', () => {
    const w = world([b('tower', 1, 1, 20, 100, 360), b('tower', 1, 1, 0, 1100, 360), P2_CORNER], true);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    const departs: Array<{ tick: number; size: number }> = [];
    steps(w, 40, (ev) => ev.forEach((e) => e.kind === 'depart' && departs.push({ tick: w.tick, size: e.size })));
    expect(departs.map((d) => d.size)).toEqual([8, 8, 4]);
    expect(departs[0].tick).toBe(1);
    // Sıra aralığı = sıra boşluğu / adım başına yol (45 birim/sn, 20 adım/sn: 20 / 2,25 ≈ 8,9 adım).
    const gap = w.rules.rowSpacing / w.rules.speedPerTick;
    expect(departs[1].tick - departs[0].tick).toBeGreaterThanOrEqual(Math.floor(gap));
    expect(departs[1].tick - departs[0].tick).toBeLessThanOrEqual(Math.ceil(gap));
    expect(w.buildings[0].units).toBe(0);
  });

  it('yüzde aşağı yuvarlanıyor; 0 çıkarsa 1 asker gidiyor', () => {
    const w = world([b('tower', 1, 1, 35, 100, 360), b('tower', 1, 1, 3, 100, 100), b('tower', 1, 1, 0, 600, 360), P2_CORNER]);
    w.command({ kind: 'send', player: 1, from: [0, 1], to: 2, percent: 25 });
    expect(w.dispatches.map((d) => d.remaining)).toEqual([8, 1]); // 35×25% = 8.75 → 8; 3×25% = 0.75 → 1
  });

  it('yolu kesen binada sıra ikiye bölünüyor: sağdakiler sağdan, soldakiler soldan (K5.5)', () => {
    // Aradaki tarafsız bina düz yolun tam ortasında: her 8'lik sıranın 4'ü bir yandan, 4'ü öbür yandan.
    const w = world([b('tower', 1, 1, 40, 100, 360), b('tower', 1, 1, 0, 700, 360), b('village', 1, 0, 10, 400, 360), P2_CORNER]);
    const route = w.route(0, 1);
    expect(route.paths).toHaveLength(2);
    expect(route.share).toBe(0.5);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    w.step();
    const [a, c] = w.rows;
    expect([a.size, c.size]).toEqual([4, 4]);
    expect([a.slots, c.slots]).toEqual([8, 8]);
    expect(new Set([a.path, c.path]).size).toBe(2);
    // Sağdan dolanan parça sıranın sağ ucunu (4..7) alır.
    const right = route.sides[0] > 0 ? route.paths[0] : route.paths[1];
    expect((a.path === right ? a : c).slot).toBe(4);
    expect((a.path === right ? c : a).slot).toBe(0);
    settle(w);
    expect(w.buildings[1].units).toBe(40); // takviye: hepsi vardı
  });

  it('bina ortaya yakınsa sıranın çoğu kısa yandan gidiyor', () => {
    const w = world([b('tower', 1, 1, 8, 100, 360), b('tower', 1, 1, 0, 700, 360), b('village', 1, 0, 10, 400, 372), P2_CORNER]);
    const route = w.route(0, 1);
    expect(route.share).toBeCloseTo(0.6, 6);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    w.step();
    // Birikim 0,5 + 8 × 0,6 = 5,3: beşi kısa yandan, üçü uzun yandan.
    expect(w.rows.map((r) => [route.paths.indexOf(r.path), r.size])).toEqual([
      [0, 5],
      [1, 3],
    ]);
  });

  it('bina yolun kıyısındaysa sıra bölünmüyor, hepsi kısa yandan gidiyor', () => {
    const w = world([b('tower', 1, 1, 8, 100, 360), b('tower', 1, 1, 0, 700, 360), b('village', 1, 0, 10, 400, 390), P2_CORNER]);
    expect(w.route(0, 1).paths).toHaveLength(1);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    w.step();
    expect(w.rows.map((r) => r.size)).toEqual([8]);
  });
});

describe('savaş (K6)', () => {
  it('moral 0, demirhanesiz: 40 asker 30 askerli 2. seviye köyü alıyor, 7 kalıyor, köy 1. seviyeye düşüyor', () => {
    const w = world([b('tower', 1, 1, 40, 100, 360), b('village', 2, 0, 30, 400, 360), P2_CORNER]);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    settle(w);
    const village = w.buildings[1];
    expect(village.owner).toBe(1);
    expect(village.level).toBe(1);
    // 30 savunan × 1,1 = 33 saldıranın gücü; 40 − 33 = 7 asker içeri girer.
    expect(village.units).toBeCloseTo(7, 5);
    // Moral: ilk 32 ölü puanı 0'da keser; son sırada +100 (tarafsız Sv2 köy) − 10 × 1 ölü.
    // Her vuruşta 1e-6'ya yuvarlama yapıldığı için 1e-4 hassasiyet yeterli.
    expect(w.players[1].points).toBeCloseTo(90, 4);
  });

  it('saldırı %200 olan 10 asker, savunma %100 olan 10 askerli köyü alıyor, içeride 5 asker kalıyor', () => {
    // 4 demirhane: saldırı ×2. Her saldıran 2 savunan öldürür; 10 savunana 5 saldıran yeter, 5'i girer.
    const forges = Array.from({ length: 4 }, (_, i) => b('forge', 1, 1, 0, 100 + i * 60, 100));
    // Oyuncu 2'nin köşedeki kulesi nüfusu tavanda tutar (10 + 10 = köy kapasitesi 20): köy yolda üretmez.
    const w = world([...forges, b('tower', 1, 1, 10, 100, 360), b('village', 1, 2, 10, 400, 360), b('tower', 1, 2, 10, 1270, 710)]);
    expect(w.attackMultiplier(1)).toBe(2);
    expect(w.defenseMultiplier(w.buildings[5])).toBe(1);
    w.command({ kind: 'send', player: 1, from: [4], to: 5, percent: 100 });
    settle(w);
    expect(w.buildings[5].owner).toBe(1);
    expect(w.buildings[5].units).toBeCloseTo(5, 6);
    // Savunan, öldürdüğü 5 saldıran için +50 alır. Köy kaybının −50'si önce işlenir ve puan 0'ın
    // altına inmez (K9.3); sonuç 50.
    expect(w.players[2].points).toBeCloseTo(50, 6);
  });

  it('boş binaya giren asker çoğalmıyor: saldırı ×2 ile 8 asker 8 olarak giriyor', () => {
    const forges = Array.from({ length: 4 }, (_, i) => b('forge', 1, 1, 0, 100 + i * 60, 100));
    const w = world([...forges, b('tower', 1, 1, 8, 100, 360), b('village', 1, 2, 0, 400, 360), b('tower', 1, 2, 20, 1270, 710)]);
    w.command({ kind: 'send', player: 1, from: [4], to: 5, percent: 100 });
    settle(w);
    expect(w.buildings[5]).toMatchObject({ owner: 1, units: 8 });
  });

  it('eşit güçte bina düşmüyor: 20 asker 20 askerli 1. seviye köyde 0 bırakıyor', () => {
    const w = world([b('tower', 1, 1, 20, 100, 360), b('village', 1, 0, 20, 400, 360), P2_CORNER]);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    settle(w);
    expect(w.buildings[1]).toMatchObject({ owner: 0, units: 0 });
  });

  it('20 asker 20 askerli 2. seviye köyü alamıyor: savunma ×1,1, içeride 1,8 kalıyor (ekranda 1)', () => {
    const w = world([b('tower', 1, 1, 20, 100, 360), b('village', 2, 0, 20, 400, 360), P2_CORNER]);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    settle(w);
    expect(w.buildings[1].owner).toBe(0);
    expect(w.buildings[1].units).toBeCloseTo(20 - 20 / 1.1, 5);
    expect(Math.floor(w.buildings[1].units)).toBe(1);
  });

  it('kendi binasına giden asker takviye oluyor, kapasiteyi aşabiliyor', () => {
    const w = world([b('tower', 1, 1, 30, 100, 360), b('village', 1, 1, 20, 400, 360), P2_CORNER]);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    settle(w);
    expect(w.buildings[1].units).toBe(50);
  });

  it('1 sn içinde tekrar el değiştiren bina bir daha seviye düşmüyor (zincirleme)', () => {
    // İki oyuncu eşit uzaklıktan aynı anda 3. seviye tarafsız köye saldırıyor. Uzaklık, el
    // değiştirmelerin hep 1 sn içinde art arda geldiği bir değer (bazı uzaklıklarda eşitlik bozucu
    // iki el değiştirme arasına 1 sn'den uzun boşluk düşürür; o zaman seviye kuralca yine düşer).
    const w = world(
      [b('tower', 1, 1, 40, 320, 360), b('village', 3, 0, 1, 640, 360), b('tower', 1, 2, 40, 960, 360)],
      true,
    );
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    w.command({ kind: 'send', player: 2, from: [2], to: 1, percent: 100 });
    let captures = 0;
    for (let i = 0; i < 400 && (w.rows.length || w.dispatches.length); i++) {
      w.step();
      captures += w.events.filter((e) => e.kind === 'capture' && e.building === 1).length;
    }
    expect(captures).toBeGreaterThan(1);
    expect(w.buildings[1].level).toBe(2); // yalnızca ilk ele geçirmede düştü
  });

  it('5. demirhane bonus vermiyor', () => {
    const forges = (n: number) => Array.from({ length: n }, (_, i) => b('forge', 1, 1, 0, 100 + i * 60, 100));
    const w4 = world([...forges(4), P2_CORNER]);
    const w5 = world([...forges(5), P2_CORNER]);
    const w1 = world([...forges(1), P2_CORNER]);
    expect(w1.attackMultiplier(1)).toBe(1.5);
    expect(w4.attackMultiplier(1)).toBe(2.0);
    expect(w5.forgeCount(1)).toBe(4);
    expect(w5.attackMultiplier(1)).toBe(2.0);
    expect(w5.defenseMultiplier(w5.buildings[0])).toBe(1.5);
  });

  it('dönüşmekte olan demirhane sayılmıyor', () => {
    const w = world([b('forge', 1, 1, 40, 100, 100), P2_CORNER]);
    expect(w.attackMultiplier(1)).toBe(1.5);
    w.command({ kind: 'convert', player: 1, building: 0, to: 'village' });
    expect(w.attackMultiplier(1)).toBe(1);
  });
});

describe('kule (K7)', () => {
  /** Kaynağın hemen yanındaki kule, ilk adımdan itibaren sürekli hedef bulur. */
  const towerMap = (towerOwner: number) => [
    b('village', 5, 1, 100, 100, 360),
    b('village', 1, 1, 0, 1180, 360),
    b('tower', 1, towerOwner, 0, 200, 330),
    ...(towerOwner === 2 ? [] : [P2_CORNER]),
  ];

  it('1. seviye kule saniyede 1.5 atış yapıyor, her atış 1 asker öldürüyor', () => {
    const w = world(towerMap(2), true);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    let shots = 0;
    steps(w, 100, (ev) => (shots += ev.filter((e) => e.kind === 'shot').length));
    expect(shots).toBe(7); // 5 sn × 1.5 = 7.5 → 7
    const killed = 100 - w.rows.reduce((s, r) => s + r.size, 0) - w.dispatches.reduce((s, d) => s + d.remaining, 0);
    expect(killed).toBe(7);
    expect(w.players[2].points).toBe(70); // öldürülen düşman başına +10
  });

  it('tarafsız kule herkese, sahipli kule yalnızca düşmana ateş ediyor', () => {
    const neutral = world(towerMap(0), true);
    const own = world(towerMap(1), true);
    for (const w of [neutral, own]) w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    let neutralShots = 0;
    let ownShots = 0;
    steps(neutral, 60, (ev) => (neutralShots += ev.filter((e) => e.kind === 'shot').length));
    steps(own, 60, (ev) => (ownShots += ev.filter((e) => e.kind === 'shot').length));
    expect(neutralShots).toBeGreaterThan(0);
    expect(ownShots).toBe(0);
  });
});

describe('moral (K9)', () => {
  it('kısmi güneş sayılmıyor', () => {
    const w = world([b('village', 1, 1, 0, 100, 100), P2_CORNER]);
    w.addPoints(1, 1499);
    expect(w.players[1].level).toBe(1);
    expect(w.defenseMultiplier(w.buildings[0])).toBe(1.25);
    w.addPoints(1, 1);
    expect(w.players[1].level).toBe(2);
    expect(w.defenseMultiplier(w.buildings[0])).toBe(1.5);
  });

  it('puan 0 ile 15 500 arasında kalıyor; kayıp seviyeyi düşürüyor', () => {
    const w = world([b('village', 1, 1, 0, 100, 100), P2_CORNER]);
    w.addPoints(1, -50);
    expect(w.players[1].points).toBe(0);
    w.addPoints(1, 99999);
    expect(w.players[1]).toMatchObject({ points: 15500, level: 5 });
    w.addPoints(1, -10);
    expect(w.players[1].level).toBe(4);
  });

  it('10 sn komut vermeyen 0 moralli oyuncu saniyede 10 puan kaybediyor; komut sayacı sıfırlıyor', () => {
    const w = world([b('village', 1, 1, 20, 100, 100), b('tower', 1, 1, 0, 300, 100), P2_CORNER]);
    w.addPoints(1, 400);
    steps(w, 200);
    expect(w.players[1].points).toBe(400);
    steps(w, 20);
    expect(w.players[1].points).toBeCloseTo(390, 9);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 25 });
    const after = w.players[1].points;
    steps(w, 100);
    expect(w.players[1].points).toBe(after);
  });
});

describe('maç sonu (K10)', () => {
  it('son binasını ve yoldaki askerini kaybeden oyuncu eleniyor', () => {
    const w = world([b('tower', 1, 1, 30, 100, 360), b('village', 1, 2, 5, 400, 360)]);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    for (let i = 0; i < 500 && !w.over; i++) w.step();
    expect(w.over).toBe(true);
    expect(w.winner).toBe(1);
    expect(w.players[2].alive).toBe(false);
    expect(w.command({ kind: 'upgrade', player: 1, building: 1 })).toEqual({ ok: false, error: 'game-over' });
  });

  it('ele geçirilen binanın süren işi ve çıkmamış gönderimleri iptal oluyor', () => {
    const w = world([b('tower', 1, 1, 60, 100, 360), b('village', 1, 2, 40, 300, 360), b('village', 1, 2, 0, 1200, 600)]);
    w.command({ kind: 'upgrade', player: 2, building: 1 }); // 35 kaldı
    w.command({ kind: 'send', player: 2, from: [1], to: 2, percent: 25 });
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    settle(w);
    expect(w.buildings[1].owner).toBe(1);
    expect(w.buildings[1].task).toBeNull();
  });
});

describe('çok oyunculu ve takımlar (K12)', () => {
  /** Dört köşede birer oyuncu; köşeler hiçbir yola değmez. */
  const corners = (p1: number, p2: number, p3: number, p4: number) => [
    b('village', 1, 1, p1, 20, 20),
    b('village', 1, 2, p2, 1260, 20),
    b('village', 1, 3, p3, 20, 700),
    b('village', 1, 4, p4, 1260, 700),
  ];
  const world4 = (buildings: MapBuilding[], teams?: number[], recordEvents = false) =>
    new World({ name: 'test4', width: 1280, height: 720, players: 4, buildings }, rules, { teams, recordEvents });

  it('takım verilmezse herkes herkese karşı', () => {
    const w = world4(corners(1, 1, 1, 1));
    expect(w.players.slice(1).map((p) => p.team)).toEqual([1, 2, 3, 4]);
    expect(w.teamGame).toBe(false);
    expect(w.isAlly(1, 2)).toBe(false);
    expect(w.isAlly(1, 1)).toBe(true);
    expect(w.isAlly(0, 0)).toBe(false);
  });

  it('müttefik binasına giden askerler takviye olur, bina sahibinde kalır', () => {
    const w = world4([...corners(0, 1, 1, 1), b('tower', 1, 1, 20, 100, 360), b('tower', 1, 3, 5, 400, 360)], [1, 2, 1, 2]);
    expect(w.teamGame).toBe(true);
    expect(w.command({ kind: 'send', player: 1, from: [4], to: 5, percent: 100 })).toEqual({ ok: true });
    settle(w);
    expect(w.buildings[5]).toMatchObject({ owner: 3, units: 25 });
    expect(w.players[1].points).toBe(0); // takviye puan vermez
  });

  it('kule müttefik sıralarına ateş etmez, düşman sıralarına eder', () => {
    // Oyuncu 2'nin 4. seviye kulesi (menzil 210) yolun yanında. Müttefiki 4'ün sırası sağ geçer,
    // düşmanı 1'in sırası vurulur.
    const make = () =>
      world4(
        [...corners(1, 1, 1, 1), b('tower', 1, 1, 8, 100, 360), b('tower', 1, 4, 8, 100, 600), b('tower', 4, 2, 0, 400, 300), b('village', 1, 0, 0, 700, 360)],
        [1, 2, 1, 2],
      );
    const ally = make();
    ally.command({ kind: 'send', player: 4, from: [5], to: 7, percent: 100 });
    settle(ally);
    expect(ally.buildings[7]).toMatchObject({ owner: 4, units: 8 });
    const enemy = make();
    enemy.command({ kind: 'send', player: 1, from: [4], to: 7, percent: 100 });
    settle(enemy);
    expect(enemy.buildings[7].owner).toBe(0);
  });

  it('herkes herkese karşı: biri elenince maç sürer, tek oyuncu kalınca biter', () => {
    const w = world4(corners(1, 1, 1, 1));
    w.buildings[1].owner = 1; // 2 binasını kaybetti
    w.step();
    expect(w.players[2].alive).toBe(false);
    expect(w.over).toBe(false);
    w.buildings[2].owner = 4;
    w.buildings[3].owner = 4;
    w.step();
    expect(w.over).toBe(false); // 1 ve 4 kaldı
    w.buildings[0].owner = 4;
    w.buildings[1].owner = 4;
    w.step();
    expect(w).toMatchObject({ over: true, winner: 4, winnerTeam: 4 });
    expect(w.hasWon(4)).toBe(true);
    expect(w.hasWon(1)).toBe(false);
  });

  it('takım maçı: bir takımın hepsi elenince biter; elenen takım arkadaşı da kazanır', () => {
    const w = world4(corners(1, 1, 1, 1), [1, 2, 1, 2], true);
    w.buildings[2].owner = 2; // 3 (takım 1) elendi
    w.step();
    expect(w.players[3].alive).toBe(false);
    expect(w.over).toBe(false); // takım 1'de 1 hâlâ var
    w.buildings[1].owner = 1;
    w.buildings[2].owner = 1;
    w.step();
    expect(w.over).toBe(false); // takım 2'de 4 hâlâ var
    w.buildings[3].owner = 1;
    w.step();
    expect(w).toMatchObject({ over: true, winner: 1, winnerTeam: 1 });
    expect(w.events).toContainEqual({ kind: 'gameOver', winner: 1, team: 1 });
    expect([1, 2, 3, 4].map((p) => w.hasWon(p))).toEqual([true, false, true, false]);
  });

  it('takım listesi ve oyuncu sayısı denetleniyor', () => {
    const bs = corners(1, 1, 1, 1);
    expect(() => world4(bs, [1, 2, 1])).toThrow(/4 oyuncu/);
    expect(() => world4(bs, [1, 1, 1, 1])).toThrow(/iki takım/);
    expect(() => world4(bs, [1, 2, 0, 2])).toThrow(/pozitif/);
    const five: MapData = { name: 'b5', width: 1280, height: 720, players: 5, buildings: [...bs, b('village', 1, 5, 1, 640, 700)] };
    expect(() => new World(five, rules)).toThrow(/2\.\.4/);
  });
});

describe('eşitlik bozucu (K1.5)', () => {
  const contest = (order: 'p1' | 'p2', seed: number) => {
    const map: MapData = {
      name: 'tie',
      width: 1280,
      height: 720,
      players: 2,
      buildings: [b('tower', 1, 1, 40, 340, 360), b('village', 3, 0, 20, 640, 360), b('tower', 1, 2, 40, 940, 360)],
    };
    const w = new World(map, rules, { seed });
    const c1 = { kind: 'send', player: 1, from: [0], to: 1, percent: 100 } as const;
    const c2 = { kind: 'send', player: 2, from: [2], to: 1, percent: 100 } as const;
    for (const c of order === 'p1' ? [c1, c2] : [c2, c1]) w.command(c);
    settle(w);
    return w;
  };

  it('aynı adımdaki komutların uygulanma sırası sonucu değiştirmez', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const a = contest('p1', seed);
      const c = contest('p2', seed);
      expect(c.buildings.map((x) => [x.owner, x.units, x.level])).toEqual(a.buildings.map((x) => [x.owner, x.units, x.level]));
      expect(c.players.map((p) => p.points)).toEqual(a.players.map((p) => p.points));
    }
  });

  it('aynı anda varışta bina tohuma göre iki tarafa da eşit sıklıkta kalır', () => {
    const owners = [0, 0, 0];
    for (let seed = 1; seed <= 200; seed++) owners[contest('p1', seed).buildings[1].owner]++;
    expect(owners[1] + owners[2]).toBeGreaterThan(150);
    expect(owners[1]).toBeGreaterThan(60);
    expect(owners[2]).toBeGreaterThan(60);
  });
});
