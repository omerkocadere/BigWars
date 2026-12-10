import { NEUTRAL, type PlayerId } from '../core/types.ts';
import type { World } from '../core/world.ts';

/**
 * Renkler. Sen her maçta mavisin. Takım maçında müttefik turkuaz (mavinin yanında), rakipler
 * sıcak renkler. Herkes herkese karşı maçta rakipler turuncu, mor, yeşil.
 * Mavi–turuncu çifti renk körlüğünde de ayırt edilir.
 */
export const COLOR = {
  you: 0x3d7be0,
  ally: 0x2fbfb3,
  enemies: [0xe8892b, 0xa35bd6, 0x4fb35a],
  teamEnemies: [0xe8892b, 0xd94a5f],
  neutral: 0x9a9a9a,
  outline: 0x1a1a22,
  ground: 0x2f4a33,
  white: 0xffffff,
  sun: 0xffd23f,
  /** İkincil düğme rengi (gradyanla çarpılır; koyu arduvaz). */
  panel: 0x46526a,
} as const;

/** Askerlerin alabileceği bütün renkler; asker kareleri her biri için ayrı çizilir. */
export const UNIT_COLORS: readonly number[] = [...new Set([COLOR.you, COLOR.ally, ...COLOR.enemies, ...COLOR.teamEnemies])];

export const CSS = {
  you: '#3d7be0',
  enemy: '#e8892b',
  text: '#ffffff',
  dim: '#b8bcc8',
  outline: '#1a1a22',
  /** Koyu zeminde okunacak açık tonlar (alt köşelerdeki çarpanlar). */
  youText: '#8fb8ff',
  enemyText: '#ffb470',
  /** Güneş sarısı yazı (bildirimler). */
  sunText: '#ffd23f',
} as const;

/** Oyuncu renkleri; maç başında bir kez kurulur. İndeks = oyuncu kimliği (0 tarafsız). */
/** Renklerin oyuncu adı olarak okunuşu (köşe kartlarında). */
const COLOR_NAMES: ReadonlyMap<number, string> = new Map([
  [COLOR.you, 'Mavi'],
  [COLOR.ally, 'Turkuaz'],
  [COLOR.enemies[0], 'Turuncu'],
  [COLOR.enemies[1], 'Mor'],
  [COLOR.enemies[2], 'Yeşil'],
  [COLOR.teamEnemies[1], 'Kırmızı'],
]);

export class PlayerColors {
  readonly fill: number[];
  /** Koyu zeminde okunacak açık ton (yazılar için, CSS). */
  readonly text: string[];
  /** Oyuncunun ekrandaki adı: sen "Sen", diğerleri rengiyle. */
  readonly names: string[];

  constructor(world: World, you: PlayerId) {
    this.fill = [COLOR.neutral];
    let enemy = 0;
    const team = world.teamGame;
    const list = team ? COLOR.teamEnemies : COLOR.enemies;
    for (let id = 1; id < world.players.length; id++) {
      if (id === you) this.fill.push(COLOR.you);
      else if (world.isAlly(id, you)) this.fill.push(COLOR.ally);
      else this.fill.push(list[enemy++ % list.length]);
    }
    this.text = this.fill.map((c) => toCss(lighten(c, 0.45)));
    this.names = this.fill.map((c, id) => (id === you ? 'Sen' : (COLOR_NAMES.get(c) ?? `Oyuncu ${id}`)));
  }

  of(owner: PlayerId): number {
    return owner === NEUTRAL ? COLOR.neutral : this.fill[owner];
  }
}

/** Rengi beyaza doğru `k` oranında açar. */
export function lighten(color: number, k: number): number {
  const ch = (shift: number) => {
    const v = (color >> shift) & 0xff;
    return Math.round(v + (255 - v) * k);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export function toCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
