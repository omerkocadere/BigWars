import { NEUTRAL, type PlayerId } from '../core/types.ts';

/**
 * Renkler. Oyuncu her maçta aynı renktedir (mavi); rakipler turuncudan başlar.
 * Mavi–turuncu çifti renk körlüğünde de ayırt edilir.
 */
export const COLOR = {
  you: 0x3d7be0,
  enemies: [0xe8892b, 0xa35bd6, 0x4fb35a],
  neutral: 0x9a9a9a,
  outline: 0x1a1a22,
  ground: 0x2f4a33,
  white: 0xffffff,
  sun: 0xffd23f,
  panel: 0x14161c,
} as const;

export const CSS = {
  you: '#3d7be0',
  enemy: '#e8892b',
  text: '#ffffff',
  dim: '#b8bcc8',
  outline: '#1a1a22',
  /** Koyu zeminde okunacak açık tonlar (alt köşelerdeki çarpanlar). */
  youText: '#8fb8ff',
  enemyText: '#ffb470',
} as const;

/** Bina ya da sıra rengi: tarafsız gri, sen mavi, rakipler sırayla. */
export function ownerColor(owner: PlayerId, you: PlayerId): number {
  if (owner === NEUTRAL) return COLOR.neutral;
  if (owner === you) return COLOR.you;
  const rank = owner < you ? owner - 1 : owner - 2;
  return COLOR.enemies[rank % COLOR.enemies.length];
}
