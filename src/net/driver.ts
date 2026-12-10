import type { Bot } from '../ai/bot.ts';
import { PRESETS, simpleBot } from '../ai/SimpleBot.ts';
import { mapFor, MODES } from '../content/modes.ts';
import { stateHash } from '../core/hash.ts';
import { mulberry32 } from '../core/rng.ts';
import type { Rules } from '../core/rules.ts';
import type { Command, PlayerId } from '../core/types.ts';
import { World } from '../core/world.ts';
import { HASH_EVERY, THINK_EVERY, TURN_TICKS, type StartInfo } from './protocol.ts';

/** Bot tohumu: maç tohumundan ve oyuncudan türer; her istemcide aynıdır. */
const botSeed = (seed: number, player: PlayerId) =>
  (Math.imul(seed ^ 0x2545f491, 0x9e3779b1) + Math.imul(player, 0x85ebca6b)) >>> 0;

/**
 * Çevrimiçi maçın belirlenimci sürücüsü. Sunucudan gelen turları sırayla dünyaya uygular;
 * bot yerlerini her istemcide aynı biçimde oynatır. Ağdan bağımsızdır (testte iki sürücü
 * aynı turlarla aynı dünyaya varmalı).
 *
 * Bir adımın sırası: (tur başıysa) turun komutları sunucunun sırasıyla, ayrılan oyuncular
 * bota döner; (düşünme adımıysa) botlar oyuncu sırasıyla; sonra `world.step()`.
 */
export class MatchDriver {
  readonly world: World;
  readonly start: StartInfo;
  private readonly bots = new Map<PlayerId, Bot>();
  private readonly turns = new Map<number, { cmds: Command[]; left?: PlayerId[] }>();
  /** Art arda alınmış son turun numarası. */
  private received = -1;
  /** Özetini gönderilmesi gereken adımlar: [adım, özet]. */
  readonly hashes: Array<[number, number]> = [];

  constructor(start: StartInfo, rules?: Rules) {
    this.start = start;
    const mode = MODES[start.mode];
    this.world = new World(mapFor(mode, start.seed), rules, { recordEvents: true, teams: mode.teams, seed: start.seed });
    start.seats.forEach((seat, i) => {
      if (seat.kind !== 'human') this.addBot(i + 1);
    });
  }

  /** Sunucudan gelen tur. Turlar sırayla gelir; atlanan tur olursa beklenir. */
  receive(n: number, cmds: Command[], left?: PlayerId[]): void {
    if (n <= this.received || this.turns.has(n)) return;
    this.turns.set(n, left ? { cmds, left } : { cmds });
    while (this.turns.has(this.received + 1)) this.received++;
  }

  /** Bir sonraki adımın turu elde mi. */
  get ready(): boolean {
    return !this.world.over && Math.floor(this.world.tick / TURN_TICKS) <= this.received;
  }

  /** Alınmış ama henüz oynanmamış adım sayısı (gecikme ölçüsü). */
  get backlog(): number {
    return (this.received + 1) * TURN_TICKS - this.world.tick;
  }

  /** Bir adım ilerler; tur henüz yoksa false. */
  step(): boolean {
    if (!this.ready) return false;
    const w = this.world;
    if (w.tick % TURN_TICKS === 0) {
      const n = w.tick / TURN_TICKS;
      const turn = this.turns.get(n);
      this.turns.delete(n);
      if (turn) {
        for (const cmd of turn.cmds) w.command(cmd);
        for (const p of turn.left ?? []) this.addBot(p);
      }
    }
    if (w.tick % THINK_EVERY === 0) {
      for (const [player, bot] of this.bots) {
        if (w.players[player].alive) for (const cmd of bot.think(w, player)) w.command(cmd);
      }
    }
    w.step();
    if (w.tick % HASH_EVERY === 0) this.hashes.push([w.tick, stateHash(w)]);
    return true;
  }

  /** Oyuncu botsa (ya da ayrılıp bota döndüyse) true. */
  isBot(player: PlayerId): boolean {
    return this.bots.has(player);
  }

  private addBot(player: PlayerId): void {
    if (this.bots.has(player)) return;
    this.bots.set(player, simpleBot(PRESETS.orta)(mulberry32(botSeed(this.start.seed, player))));
    // Map ekleme sırasını korur; botlar her istemcide oyuncu sırasıyla düşünsün.
    const sorted = [...this.bots].sort((a, b) => a[0] - b[0]);
    this.bots.clear();
    for (const [p, b] of sorted) this.bots.set(p, b);
  }
}
