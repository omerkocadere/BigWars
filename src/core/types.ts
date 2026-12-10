/** Çekirdeğin ortak tipleri. Kurallar: docs/kurallar.md */

export type BuildingType = 'village' | 'tower' | 'forge';
export const BUILDING_TYPES: readonly BuildingType[] = ['village', 'tower', 'forge'];

/** 0 = tarafsız, 1.. = oyuncular. */
export type PlayerId = number;
export const NEUTRAL: PlayerId = 0;
/** Bir maçta en çok oyuncu (K12.1). */
export const MAX_PLAYERS = 4;

/** Harita dosyasındaki bina. */
export interface MapBuilding {
  type: BuildingType;
  level: number;
  owner: PlayerId;
  units: number;
  x: number;
  y: number;
}

/** Harita dosyası (src/content/maps/*.json). */
export interface MapData {
  name: string;
  /** Oyuncuya gösterilen ad. */
  title?: string;
  width: number;
  height: number;
  /** Oyuncu sayısı (tarafsız hariç). */
  players: number;
  /**
   * Haritanın simetri merkezi; yoksa harita ortası. Yol tam bir binanın üstünden geçiyorsa bu
   * yana dolanır (K5.5). Üç oyunculu haritada üçgenin merkezidir.
   */
  center?: { x: number; y: number };
  /** Zemin teması (yalnızca görünüş; kurallara etkisi yok): meadow, autumn, winter, steppe. */
  theme?: string;
  /**
   * Yükseltiler (yalnızca görünüş): `h` > 0 yayla (kenarında kayalık yamaç), `h` < 0 çukur.
   * Kenarı dalgalı bir elips; `h` ekrandaki yamaç yüksekliği.
   */
  relief?: Relief[];
  /** Haritanın simetrisi (adalet testleri buna göre denetler). */
  symmetry?: 'mirror-x' | 'point' | 'rotate-3' | 'mirror-xy';
  buildings: MapBuilding[];
}

export interface Relief {
  x: number;
  y: number;
  rx: number;
  ry: number;
  h: number;
}

export const SEND_PERCENTS = [25, 50, 75, 100] as const;
export type SendPercent = (typeof SEND_PERCENTS)[number];

/** Oyuncu, bot ve ileride ağ aynı komutları kullanır (K11). */
export type Command =
  | { kind: 'send'; player: PlayerId; from: readonly number[]; to: number; percent: SendPercent }
  | { kind: 'upgrade'; player: PlayerId; building: number }
  | { kind: 'convert'; player: PlayerId; building: number; to: BuildingType };

export type CommandError =
  | 'game-over'
  | 'unknown-player'
  | 'unknown-building'
  | 'not-owner'
  | 'same-building'
  | 'bad-percent'
  | 'no-units'
  | 'busy'
  | 'not-upgradable'
  | 'max-level'
  | 'not-enough-units'
  | 'same-type';

export type CommandResult = { ok: true } | { ok: false; error: CommandError };

/** Ekran ve testler için olaylar. Yalnızca `recordEvents` açıksa toplanır. */
export type GameEvent =
  | { kind: 'depart'; row: number; from: number; to: number; size: number }
  | { kind: 'arrive'; row: number; building: number; size: number }
  | { kind: 'capture'; building: number; from: PlayerId; to: PlayerId }
  | { kind: 'shot'; tower: number; row: number }
  | { kind: 'taskDone'; building: number }
  | { kind: 'eliminated'; player: PlayerId }
  | { kind: 'gameOver'; winner: PlayerId | null; team: number | null };
