import type { MapData } from '../core/types.ts';
import { MAPS } from './maps/index.ts';

/** Maç türleri (K12.1). İnsan oyuncu her zaman 1. oyuncudur; diğer yerlere bot oturur. */
export type ModeId = 'duel' | 'ffa3' | 'ffa4' | 'team2v2';

export interface GameMode {
  readonly id: ModeId;
  /** Menüdeki kısa ad. */
  readonly label: string;
  /** Menüdeki açıklama. */
  readonly description: string;
  /** İlk harita; oyuncu sayısı bütün haritalarında aynı. */
  readonly map: MapData;
  /** Maçın haritası tohuma göre bunlardan seçilir (bkz. mapFor). */
  readonly maps: readonly MapData[];
  /** Sırayla 1., 2., ... oyuncunun takımı. */
  readonly teams: readonly number[];
}

const mode = (id: ModeId, label: string, description: string, maps: string[], teams: number[]): GameMode => ({
  id,
  label,
  description,
  map: MAPS[maps[0]],
  maps: maps.map((name) => MAPS[name]),
  teams,
});

export const MODES: Readonly<Record<ModeId, GameMode>> = {
  duel: mode('duel', '1v1', 'İki oyuncu, bire bir', ['duel-01', 'duel-02'], [1, 2]),
  ffa3: mode('ffa3', '3 kişi', 'Üç oyuncu, herkes herkese karşı', ['trio-01'], [1, 2, 3]),
  ffa4: mode('ffa4', '4 kişi', 'Dört oyuncu, herkes herkese karşı', ['quad-01', 'quad-02'], [1, 2, 3, 4]),
  team2v2: mode('team2v2', '2v2', 'İki takım: sen ve müttefikin solda', ['quad-01', 'quad-02'], [1, 2, 1, 2]),
};

/**
 * Maçın haritası: tohumdan seçilir, böylece çevrimiçinde herkes aynı haritayı açar (sunucu
 * yalnızca tohumu gönderir). `name` verilirse ve bu türdeyse o harita.
 */
export function mapFor(mode: GameMode, seed: number, name?: string): MapData {
  const named = mode.maps.find((m) => m.name === name);
  return named ?? mode.maps[Math.abs(Math.trunc(seed)) % mode.maps.length];
}

export const MODE_IDS = Object.keys(MODES) as ModeId[];

export function isModeId(id: string): id is ModeId {
  return Object.hasOwn(MODES, id);
}
