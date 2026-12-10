import { describe, expect, it } from 'vitest';
import { mulberry32 } from './rng.ts';
import { compileRules, DEFAULT_BALANCE } from './rules.ts';
import type { BuildingType, MapBuilding, MapData } from './types.ts';
import { World } from './world.ts';

/**
 * Savaş ve moral hesaplarının ayrıntılı denetimi (docs/kurallar.md K6, K7, K8, K9).
 * Buradaki hesaplayıcı, çekirdeği kullanmadan doğrudan denge dosyasından (balance.json) yazıldı;
 * çekirdek her adımda onunla karşılaştırılır. İkisi aynı yanlışı ancak aynı kuralı yanlış
 * anlarsak yapar: kurallar kitabıyla karşılaştırın.
 */
const BAL = DEFAULT_BALANCE;
const rules = compileRules();
const MAX_POINTS = BAL.morale.levels[BAL.morale.levels.length - 1].threshold;
const TPS = BAL.ticksPerSecond;
const GRACE_TICKS = BAL.building.levelDropGraceSeconds * TPS;

// ---------------------------------------------------------------- bağımsız hesaplayıcı

/** Puandan tam güneş sayısı (K9.1, K9.2). */
function sunsOf(points: number): number {
  let level = 0;
  BAL.morale.levels.forEach((m, i) => {
    if (points >= m.threshold) level = i;
  });
  return level;
}
const clampPoints = (v: number) => Math.min(MAX_POINTS, Math.max(0, v));
/** Demirhane bonusu: 0 demirhane çarpansız, en çok tablo uzunluğu kadar sayılır (K8.1). */
function forgeOf(count: number): { attack: number; defense: number } {
  return count === 0 ? { attack: 1, defense: 1 } : BAL.forge.bonus[Math.min(count, BAL.forge.bonus.length) - 1];
}
function buildingDefense(type: BuildingType, level: number): number {
  if (type === 'village') return BAL.village.levels[level - 1].defense;
  if (type === 'tower') return BAL.tower.levels[level - 1].defense;
  return BAL.forge.defense;
}
/** a = moral saldırı × demirhane saldırı (K6.2). */
const attackOf = (points: number, forges: number) => BAL.morale.levels[sunsOf(points)].attack * forgeOf(forges).attack;
/** d = bina × moral savunma × demirhane savunma; tarafsızda yalnız bina (K6.2). */
const defenseOf = (type: BuildingType, level: number, owner: number, points: number, forges: number) =>
  owner === 0 ? buildingDefense(type, level) : buildingDefense(type, level) * (BAL.morale.levels[sunsOf(points)].defense * forgeOf(forges).defense);

// ---------------------------------------------------------------- yardımcılar

const b = (type: BuildingType, level: number, owner: number, units: number, x: number, y: number): MapBuilding => ({ type, level, owner, units, x, y });
const world = (buildings: MapBuilding[], players = 2) => {
  const map: MapData = { name: 'savas', width: 1280, height: 720, players, buildings };
  return new World(map, rules, { recordEvents: true });
};
const forgeCount = (w: World, player: number) => w.buildings.filter((x) => x.type === 'forge' && x.owner === player).length;

describe('çarpanlar (K6.2, K8, K9)', () => {
  it('her moral seviyesi × her demirhane sayısı: saldırı, savunma ve hız tablo çarpımı', () => {
    for (let forges = 0; forges <= 5; forges++) {
      const fs = Array.from({ length: forges }, (_, i) => b('forge', 1, 1, 0, 60 + i * 120, 680));
      for (let suns = 0; suns < BAL.morale.levels.length; suns++) {
        const w = world([b('village', 1, 1, 0, 100, 100), ...fs, b('village', 1, 2, 0, 1200, 100)]);
        w.addPoints(1, BAL.morale.levels[suns].threshold);
        expect(w.players[1].level).toBe(suns);
        const m = BAL.morale.levels[suns];
        const f = forgeOf(forges);
        expect(w.attackMultiplier(1)).toBe(m.attack * f.attack);
        expect(w.playerDefense(1)).toBe(m.defense * f.defense);
        expect(w.speedPerTick(1)).toBe((BAL.unit.speed / TPS) * m.speed);
      }
    }
  });

  it('her bina türü ve seviyesi: tarafsızda yalnız bina savunması, sahiplide çarpımı', () => {
    const types: Array<[BuildingType, number]> = [
      ['village', BAL.village.levels.length],
      ['tower', BAL.tower.levels.length],
      ['forge', 1],
    ];
    for (const [type, levels] of types) {
      for (let level = 1; level <= levels; level++) {
        const w = world([b(type, level, 0, 0, 640, 360), b(type, level, 2, 0, 900, 360), b('forge', 1, 2, 0, 900, 600), b('village', 1, 1, 0, 100, 100)]);
        w.addPoints(2, 3500); // 3 güneş
        expect(w.defenseMultiplier(w.buildings[0])).toBe(buildingDefense(type, level));
        expect(w.defenseMultiplier(w.buildings[1])).toBe(defenseOf(type, level, 2, 3500, forgeCount(w, 2)));
      }
    }
  });

  it('eşikte güneş dolar, bir puan eksikte dolmaz', () => {
    const w = world([b('village', 1, 1, 0, 100, 100), b('village', 1, 2, 0, 1200, 100)]);
    for (let suns = 1; suns < BAL.morale.levels.length; suns++) {
      const t = BAL.morale.levels[suns].threshold;
      w.addPoints(1, t - 1 - w.players[1].points);
      expect(w.players[1].level).toBe(suns - 1);
      w.addPoints(1, 1);
      expect(w.players[1].level).toBe(suns);
    }
  });
});

describe('savaş: bağımsız hesaplayıcıyla karşılaştırma (K6, K7, K9)', () => {
  /**
   * Rastgele savaşlar: hedef türü, seviyesi, sahibi, içindeki asker; iki tarafın morali ve
   * demirhane sayısı; gönderilen asker ve uzaklık. Her adımda hedefin askeri, sahibi, seviyesi
   * ve iki oyuncunun puanı hesaplayıcıyla aynı olmalı. Hedef kuleyse saldıranlara ateş eder.
   */
  it('600 rastgele savaşta her adım hesaplayıcıyla aynı; gönderilen = ölen + içeri giren', () => {
    const rand = mulberry32(20261210);
    const seen = { captures: 0, held: 0, reinforce: 0, towerShots: 0, ties: 0, produced: 0 };
    for (let n = 0; n < 600; n++) {
      const type = (['village', 'tower', 'forge'] as const)[Math.floor(rand() * 3)];
      const maxLevel = type === 'village' ? BAL.village.levels.length : type === 'tower' ? BAL.tower.levels.length : 1;
      const level = 1 + Math.floor(rand() * maxLevel);
      // Oyuncunun köyü yolda üretir; hesaplayıcı üretimi bilmez. Köy hedef hep tarafsız.
      const owner = type === 'village' || rand() < 0.5 ? 0 : 2;
      // Bazen tam eşitlik: hedefteki asker, gönderilenin gücüne eşit olsun diye ayarlanır (aşağıda).
      let units = Math.round(rand() * 60 * 4) / 4;
      const f1 = Math.floor(rand() * 6);
      const f2 = Math.floor(rand() * 6);
      const pts1 = Math.floor(rand() * 16000);
      const pts2 = Math.floor(rand() * 16000);
      const dist = 120 + Math.floor(rand() * 160);
      const tie = rand() < 0.12;
      // Eşitlik denemesinde tek sıra (en çok 8): gücü tam eşit ayarlanabilsin.
      const sent = tie ? 1 + Math.floor(rand() * 8) : 1 + Math.floor(rand() * 60);
      const forges = [
        ...Array.from({ length: f1 }, (_, i) => b('forge', 1, 1, 0, 60 + i * 110, 680)),
        ...Array.from({ length: f2 }, (_, i) => b('forge', 1, 2, 0, 700 + i * 110, 680)),
      ];
      const w = world([b('tower', 1, 1, sent, 100, 360), b(type, level, owner, 0, 100 + dist, 360), b('tower', 1, 2, 0, 1240, 50), ...forges]);
      w.addPoints(1, pts1);
      w.addPoints(2, pts2);
      const T = w.buildings[1];
      if (tie) {
        // Tek sıra, tam eşit güç: bina düşmemeli, içeride 0 kalmalı (K6.3).
        units = (sent * attackOf(pts1, f1)) / defenseOf(type, level, owner, pts2, f2);
      }
      T.units = units;
      expect(w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 })).toEqual({ ok: true });

      let arrivedTotal = 0;
      let deadTotal = 0;
      let produced = 0;
      let prodTicks = 0;
      let lastCapture = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < 400 && (w.rows.length > 0 || w.dispatches.length > 0); i++) {
        // Adımdan önceki durum.
        let tUnits = T.units;
        let tOwner = T.owner;
        let tLevel = T.level;
        const p = [0, w.players[1].points, w.players[2].points];
        const idle = [0, w.players[1].idleTicks, w.players[2].idleTicks];
        // Oyuncu 1'in nüfusu ve tavanı (K3.3): binalardaki + yoldaki; köylerinin kapasitesi.
        const pop = w.buildings.filter((x) => x.owner === 1).reduce((s, x) => s + x.units, 0) + w.rows.reduce((s, r) => s + r.size, 0);
        const cap = w.buildings.filter((x) => x.owner === 1 && x.type === 'village').reduce((s, x) => s + BAL.village.levels[x.level - 1].capacity, 0);
        w.step();
        const tick = w.tick;
        // Üretim adımın başında, varıştan önce (K1.3). Ele geçirilen köy oyuncu 1'in tek köyüdür.
        if (tOwner === 1 && type === 'village') {
          const lv = BAL.village.levels[tLevel - 1];
          const need = lv.productionSeconds * TPS;
          if (prodTicks < need) prodTicks++;
          if (prodTicks >= need && tUnits < lv.capacity && pop < cap) {
            tUnits += 1;
            produced++;
            prodTicks = 0;
          }
        }
        for (const e of w.events) {
          if (e.kind === 'shot') {
            // Kule atışı: kulenin sahibine +10, vurulan sıranın sahibine (hep 1) −10 (K9.4).
            const tower = w.buildings[e.tower];
            if (tower.owner !== 0) p[tower.owner] = clampPoints(p[tower.owner] + 10);
            p[1] = clampPoints(p[1] - 10);
            seen.towerShots++;
            continue;
          }
          if (e.kind !== 'arrive' || e.building !== 1) continue;
          const size = e.size;
          arrivedTotal += size;
          if (tOwner === 1) {
            tUnits += size; // takviye
            seen.reinforce++;
            continue;
          }
          // Demirhane sayıları o anki sahiplere göre (hedef demirhaneyse el değiştirebilir).
          const count = (player: number) =>
            w.buildings.filter((x) => x.id !== 1 && x.type === 'forge' && x.owner === player).length + (type === 'forge' && tOwner === player ? 1 : 0);
          const a = attackOf(p[1], count(1));
          const d = defenseOf(type, tLevel, tOwner, p[tOwner], count(tOwner));
          const need = (tUnits * d) / a;
          // Eşitlik 1e-6 payla (K6.3): kesirli kayıplar toplanınca 21'e 21 tam eşit çıkmayabilir.
          if (size - need > 1e-6) {
            const survivors = size - need;
            const dead = size - survivors;
            const table = tOwner === 0 ? BAL.morale.points.captureNeutral : BAL.morale.points.captureEnemy;
            p[1] = clampPoints(p[1] + table[type][tLevel - 1]);
            if (tOwner !== 0) p[tOwner] = clampPoints(p[tOwner] + BAL.morale.points.buildingLost[type][tLevel - 1]);
            if (type !== 'forge' && tick - lastCapture > GRACE_TICKS) tLevel = Math.max(1, tLevel - 1);
            lastCapture = tick;
            if (tOwner !== 0) p[tOwner] = clampPoints(p[tOwner] + 10 * dead);
            p[1] = clampPoints(p[1] - 10 * dead);
            tOwner = 1;
            tUnits = survivors;
            prodTicks = 0; // K3.5
            deadTotal += dead;
            seen.captures++;
          } else {
            tUnits = Math.max(0, tUnits - (size * a) / d);
            if (tOwner !== 0) p[tOwner] = clampPoints(p[tOwner] + 10 * size);
            p[1] = clampPoints(p[1] - 10 * size);
            deadTotal += size;
            seen.held++;
            if (Math.abs(size - need) <= 1e-6) seen.ties++;
          }
        }
        // Hareketsizlik cezası (K9.5): o anki güneşin süresi ve oranı.
        for (const id of [1, 2]) {
          const m = BAL.morale.levels[sunsOf(p[id])];
          if (idle[id] + 1 > m.idleSeconds * TPS) p[id] = clampPoints(p[id] - m.idlePenaltyPerSecond / TPS);
        }
        const ctx = `savaş ${n}, adım ${tick}`;
        expect(T.owner, ctx).toBe(tOwner);
        expect(T.level, ctx).toBe(tLevel);
        expect(T.units, ctx).toBeCloseTo(tUnits, 4);
        expect(w.players[1].points, ctx).toBeCloseTo(p[1], 3);
        expect(w.players[2].points, ctx).toBeCloseTo(p[2], 3);
        expect(T.units, ctx).toBeGreaterThanOrEqual(0);
      }
      expect(w.rows.length + w.dispatches.length).toBe(0);
      seen.produced += produced;
      // Korunum: yola çıkan = kulede ölen + varan; varan = savaşta ölen + içeride kalan saldıran.
      const shotsAtUs = sent - arrivedTotal;
      expect(shotsAtUs).toBeGreaterThanOrEqual(0);
      if (T.owner === 1) expect(arrivedTotal - deadTotal + produced).toBeCloseTo(T.units, 4);
      else expect(deadTotal).toBeCloseTo(arrivedTotal, 6);
    }
    // Her durum gerçekten denendi.
    expect(seen.captures).toBeGreaterThan(100);
    expect(seen.held).toBeGreaterThan(100);
    expect(seen.reinforce).toBeGreaterThan(50);
    expect(seen.towerShots).toBeGreaterThan(100);
    expect(seen.ties).toBeGreaterThan(10);
    expect(seen.produced).toBeGreaterThan(5);
  });

  it('almak için gereken asker: savunan × d / a\'dan fazlası', () => {
    // 1. seviye tarafsız köy, d = 1, a = 1: 8 askere 7 alamaz (1 kalır), 8 eşit (0 kalır), 9 alır (1 girer).
    for (const [sent, owner, left] of [
      [7, 0, 1],
      [8, 0, 0],
      [9, 1, 1],
    ] as const) {
      const w = world([b('tower', 1, 1, sent, 100, 360), b('forge', 1, 0, 8, 300, 360), b('village', 1, 2, 0, 1240, 50)]);
      w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
      for (let i = 0; i < 300 && (w.rows.length || w.dispatches.length); i++) w.step();
      expect(w.buildings[1]).toMatchObject({ owner, units: left });
    }
  });

  it('kesirli kayıplar toplanınca tam eşitlik (21 asker, 15 × 1,4) kuleyi düşürmez', () => {
    // 4 + 7 + 7 + 3 asker sırayla varır: her sıra 1,4'e bölünmüş kayıp verir; toplam tam 21.
    const w = world([b('tower', 1, 1, 0, 100, 360), b('tower', 1, 0, 15, 330, 360), b('village', 1, 2, 0, 1240, 50)]);
    for (const size of [4, 7, 7, 3]) {
      w.buildings[0].units = size;
      w.buildings[0].owner = 1;
      // Kule menzilinde değil: doğrudan varış (sıra kurmadan) çekirdeğin varış kuralını dener.
      (w as unknown as { arrive(r: { id: number; to: number; owner: number; size: number }): void }).arrive({ id: 0, to: 1, owner: 1, size });
    }
    expect(w.buildings[1]).toMatchObject({ owner: 0, units: 0 });
  });

  it('kule ×1,4: 15 askerli tarafsız kuleye 21 asker yetmez, 22 yeter', () => {
    // Kule menzili dışından değil, kulenin kendisine saldırı: kule yoldaki askere de ateş eder.
    // Atışları saymak için olaylar toplanır; gereken = 15 × 1,4 = 21 asker kuleye ulaşmalı.
    for (const extra of [0, 1]) {
      const w = world([b('tower', 1, 1, 0, 100, 360), b('tower', 1, 0, 15, 330, 360), b('village', 1, 2, 0, 1240, 50)]);
      let shots = 0;
      // Önce kaç asker vurulacağını ölçmek yerine, kuleye ulaşacak sayıyı doğrudan ayarla: atış
      // sayısı kadar fazladan asker gönder.
      const probe = world([b('tower', 1, 1, 40, 100, 360), b('tower', 1, 0, 15, 330, 360), b('village', 1, 2, 0, 1240, 50)]);
      probe.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
      for (let i = 0; i < 300 && (probe.rows.length || probe.dispatches.length); i++) {
        probe.step();
        for (const e of probe.events) if (e.kind === 'arrive' && e.building === 1) shots = 0;
      }
      // Gönderim ilk 3 sıra boyunca ateş altında; varan = gönderilen − atış. Asıl denemede
      // atışları olaylardan sayıp sonucu buna göre denetle.
      w.buildings[0].units = 21 + extra + 6;
      w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
      let arrived = 0;
      for (let i = 0; i < 300 && (w.rows.length || w.dispatches.length); i++) {
        w.step();
        for (const e of w.events) {
          if (e.kind === 'shot') shots++;
          if (e.kind === 'arrive' && e.building === 1) arrived += e.size;
        }
      }
      expect(arrived + shots).toBe(27 + extra);
      // Kule düşer mi: varan > 21 ise (K6.3; tam 21 eşitlik: kule tarafsız kalır, içi boşalır).
      expect(w.buildings[1].owner).toBe(arrived > 21 ? 1 : 0);
      if (arrived > 21) expect(w.buildings[1].units).toBeCloseTo(arrived - 21, 5);
      else expect(w.buildings[1].units).toBeCloseTo(15 - arrived / 1.4, 5);
    }
  });
});

describe('moral puanları (K9.4)', () => {
  const kinds: Array<[BuildingType, number]> = [
    ['village', BAL.village.levels.length],
    ['tower', BAL.tower.levels.length],
    ['forge', 1],
  ];

  it('boş binayı almak: tablodaki puan; rakibin kaybı tablodaki kadar', () => {
    for (const [type, levels] of kinds) {
      for (let level = 1; level <= levels; level++) {
        for (const owner of [0, 2]) {
          // Boş bina: ölen yok, yalnızca ele geçirme puanları. Rakibin puanı kayıp görünsün diye yüksek.
          // Oyuncu 2'nin uzaktaki kulesi nüfusunu tavanda tutar: hedef köyse yolda üretmez (K3.3).
          // Hedef kuleyse yoldaki askere ateş eder: oyuncu 1 0 puanla başlar, kayıp puanı 0'da
          // kesilir; atışlar rakibe +10 getirir.
          const sent = 12;
          const w = world([b('tower', 1, 1, sent, 100, 360), b(type, level, owner, 0, 250, 360), b('tower', 1, 2, 200, 1240, 50)]);
          w.addPoints(2, 3000);
          w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
          let shots = 0;
          for (let i = 0; i < 200 && (w.rows.length || w.dispatches.length); i++) {
            w.step();
            shots += w.events.filter((e) => e.kind === 'shot').length;
          }
          const ctx = `${type} ${level} ${owner}`;
          const gain = (owner === 0 ? BAL.morale.points.captureNeutral : BAL.morale.points.captureEnemy)[type][level - 1];
          expect(shots, ctx).toBeLessThan(sent);
          expect(w.buildings[1].owner, ctx).toBe(1);
          expect(w.buildings[1].units, ctx).toBe(sent - shots);
          expect(w.players[1].points, ctx).toBe(gain);
          const towerKills = owner === 2 ? 10 * shots : 0;
          expect(w.players[2].points, ctx).toBe(3000 + towerKills + (owner === 2 ? BAL.morale.points.buildingLost[type][level - 1] : 0));
          // Seviye düşmesi (K6.4): köy ve kule bir düşer, en az 1; demirhane düşmez.
          expect(w.buildings[1].level).toBe(type === 'forge' ? 1 : Math.max(1, level - 1));
        }
      }
    }
  });

  it('yükseltme ve dönüşüm bitince ulaşılan seviyenin puanı', () => {
    // Köy: dönüşüm (Sv1) 50, Sv2 100, Sv3 150, Sv4 200. Kule: 100, 200, 300, 400. Demirhane 0.
    const w = world([b('village', 1, 1, 500, 100, 100), b('tower', 1, 1, 500, 100, 300), b('village', 1, 1, 100, 100, 500), b('forge', 1, 1, 400, 300, 500), b('village', 1, 2, 0, 1240, 50)]);
    // Oyuncu 1 her 5 sn'de bir asker gönderir: hareketsizlik cezası işlemesin (K9.5).
    const run = (cmd: Parameters<World['command']>[0], ticks: number) => {
      expect(w.command(cmd)).toEqual({ ok: true });
      const before = w.players[1].points;
      for (let i = 1; i <= ticks; i++) {
        if (i % 100 === 0) expect(w.command({ kind: 'send', player: 1, from: [0], to: 2, percent: 25 })).toEqual({ ok: true });
        w.step();
      }
      return w.players[1].points - before;
    };
    const lv = BAL.morale.points.levelReached;
    for (let level = 2; level <= BAL.village.maxUpgradeLevel; level++) {
      expect(run({ kind: 'upgrade', player: 1, building: 0 }, BAL.village.levels[level - 1].upgradeSeconds * TPS)).toBe(lv.village[level - 1]);
    }
    for (let level = 2; level <= BAL.tower.maxUpgradeLevel; level++) {
      expect(run({ kind: 'upgrade', player: 1, building: 1 }, BAL.tower.levels[level - 1].upgradeSeconds * TPS)).toBe(lv.tower[level - 1]);
    }
    const convert = BAL.building.conversion.seconds * TPS;
    expect(run({ kind: 'convert', player: 1, building: 2, to: 'tower' }, convert)).toBe(lv.tower[0]);
    expect(run({ kind: 'convert', player: 1, building: 3, to: 'village' }, convert)).toBe(lv.village[0]);
    expect(run({ kind: 'convert', player: 1, building: 2, to: 'forge' }, convert)).toBe(lv.forge[0]);
  });

  it('savunan öldürdüğü saldıran başına +10 alır, saldıran −10; tarafsız puan almaz', () => {
    // 20 asker, 30 askerli 1. seviye rakip kulesine (d = 1,4): hepsi ölür, kule 20 / 1,4 kaybeder.
    const w = world([b('tower', 1, 1, 20, 100, 360), b('forge', 1, 2, 30, 300, 360), b('village', 1, 2, 0, 1240, 50)]);
    w.addPoints(1, 1000);
    w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 100 });
    for (let i = 0; i < 300 && (w.rows.length || w.dispatches.length); i++) w.step();
    expect(w.players[2].points).toBe(200);
    expect(w.players[1].points).toBe(800);
    // a = 1 güneş saldırısı 1,05; d = demirhane 1,0 × rakibin 1 demirhanesi 1,25.
    expect(w.buildings[1].units).toBeCloseTo(30 - (20 * 1.05) / 1.25, 5);
  });
});

describe('hareketsizlik cezası (K9.5)', () => {
  /** Hesaplayıcı: her adımda sayaç artar; o anki güneşin süresini aşınca o güneşin oranıyla düşer. */
  function idleOracle(points: number, ticks: number): number {
    let p = points;
    for (let idle = 1; idle <= ticks; idle++) {
      const m = BAL.morale.levels[sunsOf(p)];
      if (idle > m.idleSeconds * TPS) p = clampPoints(p - m.idlePenaltyPerSecond / TPS);
    }
    return p;
  }

  it('her güneş seviyesinden başlayınca 30 sn boyunca hesaplayıcıyla aynı', () => {
    const starts = [0, 120, 499, 500, 700, 1499, 1500, 2600, 3500, 5000, 7500, 9000, 15499, 15500];
    for (const start of starts) {
      const w = world([b('village', 1, 1, 0, 100, 100), b('village', 1, 2, 0, 1240, 50)]);
      w.addPoints(1, start);
      for (let t = 1; t <= 30 * TPS; t++) {
        w.step();
        if (t % 20 === 0 || t === 30 * TPS) expect(w.players[1].points, `başlangıç ${start}, adım ${t}`).toBeCloseTo(idleOracle(start, t), 6);
      }
    }
  });

  it('geçerli komut sayacı sıfırlar; reddedilen komut sıfırlamaz', () => {
    const w = world([b('village', 1, 1, 20, 100, 100), b('village', 1, 1, 0, 300, 100), b('village', 1, 2, 0, 1240, 50)]);
    w.addPoints(1, 400);
    for (let i = 0; i < 199; i++) w.step();
    expect(w.command({ kind: 'upgrade', player: 1, building: 1 })).toEqual({ ok: false, error: 'not-enough-units' });
    w.step();
    w.step(); // 201. adım: ceza başladı (reddedilen komut saymadı)
    expect(w.players[1].points).toBeCloseTo(399.5, 9);
    expect(w.command({ kind: 'send', player: 1, from: [0], to: 1, percent: 25 })).toEqual({ ok: true });
    for (let i = 0; i < 200; i++) w.step();
    expect(w.players[1].points).toBeCloseTo(399.5, 9);
  });
});
