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
  readonly map: MapData;
  /** Sırayla 1., 2., ... oyuncunun takımı. */
  readonly teams: readonly number[];
}

export const MODES: Readonly<Record<ModeId, GameMode>> = {
  duel: { id: 'duel', label: '1v1', description: 'İki oyuncu, bire bir', map: MAPS['duel-01'], teams: [1, 2] },
  ffa3: { id: 'ffa3', label: '3 kişi', description: 'Üç oyuncu, herkes herkese karşı', map: MAPS['trio-01'], teams: [1, 2, 3] },
  ffa4: { id: 'ffa4', label: '4 kişi', description: 'Dört oyuncu, herkes herkese karşı', map: MAPS['quad-01'], teams: [1, 2, 3, 4] },
  team2v2: { id: 'team2v2', label: '2v2', description: 'İki takım: sen ve müttefikin solda', map: MAPS['quad-01'], teams: [1, 2, 1, 2] },
};

export const MODE_IDS = Object.keys(MODES) as ModeId[];

export function isModeId(id: string): id is ModeId {
  return Object.hasOwn(MODES, id);
}
