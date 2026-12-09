import { NEUTRAL, SEND_PERCENTS, type Command, type PlayerId, type SendPercent } from '../core/types.ts';
import type { Path, Route } from '../core/path.ts';
import type { Building, World } from '../core/world.ts';
import type { Bot, BotFactory } from './bot.ts';

/**
 * Faz 1'in basit, açgözlü botu: her düşünmede en fazla bir savunma, bir yükseltme ve bir
 * saldırı kararı verir. Asıl yapay zekâ Faz 3'te yazılacak; bu bot çekirdeği sınamak ve
 * bot-bot maç aracını beslemek için var.
 */
export interface SimpleBotConfig {
  readonly name: string;
  /** Gereken askerin üstüne konan güvenlik payı (1.2 = %20 fazla). */
  readonly margin: number;
  /** Köyleri en fazla bu seviyeye yükseltir (1 = hiç yükseltmez). */
  readonly upgradeTo: number;
  /** Yükseltme bedeli ödendikten sonra köyde kalması gereken asker. */
  readonly upgradeReserve: number;
  /** Düşman binasının hedef değeri çarpanı (tarafsız = 1). */
  readonly enemyBias: number;
  /** Maliyete piksel başına eklenen asker karşılığı (uzak hedeften kaçınma). */
  readonly distanceCost: number;
  /** Bir saldırıya katılan en fazla kaynak bina. */
  readonly maxSources: number;
  /** Saldırıda kaynaklardan gönderilen yüzde. */
  readonly sendPercent: SendPercent;
  /** Hedef puanına eklenen rastgele sapma (0.2 = ±%10). */
  readonly noise: number;
  /** Saldırı altındaki binaya takviye gönderir mi. */
  readonly defend: boolean;
}

export const PRESETS = {
  /** Erken ve sık saldırır, az yükseltir, düşman binalarını tercih eder. */
  saldirgan: {
    name: 'saldirgan',
    margin: 1.1,
    upgradeTo: 2,
    upgradeReserve: 15,
    enemyBias: 1.6,
    distanceCost: 0.03,
    maxSources: 3,
    sendPercent: 100,
    noise: 0.2,
    defend: false,
  },
  /** Köylerini büyütür, savunur, tarafsız binalarla genişler. */
  ekonomist: {
    name: 'ekonomist',
    margin: 1.3,
    upgradeTo: 4,
    upgradeReserve: 5,
    enemyBias: 0.8,
    distanceCost: 0.05,
    maxSources: 2,
    sendPercent: 75,
    noise: 0.2,
    defend: true,
  },
} as const satisfies Record<string, SimpleBotConfig>;

export type PresetName = keyof typeof PRESETS;

export function isPresetName(name: string): name is PresetName {
  return Object.hasOwn(PRESETS, name);
}

export const simpleBot =
  (config: SimpleBotConfig): BotFactory =>
  (random) =>
    new SimpleBot(config, random);

export class SimpleBot implements Bot {
  readonly name: string;
  private readonly config: SimpleBotConfig;
  private readonly random: () => number;

  constructor(config: SimpleBotConfig, random: () => number) {
    this.name = config.name;
    this.config = config;
    this.random = random;
  }

  think(world: World, me: PlayerId): Command[] {
    const mine = world.buildings.filter((b) => b.owner === me);
    if (mine.length === 0) return [];
    const plan = new Plan(world, me);
    const commands: Command[] = [];
    const push = (c: Command | null) => {
      if (c) commands.push(c);
    };
    if (this.config.defend) push(this.defend(world, me, mine, plan));
    push(this.upgrade(world, me, mine, plan));
    push(this.attack(world, me, mine, plan));
    return commands;
  }

  /** Tehdit altındaki kendi ya da müttefik binasına en yakın güvenli binadan takviye (K12.2). */
  private defend(world: World, me: PlayerId, mine: Building[], plan: Plan): Command | null {
    let worst: Building | null = null;
    for (const b of world.buildings) {
      if (!world.friendly(me, b.owner)) continue;
      if (plan.shortfall(b) > 0 && (!worst || plan.shortfall(b) > plan.shortfall(worst))) worst = b;
    }
    if (!worst) return null;
    const need = plan.shortfall(worst) * this.config.margin;
    const helpers = mine
      .filter((b) => b !== worst && plan.shortfall(b) <= 0)
      .sort((a, b) => dist2(a, worst) - dist2(b, worst) || a.id - b.id);
    for (const h of helpers) {
      const percent = SEND_PERCENTS.find((p) => sendAmount(plan.free[h.id], p) >= need);
      if (percent === undefined) continue;
      plan.free[h.id] -= sendAmount(plan.free[h.id], percent);
      return { kind: 'send', player: me, from: [h.id], to: worst.id, percent };
    }
    return null;
  }

  /** Bedeli ve yedeği karşılayan, tehdit altında olmayan en kalabalık köyü yükseltir. */
  private upgrade(world: World, me: PlayerId, mine: Building[], plan: Plan): Command | null {
    const table = world.rules.village;
    let best: Building | null = null;
    for (const b of mine) {
      if (b.type !== 'village' || b.task || plan.shortfall(b) > 0) continue;
      if (b.level >= Math.min(this.config.upgradeTo, table.maxUpgradeLevel)) continue;
      if (plan.free[b.id] < table.levels[b.level].upgradeCost + this.config.upgradeReserve) continue;
      if (!best || plan.free[b.id] > plan.free[best.id]) best = b;
    }
    if (!best) return null;
    plan.free[best.id] -= table.levels[best.level].upgradeCost;
    return { kind: 'upgrade', player: me, building: best.id };
  }

  /** En iyi değer/maliyet oranlı ve yeterli askerle alınabilecek hedefe saldırır. */
  private attack(world: World, me: PlayerId, mine: Building[], plan: Plan): Command | null {
    const cfg = this.config;
    const sources = mine.filter((b) => plan.shortfall(b) <= 0 && plan.free[b.id] >= 1);
    if (sources.length === 0) return null;
    const attack = world.attackMultiplier(me);
    const speed = world.speedPerTick(me);
    let best: { score: number; from: number[]; to: number } | null = null;

    for (const t of world.buildings) {
      if (world.friendly(me, t.owner)) continue; // kendi ve müttefik binasına saldırılmaz
      const near = [...sources].sort((a, b) => dist2(a, t) - dist2(b, t) || a.id - b.id);
      let defenders = t.units + plan.reinforcing(t);
      if (t.owner !== NEUTRAL && t.type === 'village') {
        // Yol boyunca üretilecek askerler.
        const ticks = world.path(near[0].id, t.id).length / speed;
        defenders += ticks / world.rules.village.levels[t.level - 1].productionTicks;
      }
      const need = (defenders * world.defenseMultiplier(t)) / attack;
      const from: number[] = [];
      let sent = plan.enRoute(t);
      let travel = 0;
      for (const s of near) {
        if (from.length >= cfg.maxSources || sent >= need * cfg.margin + 1) break;
        const route = world.route(s.id, t.id);
        const amount = sendAmount(plan.free[s.id], cfg.sendPercent);
        // Menzilinden geçilen kulelerin öldüreceği askerler gönderilenden düşülür; iki yol varsa
        // her yolun kaybı o yoldan gidecek pay kadar sayılır.
        sent += Math.max(0, amount - routeLosses(world, me, route, speed));
        travel += route.paths[0].length;
        from.push(s.id);
      }
      if (from.length === 0 || sent < need * cfg.margin + 1) continue;
      const cost = need + (travel / from.length) * cfg.distanceCost;
      const jitter = 1 + cfg.noise * (this.random() - 0.5);
      const score = (targetValue(world, me, t) * (t.owner === NEUTRAL ? 1 : cfg.enemyBias) * jitter) / Math.max(1, cost);
      if (!best || score > best.score) best = { score, from, to: t.id };
    }
    if (!best) return null;
    for (const id of best.from) plan.free[id] -= sendAmount(plan.free[id], cfg.sendPercent);
    return { kind: 'send', player: me, from: best.from, to: best.to, percent: cfg.sendPercent };
  }
}

/** Bir düşünme boyunca kullanılan özet: serbest asker, yoldaki dost ve düşman askerleri. */
class Plan {
  /** Binada henüz çıkmamış gönderimler düşüldükten sonra kalan asker (bina kimliğiyle). */
  readonly free: number[];
  private readonly me: PlayerId;
  /** Hedefe giden kendi askerlerimiz (yolda + çıkacak). */
  private readonly mineTo: number[];
  /** Binaya giden, bina sahibinin ve müttefiklerinin askerleri (takviye). */
  private readonly ownerTo: number[];
  /** Binaya giden düşman askerlerinin öldüreceği savunucu sayısı. */
  private readonly threatTo: number[];

  constructor(world: World, me: PlayerId) {
    this.me = me;
    const n = world.buildings.length;
    this.free = world.buildings.map((b) => b.units);
    this.mineTo = new Array<number>(n).fill(0);
    this.ownerTo = new Array<number>(n).fill(0);
    this.threatTo = new Array<number>(n).fill(0);
    const add = (owner: PlayerId, to: number, size: number) => {
      const b = world.buildings[to];
      if (owner === me) this.mineTo[to] += size;
      if (world.friendly(owner, b.owner)) this.ownerTo[to] += size; // sahibin ya da müttefikinin takviyesi
      else this.threatTo[to] += (size * world.attackMultiplier(owner)) / world.defenseMultiplier(b);
    };
    for (const d of world.dispatches) {
      if (d.owner === me) this.free[d.from] -= d.remaining;
      add(d.owner, d.to, d.remaining);
    }
    for (const r of world.rows) add(r.owner, r.to, r.size);
  }

  /** Bina, gelen düşman sıralarına dayanamazsa eksik asker sayısı; dayanırsa ≤ 0. */
  shortfall(b: Building): number {
    return this.threatTo[b.id] - (this.free[b.id] + this.ownerTo[b.id]);
  }

  /** Bizim bu hedefe zaten gönderdiğimiz askerler. */
  enRoute(t: Building): number {
    return this.mineTo[t.id];
  }

  /** Hedefe giden, hedefin sahibine ait takviyeler (bize ait değilse). */
  reinforcing(t: Building): number {
    return t.owner === this.me ? 0 : this.ownerTo[t.id];
  }
}

/** Gönderme kuralı (K5.1): aşağı yuvarla, en az 1. */
function sendAmount(units: number, percent: SendPercent): number {
  if (units < 1) return 0;
  return Math.max(1, Math.floor((units * percent) / 100));
}

function dist2(a: Building, b: Building): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Hedefin değeri: üretim, demirhane bonusu, kule. */
function targetValue(world: World, me: PlayerId, t: Building): number {
  switch (t.type) {
    case 'village':
      return 1 + 0.4 * t.level;
    case 'forge':
      return world.forgeCount(me) < world.rules.forge.bonus.length ? 1.8 : 0.5;
    case 'tower':
      return 1;
  }
}

function routeLosses(world: World, me: PlayerId, route: Route, speed: number): number {
  const main = towerLosses(world, me, route.paths[0], speed);
  if (route.paths.length === 1) return main;
  return route.share * main + (1 - route.share) * towerLosses(world, me, route.paths[1], speed);
}

/** Yol üzerinde bize ateş edecek kulelerin tahmini öldüreceği asker. */
function towerLosses(world: World, me: PlayerId, path: Path, speed: number): number {
  let losses = 0;
  for (const t of world.buildings) {
    if (t.type !== 'tower' || world.friendly(me, t.owner) || t.task?.kind === 'convert') continue;
    const lvl = world.rules.tower.levels[t.level - 1];
    const inRange = exposure(path, t.x, t.y, lvl.rangeSq);
    if (inRange > 0) losses += (inRange / speed) * lvl.shotsPerTick;
  }
  return losses;
}

/** Yolun, merkezi (cx, cy) ve yarıçapının karesi r2 olan dairenin içinde kalan uzunluğu. */
function exposure(path: Path, cx: number, cy: number, r2: number): number {
  const { points, cum } = path;
  let total = 0;
  for (let s = 0; s + 1 < cum.length; s++) {
    const len = cum[s + 1] - cum[s];
    if (len <= 0) continue;
    const ux = (points[2 * s + 2] - points[2 * s]) / len;
    const uy = (points[2 * s + 3] - points[2 * s + 1]) / len;
    const px = cx - points[2 * s];
    const py = cy - points[2 * s + 1];
    const along = px * ux + py * uy;
    const off2 = px * px + py * py - along * along;
    if (off2 >= r2) continue;
    const half = Math.sqrt(r2 - off2);
    const a = Math.max(0, along - half);
    const b = Math.min(len, along + half);
    if (b > a) total += b - a;
  }
  return total;
}
