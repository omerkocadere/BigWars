/**
 * Çevrimiçi maçın iletileri (sunucu ve istemci ortak kullanır).
 *
 * Model: belirlenimci adım adım ilerleme (lockstep). Sunucu oyunu hesaplamaz; odaları kurar,
 * oyuncuların komutlarını toplar ve her TURN_MS'de bir "tur" yayınlar. Tur n'nin komutları
 * n × TURN_TICKS adımının başında, sunucunun verdiği sırayla uygulanır. Her istemci aynı
 * tohum, aynı harita, aynı botlar ve aynı komutlarla aynı dünyayı hesaplar; ara sıra durum
 * özetleri karşılaştırılır.
 */
import { BUILDING_TYPES, SEND_PERCENTS, type Command, type PlayerId } from '../core/types.ts';
import { MODES, isModeId, type ModeId } from '../content/modes.ts';

/** İletişim sürümü: istemci ve sunucu aynı olmalı. */
export const PROTOCOL = 1;
/** Bir tur kaç adım (saniyede 20 adım: tur 100 ms). */
export const TURN_TICKS = 2;
export const TURN_MS = 100;
/** Botların kaç adımda bir düşündüğü (yerel maçla aynı). */
export const THINK_EVERY = 10;
/** İstemciler bu kadar adımda bir durum özetini gönderir. */
export const HASH_EVERY = 100;
/** Oda kodu: 4 rakam. */
export const CODE_LENGTH = 4;
/** Bir iletinin en büyük boyu (bayt). */
export const MAX_MESSAGE = 4096;
/** Maç başlamadan önce geri sayım. */
export const START_DELAY_MS = 3000;

export type BotPreset = 'ekonomist' | 'saldirgan';

/** Odadaki bir yer: insan ya da bot. `name` ekranda görünür. */
export interface Seat {
  readonly kind: 'human' | 'bot' | 'empty';
  readonly name: string;
}

/** Maç başlangıcı: herkes aynı veriyle aynı dünyayı kurar. */
export interface StartInfo {
  readonly mode: ModeId;
  readonly seed: number;
  /** Oyuncu kimliği = indeks + 1. Boş yerlere bot oturur. */
  readonly seats: readonly Seat[];
  /** Bu istemcinin oyuncu kimliği. */
  readonly you: PlayerId;
}

// ---------------------------------------------------------------- istemciden sunucuya

export type ClientMessage =
  | { t: 'hello'; v: number }
  | { t: 'create'; mode: ModeId }
  | { t: 'join'; code: string }
  | { t: 'leave' }
  | { t: 'start' }
  | { t: 'cmd'; cmd: Command }
  | { t: 'hash'; tick: number; h: number }
  | { t: 'over' };

// ---------------------------------------------------------------- sunucudan istemciye

export type ServerMessage =
  | { t: 'welcome'; v: number }
  | { t: 'room'; code: string; mode: ModeId; seats: Seat[]; you: PlayerId; host: boolean }
  | { t: 'error'; reason: ErrorReason }
  | { t: 'start'; start: StartInfo; inMs: number }
  /** Tur: sırayla uygulanacak komutlar; `left`: bu turda ayrılan oyuncular (bota döner). */
  | { t: 'turn'; n: number; cmds: Command[]; left?: PlayerId[] }
  | { t: 'desync'; tick: number }
  | { t: 'closed' };

export type ErrorReason = 'version' | 'no-room' | 'room-full' | 'started' | 'not-host' | 'bad-message' | 'busy';

/** Hata nedenlerinin Türkçe karşılığı (ekranda). */
export const ERROR_TEXT: Record<ErrorReason, string> = {
  version: 'Oyun sürümü sunucuyla uyuşmuyor; oyunu güncelle.',
  'no-room': 'Bu kodla oda yok.',
  'room-full': 'Oda dolu.',
  started: 'Bu odada maç başladı.',
  'not-host': 'Maçı yalnızca odayı kuran başlatır.',
  'bad-message': 'Geçersiz ileti.',
  busy: 'Sunucu dolu, biraz sonra dene.',
};

/**
 * Odaya katılanların oturduğu yer sırası. 2v2'de ilk iki kişi aynı takımda (1 ve 3), sonraki
 * ikisi karşı takımda; böylece iki arkadaş birlikte botlara karşı da oynayabilir.
 */
export function seatOrder(mode: ModeId): number[] {
  const n = MODES[mode].map.players;
  if (mode === 'team2v2') return [0, 2, 1, 3];
  return Array.from({ length: n }, (_, i) => i);
}

// ---------------------------------------------------------------- doğrulama

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/**
 * Oyuncu komutunun biçimini denetler (kurallara uygunluğunu çekirdek denetler). `player`
 * alanı sunucuda göndericinin kimliğiyle değiştirilir; burada yalnızca biçim önemli.
 */
export function parseCommand(v: unknown): Command | null {
  if (!isObject(v)) return null;
  const player = v.player;
  if (!isInt(player, 1, 4)) return null;
  switch (v.kind) {
    case 'send': {
      const from = v.from;
      if (!Array.isArray(from) || from.length === 0 || from.length > 64) return null;
      if (!from.every((id) => isInt(id, 0, 255))) return null;
      if (!isInt(v.to, 0, 255)) return null;
      const percent = SEND_PERCENTS.find((p) => p === v.percent);
      if (percent === undefined) return null;
      return { kind: 'send', player, from: from as number[], to: v.to, percent };
    }
    case 'upgrade':
      return isInt(v.building, 0, 255) ? { kind: 'upgrade', player, building: v.building } : null;
    case 'convert': {
      const to = BUILDING_TYPES.find((t) => t === v.to);
      return isInt(v.building, 0, 255) && to ? { kind: 'convert', player, building: v.building, to } : null;
    }
    default:
      return null;
  }
}

/** Sunucunun aldığı iletiyi çözer; bozuksa null. */
export function parseClientMessage(text: string): ClientMessage | null {
  if (text.length > MAX_MESSAGE) return null;
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  switch (v.t) {
    case 'hello':
      return isInt(v.v, 0, 1e6) ? { t: 'hello', v: v.v } : null;
    case 'create':
      return typeof v.mode === 'string' && isModeId(v.mode) ? { t: 'create', mode: v.mode } : null;
    case 'join':
      return typeof v.code === 'string' && /^\d{4}$/.test(v.code) ? { t: 'join', code: v.code } : null;
    case 'leave':
    case 'start':
    case 'over':
      return { t: v.t };
    case 'cmd': {
      const cmd = parseCommand(v.cmd);
      return cmd ? { t: 'cmd', cmd } : null;
    }
    case 'hash':
      return isInt(v.tick, 0, 1e9) && isInt(v.h, 0, 0xffffffff) ? { t: 'hash', tick: v.tick, h: v.h } : null;
    default:
      return null;
  }
}

/** İstemcinin aldığı ileti. Sunucuya güvenilir ama biçim yine de denetlenir. */
export function parseServerMessage(text: string): ServerMessage | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(v) || typeof v.t !== 'string') return null;
  switch (v.t) {
    case 'turn': {
      if (!isInt(v.n, 0, 1e9) || !Array.isArray(v.cmds)) return null;
      const cmds: Command[] = [];
      for (const c of v.cmds) {
        const cmd = parseCommand(c);
        if (!cmd) return null;
        cmds.push(cmd);
      }
      const left = Array.isArray(v.left) ? v.left.filter((p): p is number => isInt(p, 1, 4)) : undefined;
      return left && left.length > 0 ? { t: 'turn', n: v.n, cmds, left } : { t: 'turn', n: v.n, cmds };
    }
    case 'welcome':
    case 'room':
    case 'error':
    case 'start':
    case 'desync':
    case 'closed':
      return v as ServerMessage;
    default:
      return null;
  }
}
