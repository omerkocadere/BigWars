import type { MapData } from '../../core/types.ts';
import duel01 from './duel-01.json' with { type: 'json' };
import duel02 from './duel-02.json' with { type: 'json' };
import duel03 from './duel-03.json' with { type: 'json' };
import duel04 from './duel-04.json' with { type: 'json' };
import duel05 from './duel-05.json' with { type: 'json' };
import quad01 from './quad-01.json' with { type: 'json' };
import quad02 from './quad-02.json' with { type: 'json' };
import quad03 from './quad-03.json' with { type: 'json' };
import quad04 from './quad-04.json' with { type: 'json' };
import trio01 from './trio-01.json' with { type: 'json' };
import trio02 from './trio-02.json' with { type: 'json' };
import trio03 from './trio-03.json' with { type: 'json' };

/**
 * Oyundaki haritalar. JSON'daki `type` alanı düz metin olarak okunur; doğruluğunu
 * `World` kurulurken `validateMap` denetler. `theme` zeminin mevsimi (yalnızca görünüş).
 *
 * - duel-*: 2 oyuncu, sol-sağ ayna. Ova (yaz), Kule Geçidi (sonbahar), Karlı Geçit (kış),
 *   Bozkır, Yayla (yaz).
 * - trio-*: 3 oyuncu, merkez etrafında 120° dönme. Üç Yol (yaz), Donmuş Göller (kış),
 *   Kızıl Tepe (bozkır).
 * - quad-*: 4 oyuncu köşelerde, iki ayna; 2'ye 2'de 1+3 solda, 2+4 sağda. Dört Köşe (yaz),
 *   Demirhane Meydanı (sonbahar), Buzul Meydanı (kış), Kum Kalesi (bozkır).
 * duel-01 dışındakiler src/tools/gen-maps.mjs ile üretilir.
 */
export const MAPS: Readonly<Record<string, MapData>> = {
  'duel-01': duel01 as MapData,
  'duel-02': duel02 as MapData,
  'duel-03': duel03 as MapData,
  'duel-04': duel04 as MapData,
  'duel-05': duel05 as MapData,
  'trio-01': trio01 as MapData,
  'trio-02': trio02 as MapData,
  'trio-03': trio03 as MapData,
  'quad-01': quad01 as MapData,
  'quad-02': quad02 as MapData,
  'quad-03': quad03 as MapData,
  'quad-04': quad04 as MapData,
};
