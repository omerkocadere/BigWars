import type { MapData } from '../../core/types.ts';
import duel01 from './duel-01.json' with { type: 'json' };

/**
 * Oyundaki haritalar. JSON'daki `type` alanı düz metin olarak okunur; doğruluğunu
 * `World` kurulurken `validateMap` denetler.
 */
export const MAPS: Readonly<Record<string, MapData>> = {
  'duel-01': duel01 as MapData,
};
