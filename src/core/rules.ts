import balanceJson from './balance.json' with { type: 'json' };
import type { BuildingType } from './types.ts';

/** balance.json'ın şekli. Süreler saniye, mesafeler harita birimi. Kurallar: docs/kurallar.md */
export interface Balance {
  ticksPerSecond: number;
  unit: { speed: number; rowSize: number; rowSpacing: number };
  building: {
    radius: number;
    door: number;
    levelDropGraceSeconds: number;
    conversion: { cost: number; seconds: number };
  };
  village: {
    maxUpgradeLevel: number;
    levels: Array<{
      defense: number;
      capacity: number;
      productionSeconds: number;
      upgradeCost: number;
      upgradeSeconds: number;
    }>;
  };
  tower: {
    maxUpgradeLevel: number;
    baseRange: number;
    levels: Array<{
      defense: number;
      rangeMultiplier: number;
      shotsPerMinute: number;
      upgradeCost: number;
      upgradeSeconds: number;
    }>;
  };
  forge: { defense: number; bonus: Array<{ defense: number; attack: number }> };
  morale: {
    levels: Array<{
      threshold: number;
      defense: number;
      attack: number;
      speed: number;
      idleSeconds: number;
      idlePenaltyPerSecond: number;
    }>;
    points: {
      enemyKilled: number;
      ownUnitLost: number;
      captureNeutral: Record<BuildingType, number[]>;
      captureEnemy: Record<BuildingType, number[]>;
      buildingLost: Record<BuildingType, number[]>;
      levelReached: Record<BuildingType, number[]>;
    };
  };
}

export const DEFAULT_BALANCE: Balance = balanceJson;

/** Simülasyonun kullandığı biçim: tüm süreler adım (tick), hızlar adım başına. */
export interface Rules {
  readonly ticksPerSecond: number;
  /** Adım başına yürüyüş (moral çarpanından önce). */
  readonly speedPerTick: number;
  readonly rowSize: number;
  readonly rowSpacing: number;
  readonly radius: number;
  /** Kapı: yol binanın merkezine bu kadar yakında başlar ve biter (askerler binanın ortasından çıkıp girer). */
  readonly door: number;
  readonly levelDropGraceTicks: number;
  readonly conversionCost: number;
  readonly conversionTicks: number;
  readonly village: {
    readonly maxUpgradeLevel: number;
    readonly levels: ReadonlyArray<{
      readonly defense: number;
      readonly capacity: number;
      readonly productionTicks: number;
      readonly upgradeCost: number;
      readonly upgradeTicks: number;
    }>;
  };
  readonly tower: {
    readonly maxUpgradeLevel: number;
    readonly levels: ReadonlyArray<{
      readonly defense: number;
      readonly range: number;
      readonly rangeSq: number;
      readonly shotsPerTick: number;
      readonly upgradeCost: number;
      readonly upgradeTicks: number;
    }>;
  };
  readonly forge: {
    readonly defense: number;
    readonly bonus: ReadonlyArray<{ readonly defense: number; readonly attack: number }>;
  };
  readonly morale: {
    readonly levels: ReadonlyArray<{
      readonly threshold: number;
      readonly defense: number;
      readonly attack: number;
      readonly speed: number;
      readonly idleTicks: number;
      readonly idlePenaltyPerTick: number;
    }>;
    readonly maxPoints: number;
    readonly points: Balance['morale']['points'];
  };
}

/** Denge dosyasını doğrular ve adım birimine çevirir. Hatalı dosyada açıklamalı hata fırlatır. */
export function compileRules(b: Balance = DEFAULT_BALANCE): Rules {
  validateBalance(b);
  const tps = b.ticksPerSecond;
  const ticks = (seconds: number) => Math.round(seconds * tps);
  const moraleLevels = b.morale.levels.map((m) => ({
    threshold: m.threshold,
    defense: m.defense,
    attack: m.attack,
    speed: m.speed,
    idleTicks: ticks(m.idleSeconds),
    idlePenaltyPerTick: m.idlePenaltyPerSecond / tps,
  }));
  return {
    ticksPerSecond: tps,
    speedPerTick: b.unit.speed / tps,
    rowSize: b.unit.rowSize,
    rowSpacing: b.unit.rowSpacing,
    radius: b.building.radius,
    door: b.building.door,
    levelDropGraceTicks: ticks(b.building.levelDropGraceSeconds),
    conversionCost: b.building.conversion.cost,
    conversionTicks: ticks(b.building.conversion.seconds),
    village: {
      maxUpgradeLevel: b.village.maxUpgradeLevel,
      levels: b.village.levels.map((v) => ({
        defense: v.defense,
        capacity: v.capacity,
        productionTicks: ticks(v.productionSeconds),
        upgradeCost: v.upgradeCost,
        upgradeTicks: ticks(v.upgradeSeconds),
      })),
    },
    tower: {
      maxUpgradeLevel: b.tower.maxUpgradeLevel,
      levels: b.tower.levels.map((t) => {
        const range = b.tower.baseRange * t.rangeMultiplier;
        return {
          defense: t.defense,
          range,
          rangeSq: range * range,
          shotsPerTick: t.shotsPerMinute / 60 / tps,
          upgradeCost: t.upgradeCost,
          upgradeTicks: ticks(t.upgradeSeconds),
        };
      }),
    },
    forge: { defense: b.forge.defense, bonus: b.forge.bonus },
    morale: {
      levels: moraleLevels,
      maxPoints: moraleLevels[moraleLevels.length - 1].threshold,
      points: b.morale.points,
    },
  };
}

function validateBalance(b: Balance): void {
  const fail = (msg: string): never => {
    throw new Error(`balance.json hatalı: ${msg}`);
  };
  const positive = (v: number, name: string) => {
    if (!(Number.isFinite(v) && v > 0)) fail(`${name} pozitif sayı olmalı (${v})`);
  };
  positive(b.ticksPerSecond, 'ticksPerSecond');
  positive(b.unit.speed, 'unit.speed');
  positive(b.unit.rowSize, 'unit.rowSize');
  positive(b.unit.rowSpacing, 'unit.rowSpacing');
  positive(b.tower.baseRange, 'tower.baseRange');
  if (b.village.levels.length < b.village.maxUpgradeLevel) fail('village.levels maxUpgradeLevel kadar olmalı');
  if (b.tower.levels.length < b.tower.maxUpgradeLevel) fail('tower.levels maxUpgradeLevel kadar olmalı');
  b.village.levels.forEach((v, i) => {
    positive(v.defense, `village.levels[${i}].defense`);
    positive(v.capacity, `village.levels[${i}].capacity`);
    positive(v.productionSeconds, `village.levels[${i}].productionSeconds`);
  });
  b.tower.levels.forEach((t, i) => {
    positive(t.defense, `tower.levels[${i}].defense`);
    positive(t.shotsPerMinute, `tower.levels[${i}].shotsPerMinute`);
  });
  if (b.forge.bonus.length === 0) fail('forge.bonus boş olamaz');
  const m = b.morale.levels;
  if (m.length === 0 || m[0].threshold !== 0) fail('morale.levels[0].threshold 0 olmalı');
  for (let i = 1; i < m.length; i++) {
    if (m[i].threshold <= m[i - 1].threshold) fail('morale eşikleri artan olmalı');
  }
  const p = b.morale.points;
  const sizes: Record<BuildingType, number> = {
    village: b.village.levels.length,
    tower: b.tower.levels.length,
    forge: 1,
  };
  for (const table of ['captureNeutral', 'captureEnemy', 'buildingLost'] as const) {
    for (const type of ['village', 'tower', 'forge'] as const) {
      if (p[table][type].length !== sizes[type]) fail(`morale.points.${table}.${type} ${sizes[type]} değer olmalı`);
    }
  }
}
