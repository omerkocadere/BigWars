import { stateHash } from '../core/hash.ts';
import { mulberry32 } from '../core/rng.ts';
import { compileRules, type Rules } from '../core/rules.ts';
import type { Command, MapData, PlayerId } from '../core/types.ts';
import { World } from '../core/world.ts';
import type { BotFactory } from './bot.ts';

/** Ekransız bot-bot maçı. Aynı seçenekler her zaman aynı sonucu verir. */
export interface MatchOptions {
  readonly map: MapData;
  /** Sırayla 1., 2., ... oyuncunun botu. */
  readonly bots: readonly BotFactory[];
  /** Oyuncuların takımları (K12); verilmezse herkes herkese karşı. */
  readonly teams?: readonly number[];
  /** Botların rastgele sayı tohumu. */
  readonly seed: number;
  /** Süre sınırı (oyun saniyesi). Dolunca en çok askeri olan kazanır (K10). */
  readonly maxSeconds?: number;
  /** Botların kaç adımda bir düşündüğü. */
  readonly thinkEvery?: number;
  readonly rules?: Rules;
}

export interface MatchResult {
  /** Kazanan oyuncu; takım maçında kazanan takımın en küçük kimlikli oyuncusu. */
  readonly winner: PlayerId | null;
  /** Kazanan takım (herkes herkese karşı maçta kazanan oyuncunun kimliği). */
  readonly winnerTeam: number | null;
  /** elimination: rakip elendi; time: süre doldu (eşitlikte winner null). */
  readonly reason: 'elimination' | 'time';
  readonly ticks: number;
  /** Bitiş durumunun özeti; aynı maçın tekrarında aynı olmalı. */
  readonly hash: number;
  /** Bitişte oyuncu başına toplam asker (indeks = oyuncu kimliği, 0 tarafsız). */
  readonly units: number[];
  /** Uygulanan komut sayısı. */
  readonly commands: number;
  /** Çekirdeğin reddettiği bot komutları (0 olmalı; değilse botta hata var). */
  readonly rejected: number;
}

const DEFAULT_RULES = compileRules();

/** Oyuncu başına ayrı ama tohumdan türeyen bir rastgele dizi. */
const botSeed = (seed: number, index: number) =>
  (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(index + 1, 0xc2b2ae35)) >>> 0;

export function runMatch(options: MatchOptions): MatchResult {
  const rules = options.rules ?? DEFAULT_RULES;
  const { map } = options;
  if (options.bots.length !== map.players) {
    throw new Error(`"${map.name}" ${map.players} oyunculu; ${options.bots.length} bot verildi`);
  }
  const world = new World(map, rules, { teams: options.teams, seed: options.seed });
  const bots = options.bots.map((make, i) => make(mulberry32(botSeed(options.seed, i))));
  const maxTicks = Math.round((options.maxSeconds ?? 600) * rules.ticksPerSecond);
  const thinkEvery = Math.max(1, options.thinkEvery ?? 10);
  const pending: Command[][] = bots.map(() => []);
  let rejected = 0;
  // İlk turda komutu önce uygulanan taraf, aynı adımda aynı hedefe varışlarda önce girer;
  // ayna haritada bu ~%6 üstünlük demek. Bu yüzden ilk oynayan her maçta tohumdan seçilir.
  let round = Math.floor(mulberry32(botSeed(options.seed, bots.length))() * bots.length);

  while (!world.over && world.tick < maxTicks) {
    if (world.tick % thinkEvery === 0) {
      // Tüm botlar aynı durumu görür; komutların uygulanma sırası her turda döner.
      for (let i = 0; i < bots.length; i++) {
        pending[i] = world.players[i + 1].alive ? bots[i].think(world, i + 1) : [];
      }
      for (let k = 0; k < bots.length; k++) {
        for (const cmd of pending[(k + round) % bots.length]) {
          if (!world.command(cmd).ok) rejected++;
        }
      }
      round++;
    }
    world.step();
  }

  const units = world.players.map((p) => world.totalUnits(p.id));
  let winner = world.winner;
  let winnerTeam = world.winnerTeam;
  if (!world.over) {
    // Süre doldu: toplam askeri en çok olan takım kazanır, eşitlikte berabere (K10.3).
    const byTeam = new Map<number, number>();
    for (let id = 1; id < units.length; id++) {
      const team = world.players[id].team;
      byTeam.set(team, (byTeam.get(team) ?? 0) + units[id]);
    }
    let most = -1;
    for (const [team, n] of byTeam) {
      if (n > most) {
        most = n;
        winnerTeam = team;
      } else if (n === most) {
        winnerTeam = null;
      }
    }
    winner = winnerTeam === null ? null : world.players.find((p) => p.id > 0 && p.team === winnerTeam)!.id;
  }
  return {
    winner,
    winnerTeam,
    reason: world.over ? 'elimination' : 'time',
    ticks: world.tick,
    hash: stateHash(world),
    units,
    commands: world.log.length,
    rejected,
  };
}
