/**
 * Odalar ve tur saati. Sunucu oyunu hesaplamaz: odayı kurar, komutları toplar, her TURN_MS'de
 * bir tur yayınlar ve istemcilerin durum özetlerini karşılaştırır. Ağdan bağımsızdır: bir
 * bağlantı yalnızca `send` ve `close` bilir (testte sahte bağlantı kullanılabilir).
 */
import { MODES, type ModeId } from '../content/modes.ts';
import type { Command, PlayerId } from '../core/types.ts';
import {
  CODE_LENGTH,
  PROTOCOL,
  START_DELAY_MS,
  TURN_MS,
  parseClientMessage,
  seatOrder,
  type ClientMessage,
  type ErrorReason,
  type Seat,
  type ServerMessage,
} from '../net/protocol.ts';

export interface Peer {
  send(text: string): void;
  close(): void;
}

export interface LobbyOptions {
  readonly maxRooms: number;
  /** Bir bağlantının saniyede gönderebileceği en çok ileti; aşan kapatılır. */
  readonly maxPerSecond: number;
  readonly random: () => number;
  readonly now: () => number;
  /** Tur aralığı ve başlangıç geri sayımı (ms); testler kısaltır. */
  readonly turnMs?: number;
  readonly startDelayMs?: number;
}

interface Client {
  readonly peer: Peer;
  hello: boolean;
  room: Room | null;
  player: PlayerId;
  over: boolean;
  /** Hız sınırı: bu saniyedeki ileti sayısı. */
  windowStart: number;
  count: number;
}

interface Room {
  readonly code: string;
  readonly mode: ModeId;
  /** Yer başına bağlantı (oyuncu kimliği = indeks + 1). Maç başlayınca ayrılanın yeri null olur. */
  readonly seats: Array<Client | null>;
  host: Client | null;
  state: 'lobby' | 'countdown' | 'playing';
  turn: number;
  pending: Command[];
  left: PlayerId[];
  /** Adım → ilk gelen özet. */
  readonly hashes: Map<number, number>;
  desynced: boolean;
  timers: Array<ReturnType<typeof setTimeout>>;
  interval: ReturnType<typeof setInterval> | null;
}

export class Lobby {
  private readonly opts: LobbyOptions;
  private readonly rooms = new Map<string, Room>();
  private readonly clients = new Set<Client>();

  constructor(opts: LobbyOptions) {
    this.opts = opts;
  }

  get stats(): { rooms: number; clients: number; playing: number } {
    let playing = 0;
    for (const r of this.rooms.values()) if (r.state !== 'lobby') playing++;
    return { rooms: this.rooms.size, clients: this.clients.size, playing };
  }

  /** Yeni bağlantı; dönen nesnenin `message` ve `closed` yöntemleri bağlantıdan çağrılır. */
  connect(peer: Peer): { message(text: string): void; closed(): void } {
    const c: Client = { peer, hello: false, room: null, player: 0, over: false, windowStart: this.opts.now(), count: 0 };
    this.clients.add(c);
    return {
      message: (text) => this.message(c, text),
      closed: () => this.disconnect(c),
    };
  }

  /** Sunucu kapanırken: bütün odaları durdur. */
  shutdown(): void {
    for (const r of this.rooms.values()) this.stopRoom(r);
    this.rooms.clear();
  }

  private message(c: Client, text: string): void {
    const now = this.opts.now();
    if (now - c.windowStart >= 1000) {
      c.windowStart = now;
      c.count = 0;
    }
    if (++c.count > this.opts.maxPerSecond) {
      c.peer.close();
      return;
    }
    const m = parseClientMessage(text);
    if (!m) {
      this.error(c, 'bad-message');
      return;
    }
    if (!c.hello && m.t !== 'hello') {
      this.error(c, 'bad-message');
      return;
    }
    this.handle(c, m);
  }

  private handle(c: Client, m: ClientMessage): void {
    switch (m.t) {
      case 'hello':
        if (m.v !== PROTOCOL) {
          this.error(c, 'version');
          c.peer.close();
          return;
        }
        c.hello = true;
        this.send(c, { t: 'welcome', v: PROTOCOL });
        return;
      case 'create':
        this.leave(c);
        this.create(c, m.mode);
        return;
      case 'join':
        this.leave(c);
        this.join(c, m.code);
        return;
      case 'leave':
        this.leave(c);
        return;
      case 'start':
        this.start(c);
        return;
      case 'cmd': {
        const r = c.room;
        // Geri sayımda verilen komut ilk tura girer.
        if (!r || r.state === 'lobby') return;
        r.pending.push({ ...m.cmd, player: c.player }); // başkası adına komut verilemez
        return;
      }
      case 'hash': {
        const r = c.room;
        if (!r || r.state !== 'playing' || r.desynced) return;
        const seen = r.hashes.get(m.tick);
        if (seen === undefined) {
          r.hashes.set(m.tick, m.h);
          if (r.hashes.size > 64) r.hashes.delete(r.hashes.keys().next().value!);
        } else if (seen !== m.h) {
          r.desynced = true;
          this.broadcast(r, { t: 'desync', tick: m.tick });
        }
        return;
      }
      case 'over': {
        c.over = true;
        const r = c.room;
        if (r && r.seats.every((s) => s === null || s.over)) this.closeRoom(r);
        return;
      }
    }
  }

  private create(c: Client, mode: ModeId): void {
    if (this.rooms.size >= this.opts.maxRooms) {
      this.error(c, 'busy');
      return;
    }
    let code = '';
    do {
      code = String(Math.floor(this.opts.random() * 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
    } while (this.rooms.has(code));
    const room: Room = {
      code,
      mode,
      seats: Array.from({ length: MODES[mode].map.players }, () => null),
      host: c,
      state: 'lobby',
      turn: 0,
      pending: [],
      left: [],
      hashes: new Map(),
      desynced: false,
      timers: [],
      interval: null,
    };
    this.rooms.set(code, room);
    this.seat(room, c);
    this.sendRoom(room);
  }

  private join(c: Client, code: string): void {
    const room = this.rooms.get(code);
    if (!room) return this.error(c, 'no-room');
    if (room.state !== 'lobby') return this.error(c, 'started');
    if (!this.seat(room, c)) return this.error(c, 'room-full');
    this.sendRoom(room);
  }

  /** Bağlantıyı odanın sıradaki boş yerine oturtur. */
  private seat(room: Room, c: Client): boolean {
    const free = seatOrder(room.mode).find((i) => room.seats[i] === null);
    if (free === undefined) return false;
    room.seats[free] = c;
    c.room = room;
    c.player = free + 1;
    c.over = false;
    return true;
  }

  private start(c: Client): void {
    const r = c.room;
    if (!r) return this.error(c, 'no-room');
    if (r.host !== c) return this.error(c, 'not-host');
    if (r.state !== 'lobby') return this.error(c, 'started');
    r.state = 'countdown';
    const seed = Math.floor(this.opts.random() * 2 ** 31);
    const seats = this.seatList(r, true);
    const delay = this.opts.startDelayMs ?? START_DELAY_MS;
    for (const s of r.seats) {
      if (s) this.send(s, { t: 'start', start: { mode: r.mode, seed, seats, you: s.player }, inMs: delay });
    }
    r.timers.push(
      setTimeout(() => {
        r.state = 'playing';
        r.interval = setInterval(() => this.tick(r), this.opts.turnMs ?? TURN_MS);
      }, delay),
    );
  }

  /** Bir tur: toplanan komutlar ve ayrılanlar herkese gider. */
  private tick(r: Room): void {
    const msg: ServerMessage =
      r.left.length > 0 ? { t: 'turn', n: r.turn, cmds: r.pending, left: r.left } : { t: 'turn', n: r.turn, cmds: r.pending };
    this.broadcast(r, msg);
    r.turn++;
    r.pending = [];
    r.left = [];
  }

  private leave(c: Client): void {
    const r = c.room;
    if (!r) return;
    const i = r.seats.indexOf(c);
    if (i >= 0) r.seats[i] = null;
    c.room = null;
    const humans = r.seats.filter((s): s is Client => s !== null);
    if (humans.length === 0) {
      this.closeRoom(r);
      return;
    }
    if (r.state === 'lobby') {
      if (r.host === c) r.host = humans[0];
      this.sendRoom(r);
    } else {
      // Maç sürerken ayrılanın yerine bot geçer; herkes bunu aynı turda uygular.
      r.left.push(c.player);
      if (humans.every((s) => s.over)) this.closeRoom(r);
    }
  }

  private disconnect(c: Client): void {
    this.leave(c);
    this.clients.delete(c);
  }

  private closeRoom(r: Room): void {
    this.stopRoom(r);
    this.rooms.delete(r.code);
    for (const s of r.seats) {
      if (s) {
        s.room = null;
        this.send(s, { t: 'closed' });
      }
    }
  }

  private stopRoom(r: Room): void {
    for (const t of r.timers) clearTimeout(t);
    r.timers = [];
    if (r.interval) clearInterval(r.interval);
    r.interval = null;
  }

  /** Yerlerin ekrandaki listesi; `filled`: maç başlarken boş yerler bot olur. */
  private seatList(r: Room, filled: boolean): Seat[] {
    return r.seats.map((s, i) =>
      s ? { kind: 'human', name: `Oyuncu ${i + 1}` } : filled ? { kind: 'bot', name: 'Bot' } : { kind: 'empty', name: 'Boş (bot)' },
    );
  }

  private sendRoom(r: Room): void {
    const seats = this.seatList(r, false);
    for (const s of r.seats) {
      if (s) this.send(s, { t: 'room', code: r.code, mode: r.mode, seats, you: s.player, host: r.host === s });
    }
  }

  private broadcast(r: Room, m: ServerMessage): void {
    const text = JSON.stringify(m);
    for (const s of r.seats) if (s) s.peer.send(text);
  }

  private send(c: Client, m: ServerMessage): void {
    c.peer.send(JSON.stringify(m));
  }

  private error(c: Client, reason: ErrorReason): void {
    this.send(c, { t: 'error', reason });
  }
}
