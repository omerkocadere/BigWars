import type { Command, PlayerId } from '../core/types.ts';
import type { World } from '../core/world.ts';

/**
 * Bir yapay zekâ oyuncusu. Dünyayı okur, komut listesi döner; dünyayı kendisi değiştirmez.
 * Komutlar oyuncunun komutlarıyla aynıdır (K11). Aynı durum ve aynı rastgele dizi aynı
 * komutları verir: belirlenimcilik buna dayanır.
 */
export interface Bot {
  readonly name: string;
  think(world: World, player: PlayerId): Command[];
}

/** Botu, maça özel tohumlu rastgele sayı üreteciyle kurar. */
export type BotFactory = (random: () => number) => Bot;
