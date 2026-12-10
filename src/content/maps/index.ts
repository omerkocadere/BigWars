import type { MapData } from '../../core/types.ts';
import duel01 from './duel-01.json' with { type: 'json' };
import duel02 from './duel-02.json' with { type: 'json' };
import quad01 from './quad-01.json' with { type: 'json' };
import quad02 from './quad-02.json' with { type: 'json' };
import trio01 from './trio-01.json' with { type: 'json' };

/**
 * Oyundaki haritalar. JSON'daki `type` alanı düz metin olarak okunur; doğruluğunu
 * `World` kurulurken `validateMap` denetler.
 *
 * - duel-01 "Ova", duel-02 "Kule Geçidi": 2 oyuncu, sol-sağ ayna.
 * - trio-01 "Üç Yol": 3 oyuncu, merkez etrafında 120° dönme.
 * - quad-01 "Dört Köşe", quad-02 "Demirhane Meydanı": 4 oyuncu köşelerde, iki ayna.
 *   2'ye 2'de 1+3 solda, 2+4 sağda.
 * duel-01 dışındakiler src/tools/gen-maps.mjs ile üretilir.
 */
export const MAPS: Readonly<Record<string, MapData>> = {
  'duel-01': duel01 as MapData,
  'duel-02': duel02 as MapData,
  'trio-01': trio01 as MapData,
  'quad-01': quad01 as MapData,
  'quad-02': quad02 as MapData,
};
