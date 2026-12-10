import { buildRoute, samplePath, type Path, type PathSample, type Route } from './path.ts';
import { compileRules, type Rules } from './rules.ts';
import {
  MAX_PLAYERS,
  NEUTRAL,
  SEND_PERCENTS,
  type BuildingType,
  type Command,
  type CommandResult,
  type GameEvent,
  type MapData,
  type PlayerId,
} from './types.ts';

/**
 * BigWars çekirdek simülasyonu. Saf TypeScript: ekran, zamanlayıcı ve rastgelelik yok.
 * Her `step()` bir adımdır (1/20 sn). Kurallar ve numaraları: docs/kurallar.md
 */

export type Task =
  | { readonly kind: 'upgrade'; readonly endTick: number }
  | { readonly kind: 'convert'; readonly to: BuildingType; readonly endTick: number };

export interface Building {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  type: BuildingType;
  level: number;
  owner: PlayerId;
  /** İçerideki asker; savaştan sonra ondalıklı olabilir (K2.2). */
  units: number;
  /** Üretim sayacı (adım). */
  prodTicks: number;
  task: Task | null;
  /** Son el değiştirme adımı (K6.4). */
  lastCaptureTick: number;
  /** Kule atış hakkı birikimi, 0..1 (K7.4). */
  shotCharge: number;
}

/** Bir binadan bir hedefe süren gönderim; sıraları zamanla çıkarır (K5.2–K5.4). */
export interface Dispatch {
  readonly owner: PlayerId;
  readonly from: number;
  readonly to: number;
  remaining: number;
  /** Önceki sıranın yürüdüğü mesafe; rowSpacing'e ulaşınca yeni sıra çıkar. */
  gap: number;
  /** İki yollu gönderimde sıradaki askerleri iki yana paylaştıran birikim (K5.5); 0,5'ten başlar. */
  split: number;
}

/** Yoldaki bir sıra (en fazla 8 asker). */
export interface Row {
  readonly id: number;
  readonly owner: PlayerId;
  readonly from: number;
  readonly to: number;
  readonly path: Path;
  size: number;
  /**
   * Bölünmüş sıranın parçasıysa (K5.5): sıradaki yeri (soldan, 0'dan) ve bütün sıranın boyu.
   * Bölünmemiş sırada `slots` 0'dır. Yalnızca çizim için; kurallara etkisi yok.
   */
  readonly slot: number;
  readonly slots: number;
  dist: number;
  /** Varış adımında, adımın ne kadar önce vardığı (eşit adımda önce varan önce girer, K1.5). */
  early: number;
  /** Yoldaki parça (samplePath ipucu) ve konum; her adımda güncellenir. */
  seg: number;
  x: number;
  y: number;
}

export interface Player {
  readonly id: PlayerId;
  /** Takım (K12). Herkes herkese karşı maçta her oyuncunun takımı kendi kimliğidir. */
  readonly team: number;
  /** Moral puanı (K9.1). */
  points: number;
  /** Tam güneş sayısı; çarpanlar yalnızca buradan gelir (K9.2). */
  level: number;
  idleTicks: number;
  alive: boolean;
}

export interface WorldOptions {
  /** Olayları `events` dizisine topla (ekran ve testler için). Bot maçlarında kapalı tutulur. */
  recordEvents?: boolean;
  /**
   * Oyuncuların takımları, sırayla 1., 2., ... oyuncu (K12). Verilmezse herkes herkese karşı.
   * Örnek: 4 oyunculu haritada [1, 2, 1, 2] → 1. ve 3. oyuncu bir takım, 2. ve 4. öbür takım.
   */
  teams?: readonly number[];
  /**
   * Maçın tohumu (32 bit). Kurallarda rastgelelik yok; yalnızca tam eşitliklerde (aynı anda
   * varış, kuleye eşit uzaklık) kimin önce geleceğini her maçta farklı ve adil seçer (K1.5).
   * Ağ oyununda iki taraf aynı tohumu kullanır.
   */
  seed?: number;
}

/** 32 bitlik karıştırıcı (murmur3 fmix32): eşitlik bozucu için, yalnızca tam sayı işlemleri. */
function mix(v: number): number {
  let h = v | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Ondalık birikme artıklarını keser (ör. 7.9999999 → 8); belirlenimci kalır. */
const snap = (v: number) => Math.round(v * 1e6) / 1e6;

/** Yolun başka bir binanın kenarından en az bu kadar uzak geçmesi (K5.5). */
const PATH_MARGIN = 35;
/** İkiye ayrılan sıranın parçaları ise binanın kenarından bu kadar uzak geçer (K5.5). */
const SPLIT_MARGIN = 12;
const SAMPLE: PathSample = { x: 0, y: 0, dx: 0, dy: 0 };

export class World {
  readonly rules: Rules;
  readonly map: MapData;
  readonly buildings: Building[];
  /** İndeks = oyuncu kimliği; 0 tarafsızdır ve kullanılmaz. */
  readonly players: Player[];
  dispatches: Dispatch[] = [];
  rows: Row[] = [];
  /** Tamamlanan adım sayısı. */
  tick = 0;
  over = false;
  /**
   * Kazanan oyuncu. Takım maçında kazanan takımın en küçük kimlikli oyuncusu; takım için
   * `winnerTeam`'e, bir oyuncunun kazanıp kazanmadığı için `hasWon`'a bakılır.
   */
  winner: PlayerId | null = null;
  /** Kazanan takım (K12.5); berabere ya da sürüyorsa null. */
  winnerTeam: number | null = null;
  /** Uygulanan komutlar, adım numarasıyla (K1.4). */
  readonly log: Array<{ tick: number; command: Command }> = [];
  /** Son adımın olayları (recordEvents açıksa). */
  events: GameEvent[] = [];

  private readonly recordEvents: boolean;
  /** Maçın tohumu: yalnızca eşitlik bozucuda kullanılır (K1.5). */
  private readonly seed: number;
  /** moveRows'un bu adımda varan sıraları (her adım yeniden kullanılır). */
  private readonly arrived: Row[] = [];
  private readonly routes: Array<Route | undefined>;
  private nextRowId = 1;

  constructor(map: MapData, rules: Rules = compileRules(), options: WorldOptions = {}) {
    validateMap(map, rules);
    this.map = map;
    this.rules = rules;
    this.recordEvents = options.recordEvents ?? false;
    this.seed = (options.seed ?? 0) >>> 0;
    this.buildings = map.buildings.map((b, id) => ({
      id,
      x: b.x,
      y: b.y,
      type: b.type,
      level: b.level,
      owner: b.owner,
      units: b.units,
      prodTicks: 0,
      task: null,
      lastCaptureTick: Number.NEGATIVE_INFINITY,
      shotCharge: 0,
    }));
    const teams = options.teams ?? Array.from({ length: map.players }, (_, i) => i + 1);
    validateTeams(teams, map.players);
    this.players = [];
    for (let id = 0; id <= map.players; id++) {
      const team = id === NEUTRAL ? 0 : teams[id - 1];
      this.players.push({ id, team, points: 0, level: 0, idleTicks: 0, alive: id !== NEUTRAL });
    }
    this.routes = new Array(this.buildings.length * this.buildings.length);
  }

  // ---------------------------------------------------------------- komutlar

  /** Komutu doğrular ve hemen uygular (iki adım arasında, K1.4). */
  command(cmd: Command): CommandResult {
    const result = this.apply(cmd);
    if (result.ok) {
      this.players[cmd.player].idleTicks = 0; // K9.5
      this.log.push({ tick: this.tick, command: cmd });
    }
    return result;
  }

  private apply(cmd: Command): CommandResult {
    if (this.over) return fail('game-over');
    const player = this.players[cmd.player];
    if (cmd.player === NEUTRAL || !player || !player.alive) return fail('unknown-player');
    switch (cmd.kind) {
      case 'send':
        return this.applySend(cmd.player, cmd.from, cmd.to, cmd.percent);
      case 'upgrade':
        return this.applyUpgrade(cmd.player, cmd.building);
      case 'convert':
        return this.applyConvert(cmd.player, cmd.building, cmd.to);
    }
  }

  private applySend(player: PlayerId, from: readonly number[], to: number, percent: number): CommandResult {
    if (!(SEND_PERCENTS as readonly number[]).includes(percent)) return fail('bad-percent');
    if (!this.buildings[to] || from.length === 0) return fail('unknown-building');
    const sources = [...new Set(from)];
    for (const id of sources) {
      const b = this.buildings[id];
      if (!b) return fail('unknown-building');
      if (b.owner !== player) return fail('not-owner');
      if (id === to) return fail('same-building');
    }
    let created = 0;
    for (const id of sources) {
      const units = this.buildings[id].units;
      let n = Math.floor((units * percent) / 100); // K5.1
      if (n === 0 && units >= 1) n = 1;
      if (n < 1) continue;
      // gap = rowSpacing: ilk sıra bir sonraki adımda çıkar (K5.2).
      this.dispatches.push({ owner: player, from: id, to, remaining: n, gap: this.rules.rowSpacing, split: 0.5 });
      created++;
    }
    return created > 0 ? OK : fail('no-units');
  }

  private applyUpgrade(player: PlayerId, id: number): CommandResult {
    const b = this.buildings[id];
    if (!b) return fail('unknown-building');
    if (b.owner !== player) return fail('not-owner');
    if (b.task) return fail('busy');
    if (b.type === 'forge') return fail('not-upgradable');
    const table = b.type === 'village' ? this.rules.village : this.rules.tower;
    if (b.level >= table.maxUpgradeLevel) return fail('max-level');
    const next = table.levels[b.level]; // indeks = yeni seviye - 1
    if (b.units < next.upgradeCost) return fail('not-enough-units');
    b.units = snap(b.units - next.upgradeCost); // K4.1
    b.task = { kind: 'upgrade', endTick: this.tick + next.upgradeTicks };
    return OK;
  }

  private applyConvert(player: PlayerId, id: number, to: BuildingType): CommandResult {
    const b = this.buildings[id];
    if (!b) return fail('unknown-building');
    if (b.owner !== player) return fail('not-owner');
    if (b.task) return fail('busy');
    if (b.type === to) return fail('same-type');
    if (b.units < this.rules.conversionCost) return fail('not-enough-units');
    b.units = snap(b.units - this.rules.conversionCost); // K4.3
    b.task = { kind: 'convert', to, endTick: this.tick + this.rules.conversionTicks };
    return OK;
  }

  // ---------------------------------------------------------------- adım

  /** Bir adım ilerler (K1.3). Maç bittiyse bir şey yapmaz. */
  step(): void {
    if (this.over) return;
    this.tick++;
    if (this.recordEvents) this.events = [];
    this.finishTasks();
    this.produce();
    this.departRows();
    this.moveRows();
    this.fireTowers();
    this.updateIdleMorale();
    this.checkGameOver();
  }

  /** 1) Süresi dolan yükseltme ve dönüşümler (K4). */
  private finishTasks(): void {
    for (const b of this.buildings) {
      const task = b.task;
      if (!task || this.tick < task.endTick) continue;
      b.task = null;
      if (task.kind === 'upgrade') {
        b.level++;
      } else {
        b.type = task.to;
        b.level = 1;
        b.prodTicks = 0;
        b.shotCharge = 0;
      }
      this.addPoints(b.owner, this.rules.morale.points.levelReached[b.type][b.level - 1] ?? 0); // K9.4
      this.emit({ kind: 'taskDone', building: b.id });
    }
  }

  /** 2) Köy üretimi, kapasite ve küresel tavan (K3). */
  private produce(): void {
    const n = this.players.length;
    const pop = new Array<number>(n).fill(0);
    const cap = new Array<number>(n).fill(0);
    for (const b of this.buildings) {
      pop[b.owner] += b.units;
      if (b.type === 'village') cap[b.owner] += this.rules.village.levels[b.level - 1].capacity;
    }
    for (const r of this.rows) pop[r.owner] += r.size;

    for (const b of this.buildings) {
      if (b.type !== 'village' || b.owner === NEUTRAL || b.task?.kind === 'convert') continue;
      const level = this.rules.village.levels[b.level - 1]; // yükseltmede eski seviye (K4.2)
      if (b.prodTicks < level.productionTicks) b.prodTicks++;
      if (b.prodTicks < level.productionTicks) continue;
      if (b.units >= level.capacity || pop[b.owner] >= cap[b.owner]) continue; // K3.2, K3.3, K3.4
      b.units += 1;
      b.prodTicks = 0;
      pop[b.owner] += 1;
    }
  }

  /** 3) Gönderimlerden sıra çıkışı (K5.2–K5.4). */
  private departRows(): void {
    const { rowSize, rowSpacing } = this.rules;
    let w = 0;
    for (let i = 0; i < this.dispatches.length; i++) {
      const d = this.dispatches[i];
      const b = this.buildings[d.from];
      let keep = b.owner === d.owner;
      if (keep) {
        d.gap += this.speedPerTick(d.owner);
        if (d.gap >= rowSpacing) {
          const size = Math.min(rowSize, d.remaining, Math.floor(b.units));
          if (size <= 0) {
            keep = false;
          } else {
            d.gap -= rowSpacing;
            d.remaining -= size;
            b.units = snap(b.units - size);
            this.launch(d, size);
            if (d.remaining <= 0) keep = false;
          }
        }
      }
      if (keep) this.dispatches[w++] = d;
    }
    this.dispatches.length = w;
  }

  /**
   * 4) Yürüyüş ve varış; yolda savaş yok (K5.6, K5.7, K6). Bu adımda varanlar, adım içinde
   * önce varan önce olacak şekilde sıralanır; tam eşitlikte sıra oyunculara eşit dağılır (K1.5).
   */
  private moveRows(): void {
    let w = 0;
    const arrived = this.arrived;
    arrived.length = 0;
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i];
      const speed = this.speedPerTick(r.owner);
      r.dist += speed;
      if (r.dist >= r.path.length) {
        r.early = (r.dist - r.path.length) / speed; // adımın ne kadar önce vardığı (0..1)
        arrived.push(r);
      } else {
        r.seg = samplePath(r.path, r.dist, r.seg, SAMPLE);
        r.x = SAMPLE.x;
        r.y = SAMPLE.y;
        this.rows[w++] = r;
      }
    }
    this.rows.length = w;
    if (arrived.length > 1) {
      arrived.sort((a, b) => b.early - a.early || this.turn(a.to, a.owner) - this.turn(b.to, b.owner) || a.owner - b.owner || a.id - b.id);
    }
    for (const r of arrived) this.arrive(r);
  }

  /**
   * Eşitlik bozucu (K1.5): bu adımda bu yerde (bina ya da kule) oyuncunun öncelik anahtarı;
   * küçük olan önce gelir. Her oyuncunun anahtarı tohum, adım ve yerden bağımsız karıştırılır:
   * her iki oyuncu arasında önce gelme olasılığı yarı yarıya. Komut sırasına bağlı değildir.
   */
  private turn(place: number, owner: PlayerId): number {
    return mix(this.seed ^ mix(Math.imul(this.tick, 0x9e3779b1) + Math.imul(place + 1, 0x632be5ab) + owner));
  }

  private arrive(r: Row): void {
    const b = this.buildings[r.to];
    this.emit({ kind: 'arrive', row: r.id, building: b.id, size: r.size });
    if (this.friendly(b.owner, r.owner)) {
      b.units += r.size; // takviye; müttefik binasında da bina sahibinde kalır (K6.1, K12.2)
      return;
    }
    const pts = this.rules.morale.points;
    const a = this.attackMultiplier(r.owner);
    const d = this.defenseMultiplier(b);
    const defender = b.owner;
    // K6.2: her saldıran a/d savunan öldürür. Savunanların hepsini öldürmek için gereken saldıran
    // sayısı savunan × d / a; sıra bundan büyükse bina düşer, artan saldıranlar içeri girer (K6.3).
    // Gereken sayı 1e-6'ya yuvarlanır: birkaç sıranın kesirli kayıpları toplanınca tam eşitlik
    // (ör. 21'e 21) kayan nokta gürültüsüyle saldırana geçmesin; eşitlikte bina sahibinde kalır.
    const need = snap((b.units * d) / a);
    let attackersDead = r.size;
    if (r.size > need) {
      const survivors = snap(r.size - need);
      attackersDead = r.size - survivors; // K6.5
      this.capture(b, r.owner);
      b.units = survivors;
    } else {
      b.units = Math.max(0, snap(b.units - (r.size * a) / d));
    }
    this.addPoints(defender, pts.enemyKilled * attackersDead);
    this.addPoints(r.owner, pts.ownUnitLost * attackersDead);
  }

  private capture(b: Building, newOwner: PlayerId): void {
    const pts = this.rules.morale.points;
    const prev = b.owner;
    const idx = b.level - 1; // puanlar el değiştirdiği andaki seviyeye göre (K9.4)
    this.addPoints(newOwner, (prev === NEUTRAL ? pts.captureNeutral : pts.captureEnemy)[b.type][idx]);
    this.addPoints(prev, pts.buildingLost[b.type][idx]);
    if (b.type !== 'forge' && this.tick - b.lastCaptureTick > this.rules.levelDropGraceTicks) {
      b.level = Math.max(1, b.level - 1); // K6.4
    }
    b.lastCaptureTick = this.tick;
    b.owner = newOwner;
    b.task = null; // K4.4
    b.prodTicks = 0; // K3.5
    b.shotCharge = 0;
    this.dispatches = this.dispatches.filter((d) => d.from !== b.id); // K5.4
    this.emit({ kind: 'capture', building: b.id, from: prev, to: newOwner });
  }

  /** 5) Kuleler: en yakın düşman sıra, atış başına 1 ölü (K7). */
  private fireTowers(): void {
    const pts = this.rules.morale.points;
    let removed = false;
    for (const t of this.buildings) {
      if (t.type !== 'tower' || t.task?.kind === 'convert') continue; // K7.5
      const lvl = this.rules.tower.levels[t.level - 1];
      t.shotCharge = Math.min(1, t.shotCharge + lvl.shotsPerTick);
      if (t.shotCharge < 1) continue;
      let target: Row | null = null;
      let best = lvl.rangeSq;
      for (const r of this.rows) {
        // Tarafsız kule herkese, sahipli kule yalnızca düşmana ateş eder (K7.3, K12.3).
        if (r.size <= 0 || this.friendly(t.owner, r.owner)) continue;
        const dx = r.x - t.x;
        const dy = r.y - t.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > best) continue;
        if (target !== null && d2 === best) {
          // Eşit uzaklık: başka oyuncunun sırasıysa eşitlik bozucu, aynı oyuncununsa küçük kimlik (K7.3).
          if (r.owner === target.owner || this.turn(t.id, r.owner) > this.turn(t.id, target.owner)) continue;
        }
        best = d2;
        target = r;
      }
      if (!target) continue;
      t.shotCharge -= 1;
      target.size -= 1; // K7.2
      if (target.size === 0) removed = true;
      this.addPoints(t.owner, pts.enemyKilled);
      this.addPoints(target.owner, pts.ownUnitLost);
      this.emit({ kind: 'shot', tower: t.id, row: target.id });
    }
    if (removed) this.rows = this.rows.filter((r) => r.size > 0);
  }

  /** 6) Hareketsizlik cezası (K9.5). */
  private updateIdleMorale(): void {
    for (let id = 1; id < this.players.length; id++) {
      const p = this.players[id];
      if (!p.alive) continue;
      p.idleTicks++;
      const lvl = this.rules.morale.levels[p.level];
      if (p.idleTicks > lvl.idleTicks) this.addPoints(id, -lvl.idlePenaltyPerTick);
    }
  }

  /** 7) Elenme ve kazanan: tek takım kalınca maç biter (K10, K12.5). */
  private checkGameOver(): void {
    const has = new Array<boolean>(this.players.length).fill(false);
    for (const b of this.buildings) has[b.owner] = true;
    for (const r of this.rows) has[r.owner] = true;
    // Yaşayanların hepsi tek takımdansa (ya da kimse kalmadıysa) maç biter.
    let team: number | null = null;
    let first: PlayerId | null = null;
    let rivals = false;
    for (let id = 1; id < this.players.length; id++) {
      const p = this.players[id];
      if (p.alive && !has[id]) {
        p.alive = false;
        this.emit({ kind: 'eliminated', player: id });
      }
      if (!p.alive) continue;
      if (team === null) {
        team = p.team;
        first = id;
      } else if (p.team !== team) {
        rivals = true;
      }
    }
    if (!rivals) {
      this.over = true;
      this.winnerTeam = team;
      this.winner = first;
      this.emit({ kind: 'gameOver', winner: first, team });
    }
  }

  // ---------------------------------------------------------------- sorgular

  /** İki oyuncu aynı takımda mı (K12.2). Tarafsız kimsenin müttefiki değildir. */
  isAlly(a: PlayerId, b: PlayerId): boolean {
    return a !== NEUTRAL && b !== NEUTRAL && this.players[a].team === this.players[b].team;
  }

  /** Aynı sahip ya da müttefik: bu binaya gelen sıra takviyedir, bu kule bu sıraya ateş etmez. */
  friendly(a: PlayerId, b: PlayerId): boolean {
    return a === b || this.isAlly(a, b);
  }

  /** Oyuncu kazandı mı: maç bitti ve kazanan takım onun takımı (K12.5). */
  hasWon(player: PlayerId): boolean {
    return this.over && this.winnerTeam !== null && this.players[player].team === this.winnerTeam;
  }

  /** Takım maçı mı: en az bir takımda iki oyuncu var. */
  get teamGame(): boolean {
    const seen = new Set<number>();
    for (let id = 1; id < this.players.length; id++) {
      if (seen.has(this.players[id].team)) return true;
      seen.add(this.players[id].team);
    }
    return false;
  }

  /** Saldıranın toplam saldırı çarpanı: moral × demirhane (K6.2). */
  attackMultiplier(player: PlayerId): number {
    if (player === NEUTRAL) return 1;
    const forge = this.forgeBonus(player);
    return this.rules.morale.levels[this.players[player].level].attack * (forge ? forge.attack : 1);
  }

  /** Binanın toplam savunma çarpanı: bina × moral × demirhane; tarafsızda yalnız bina (K6.2). */
  defenseMultiplier(b: Building): number {
    const base =
      b.type === 'village'
        ? this.rules.village.levels[b.level - 1].defense
        : b.type === 'tower'
          ? this.rules.tower.levels[b.level - 1].defense
          : this.rules.forge.defense;
    return b.owner === NEUTRAL ? base : base * this.playerDefense(b.owner);
  }

  /** Oyuncunun binadan bağımsız savunma çarpanı: moral × demirhane (K6.2). */
  playerDefense(player: PlayerId): number {
    if (player === NEUTRAL) return 1;
    const forge = this.forgeBonus(player);
    return this.rules.morale.levels[this.players[player].level].defense * (forge ? forge.defense : 1);
  }

  /** Sayılan demirhane sayısı; en fazla tablo uzunluğu kadar, dönüşen sayılmaz (K8.1). */
  forgeCount(player: PlayerId): number {
    let n = 0;
    for (const b of this.buildings) {
      if (b.owner === player && b.type === 'forge' && b.task?.kind !== 'convert') n++;
    }
    return Math.min(n, this.rules.forge.bonus.length);
  }

  /** Oyuncunun demirhane bonusu; hiç demirhanesi yoksa null (K8.1). */
  private forgeBonus(player: PlayerId) {
    const n = this.forgeCount(player);
    return n > 0 ? this.rules.forge.bonus[n - 1] : null;
  }

  /** Oyuncunun toplam askeri: binalardaki + yoldaki (K3.3). */
  totalUnits(player: PlayerId): number {
    let n = 0;
    for (const b of this.buildings) if (b.owner === player) n += b.units;
    for (const r of this.rows) if (r.owner === player) n += r.size;
    return n;
  }

  /** Küresel nüfus tavanı: sahip olunan köylerin kapasite toplamı (K3.3). */
  populationCap(player: PlayerId): number {
    let n = 0;
    for (const b of this.buildings) {
      if (b.owner === player && b.type === 'village') n += this.rules.village.levels[b.level - 1].capacity;
    }
    return n;
  }

  /** Oyuncunun adım başına yürüyüşü: temel hız × moral hız çarpanı (K5.6). */
  speedPerTick(player: PlayerId): number {
    return this.rules.speedPerTick * this.rules.morale.levels[this.players[player].level].speed;
  }

  /** İki bina arasındaki yol(lar): aradaki binaların etrafından kavisle dolanır (K5.5). */
  route(from: number, to: number): Route {
    const key = from * this.buildings.length + to;
    const cached = this.routes[key];
    if (cached) return cached;
    const obstacles = this.buildings.filter((b) => b.id !== from && b.id !== to);
    const r = this.rules.radius;
    const route = buildRoute(this.buildings[from], this.buildings[to], obstacles, {
      radius: r,
      door: this.rules.door,
      clearance: r + PATH_MARGIN,
      splitClearance: r + SPLIT_MARGIN,
      centerX: this.map.center?.x ?? this.map.width / 2,
      centerY: this.map.center?.y ?? this.map.height / 2,
      width: this.map.width,
      height: this.map.height,
    });
    this.routes[key] = route;
    return route;
  }

  /** Kısa yol (iki yol varsa askerlerin çoğunun gittiği). */
  path(from: number, to: number): Path {
    return this.route(from, to).paths[0];
  }

  /**
   * Bir sıra yola çıkar. Yolu bir bina kesiyorsa sıra ikiye bölünür: sağdaki askerler sağ
   * yandan, soldakiler sol yandan dolanır; kısa yanın payı `share` (K5.5).
   */
  private launch(d: Dispatch, size: number): void {
    const { paths, share, sides } = this.route(d.from, d.to);
    if (paths.length === 1) {
      this.addRow(d, paths[0], size, 0, 0);
      return;
    }
    const total = snap(d.split + size * share);
    const short = Math.min(size, Math.floor(total));
    d.split = snap(total - short);
    const long = size - short;
    // Yerler soldan sağa: sağdan dolanan parça sıranın sağ ucundaki askerlerdir.
    const shortRight = sides[0] > 0;
    if (short > 0) this.addRow(d, paths[0], short, shortRight ? long : 0, size);
    if (long > 0) this.addRow(d, paths[1], long, shortRight ? 0 : short, size);
  }

  private addRow(d: Dispatch, path: Path, size: number, slot: number, slots: number): void {
    const row: Row = {
      id: this.nextRowId++,
      owner: d.owner,
      from: d.from,
      to: d.to,
      path,
      size,
      slot,
      slots,
      dist: 0,
      early: 0,
      seg: 0,
      x: path.points[0],
      y: path.points[1],
    };
    this.rows.push(row);
    this.emit({ kind: 'depart', row: row.id, from: d.from, to: d.to, size });
  }

  /** Sıranın haritadaki konumu. */
  rowPosition(r: Row): { x: number; y: number } {
    return { x: r.x, y: r.y };
  }

  // ---------------------------------------------------------------- moral

  /** Puan ekler/çıkarır; 0 ile 5. seviye eşiği arasında tutar, seviyeyi günceller (K9). */
  addPoints(player: PlayerId, delta: number): void {
    if (player === NEUTRAL || delta === 0) return;
    const p = this.players[player];
    const m = this.rules.morale;
    p.points = Math.min(m.maxPoints, Math.max(0, p.points + delta));
    let level = 0;
    while (level + 1 < m.levels.length && p.points >= m.levels[level + 1].threshold) level++;
    p.level = level;
  }

  private emit(e: GameEvent): void {
    if (this.recordEvents) this.events.push(e);
  }
}

const OK: CommandResult = { ok: true };
const fail = (error: Extract<CommandResult, { ok: false }>['error']): CommandResult => ({ ok: false, error });

/** Harita dosyasını doğrular; hatalı haritada açıklamalı hata fırlatır. */
export function validateMap(map: MapData, rules: Rules): void {
  const bad = (msg: string): never => {
    throw new Error(`Harita "${map.name}" hatalı: ${msg}`);
  };
  if (!Number.isInteger(map.players) || map.players < 2 || map.players > MAX_PLAYERS) {
    bad(`oyuncu sayısı 2..${MAX_PLAYERS} olmalı`);
  }
  if (map.buildings.length < 2) bad('en az 2 bina olmalı');
  map.buildings.forEach((b, i) => {
    const max =
      b.type === 'village' ? rules.village.levels.length : b.type === 'tower' ? rules.tower.levels.length : b.type === 'forge' ? 1 : 0;
    if (max === 0) bad(`bina ${i}: bilinmeyen tür "${String(b.type)}"`);
    if (!Number.isInteger(b.level) || b.level < 1 || b.level > max) bad(`bina ${i}: seviye 1..${max} olmalı`);
    if (!Number.isInteger(b.owner) || b.owner < 0 || b.owner > map.players) bad(`bina ${i}: sahip 0..${map.players} olmalı`);
    if (!(b.units >= 0)) bad(`bina ${i}: asker sayısı negatif olamaz`);
    if (!(b.x >= 0 && b.x <= map.width && b.y >= 0 && b.y <= map.height)) bad(`bina ${i}: konum harita dışında`);
  });
  for (let p = 1; p <= map.players; p++) {
    if (!map.buildings.some((b) => b.owner === p)) bad(`oyuncu ${p} binasız başlıyor`);
  }
}

/** Takım listesini doğrular: her oyuncuya bir pozitif tam sayı, en az iki ayrı takım (K12.1). */
function validateTeams(teams: readonly number[], players: number): void {
  if (teams.length !== players) throw new Error(`Takım listesi ${players} oyuncu için olmalı (${teams.length} verildi)`);
  if (!teams.every((t) => Number.isInteger(t) && t > 0)) throw new Error('Takımlar pozitif tam sayı olmalı');
  if (new Set(teams).size < 2) throw new Error('En az iki takım olmalı');
}
