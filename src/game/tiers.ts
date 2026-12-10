/** Demirhane sayısına göre asker aşamaları (0 demirhane = köylü). */
export const TIER_NAMES = ['Köylü', 'Mızrakçı', 'Muhafız', 'Şövalye', 'Paladin'] as const;
export const TIER_COUNT = TIER_NAMES.length;
/** Sayılan demirhane sayısından asker aşaması. */
export const tierFor = (forges: number): number => Math.max(0, Math.min(TIER_COUNT - 1, forges));
