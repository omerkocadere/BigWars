import { afterEach, describe, expect, it } from 'vitest';
import { PRESETS, simpleBot } from '../ai/SimpleBot.ts';
import { stateHash } from '../core/hash.ts';
import { mulberry32 } from '../core/rng.ts';
import { MatchDriver } from '../net/driver.ts';
import { PROTOCOL, type ServerMessage } from '../net/protocol.ts';
import { startServer, type ServerHandle } from './main.ts';
import { decodeFrame, encodeClientFrame, encodeFrame } from './ws.ts';

/** Node'un yerleşik WebSocket istemcisiyle bağlanan test oyuncusu. */
class TestClient {
  readonly inbox: ServerMessage[] = [];
  private readonly ws: WebSocket;
  private waiters: Array<{ test: (m: ServerMessage) => boolean; done: (m: ServerMessage) => void }> = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as ServerMessage;
      this.inbox.push(m);
      for (const w of [...this.waiters]) {
        if (w.test(m)) {
          this.waiters = this.waiters.filter((x) => x !== w);
          w.done(m);
        }
      }
    };
  }

  static open(port: number): Promise<TestClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      ws.onopen = () => resolve(new TestClient(ws));
      ws.onerror = () => reject(new Error('bağlanamadı'));
    });
  }

  send(m: unknown): void {
    this.ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  }

  /** Koşulu sağlayan ilk iletiyi bekler (gelmişse hemen döner). */
  wait<T extends ServerMessage['t']>(t: T, test: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true, ms = 5000) {
    type M = Extract<ServerMessage, { t: T }>;
    const match = (m: ServerMessage): m is M => m.t === t && test(m as M);
    const seen = this.inbox.find(match);
    if (seen) return Promise.resolve(seen);
    return new Promise<M>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${t} gelmedi`)), ms);
      this.waiters.push({
        test: match,
        done: (m) => {
          clearTimeout(timer);
          resolve(m as M);
        },
      });
    });
  }

  close(): void {
    this.ws.close();
  }
}

let server: ServerHandle | null = null;
const clients: TestClient[] = [];

async function setup(): Promise<number> {
  server = await startServer(0, { host: '127.0.0.1', turnMs: 4, startDelayMs: 20 });
  return server.port;
}

async function join(port: number): Promise<TestClient> {
  const c = await TestClient.open(port);
  clients.push(c);
  c.send({ t: 'hello', v: PROTOCOL });
  await c.wait('welcome');
  return c;
}

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await server?.close();
  server = null;
});

describe('WebSocket çerçeveleri', () => {
  it('maskeli istemci çerçevesi çözülür; uzunluk biçimleri doğru', () => {
    for (const n of [0, 5, 125, 126, 300, 65535, 65536, 70000]) {
      const payload = Buffer.alloc(n, 0x61);
      const frame = encodeClientFrame(0x1, payload, Buffer.from([1, 2, 3, 4]));
      const got = decodeFrame(frame, 100000)!;
      expect(got.used).toBe(frame.length);
      expect(got.frame.payload.equals(payload)).toBe(true);
      expect(got.frame.fin).toBe(true);
    }
    // Eksik çerçeve beklenir; maskesiz ve çok büyük çerçeve reddedilir.
    expect(decodeFrame(encodeClientFrame(0x1, Buffer.alloc(10), Buffer.alloc(4)).subarray(0, 8), 100)).toBeNull();
    expect(() => decodeFrame(encodeFrame(0x1, Buffer.alloc(3)), 100)).toThrow();
    expect(() => decodeFrame(encodeClientFrame(0x1, Buffer.alloc(200), Buffer.alloc(4)), 100)).toThrow();
  });
});

describe('çevrimiçi sunucu', () => {
  it('oda kurulur, kodla katılınır, yanlış sürüm ve yanlış kod reddedilir', async () => {
    const port = await setup();
    const a = await join(port);
    a.send({ t: 'create', mode: 'ffa3' });
    const room = await a.wait('room');
    expect(room.code).toMatch(/^\d{4}$/);
    expect(room.host).toBe(true);
    expect(room.seats.map((s) => s.kind)).toEqual(['human', 'empty', 'empty']);

    const b = await join(port);
    b.send({ t: 'join', code: room.code === '0000' ? '0001' : '0000' });
    expect((await b.wait('error')).reason).toBe('no-room');
    b.send({ t: 'join', code: room.code });
    const seen = await b.wait('room');
    expect(seen.you).toBe(2);
    expect(seen.host).toBe(false);
    b.send({ t: 'start' });
    expect((await b.wait('error', (m) => m.reason === 'not-host')).reason).toBe('not-host');

    const old = await TestClient.open(port);
    clients.push(old);
    old.send({ t: 'hello', v: PROTOCOL + 1 });
    expect((await old.wait('error')).reason).toBe('version');
  });

  it('iki oyuncu aynı turlarla aynı maçı hesaplar; başkası adına komut verilemez', async () => {
    const port = await setup();
    const a = await join(port);
    a.send({ t: 'create', mode: 'ffa3' });
    const { code } = await a.wait('room');
    const b = await join(port);
    b.send({ t: 'join', code });
    await b.wait('room');
    a.send({ t: 'start' });
    const [sa, sb] = await Promise.all([a.wait('start'), b.wait('start')]);
    expect(sa.start.seed).toBe(sb.start.seed);
    expect([sa.start.you, sb.start.you]).toEqual([1, 2]);
    expect(sa.start.seats.map((s) => s.kind)).toEqual(['human', 'human', 'bot']);

    // b, a'nın adına komut yollamaya çalışır: sunucu oyuncuyu b'ye çevirir.
    b.send({ t: 'cmd', cmd: { kind: 'upgrade', player: 1, building: 0 } });
    const TICKS = 600;
    const players = [
      { c: a, d: new MatchDriver(sa.start) },
      { c: b, d: new MatchDriver(sb.start) },
    ];
    await Promise.all(players.map((p) => p.c.wait('turn', (m) => m.n >= TICKS / 2, 15000)));
    for (const p of players) {
      for (const m of p.c.inbox) if (m.t === 'turn') p.d.receive(m.n, m.cmds, m.left);
    }
    const spoof = a.inbox.find((m) => m.t === 'turn' && m.cmds.some((c) => c.kind === 'upgrade'));
    expect(spoof?.t === 'turn' && spoof.cmds.find((c) => c.kind === 'upgrade')!.player).toBe(2);
    for (const p of players) {
      while (p.d.world.tick < TICKS && p.d.step()) {
        /* turlar elde */
      }
      expect(p.d.world.tick).toBe(TICKS);
    }
    expect(stateHash(players[0].d.world)).toBe(stateHash(players[1].d.world));
    expect(players[0].d.hashes).toEqual(players[1].d.hashes);
  });

  it('maç sürerken komutlar her iki istemcide aynı adımda uygulanır', async () => {
    const port = await setup();
    const a = await join(port);
    a.send({ t: 'create', mode: 'duel' });
    const { code } = await a.wait('room');
    const b = await join(port);
    b.send({ t: 'join', code });
    await b.wait('room');
    a.send({ t: 'start' });
    const [sa, sb] = await Promise.all([a.wait('start'), b.wait('start')]);
    const da = new MatchDriver(sa.start);
    const db = new MatchDriver(sb.start);
    const hands = [simpleBot(PRESETS.saldirgan)(mulberry32(5)), simpleBot(PRESETS.ekonomist)(mulberry32(6))];
    // Gerçek oyun gibi: turlar geldikçe ilerle, düşünme adımlarında elin komutlarını yolla.
    const pump = async (c: TestClient, d: MatchDriver, hand: (typeof hands)[number], me: number) => {
      let read = 0;
      while (d.world.tick < 400) {
        while (read < c.inbox.length) {
          const m = c.inbox[read++];
          if (m.t === 'turn') d.receive(m.n, m.cmds, m.left);
        }
        while (d.ready && d.world.tick < 400) {
          if (d.world.tick % 20 === 0 && d.world.players[me].alive) {
            for (const cmd of hand.think(d.world, me)) c.send({ t: 'cmd', cmd });
          }
          d.step();
        }
        await new Promise((r) => setTimeout(r, 2));
      }
    };
    await Promise.all([pump(a, da, hands[0], 1), pump(b, db, hands[1], 2)]);
    expect(da.world.log.length).toBeGreaterThan(0);
    expect(da.world.log).toEqual(db.world.log);
    expect(stateHash(da.world)).toBe(stateHash(db.world));
  });

  it('ayrılan oyuncunun yerine herkeste aynı turda bot geçer; uyumsuz özet bildirilir', async () => {
    const port = await setup();
    const a = await join(port);
    a.send({ t: 'create', mode: 'duel' });
    const { code } = await a.wait('room');
    const b = await join(port);
    b.send({ t: 'join', code });
    await b.wait('room');
    a.send({ t: 'start' });
    const sa = await a.wait('start');
    await a.wait('turn', (m) => m.n >= 5);
    b.send({ t: 'leave' });
    const left = await a.wait('turn', (m) => (m.left ?? []).includes(2));
    const d = new MatchDriver(sa.start);
    for (const m of a.inbox) if (m.t === 'turn') d.receive(m.n, m.cmds, m.left);
    while (d.world.tick < (left.n + 1) * 2 && d.step()) {
      /* ayrılma turuna kadar */
    }
    expect(d.isBot(2)).toBe(true);
    expect(d.isBot(1)).toBe(false);

    // Tek kişi kaldı; yine de iki farklı özet gelirse uyumsuzluk bildirilir.
    const c = await join(port);
    c.send({ t: 'create', mode: 'duel' });
    const room2 = await c.wait('room');
    const e = await join(port);
    e.send({ t: 'join', code: room2.code });
    await e.wait('room');
    c.send({ t: 'start' });
    await c.wait('turn', (m) => m.n >= 1);
    c.send({ t: 'hash', tick: 100, h: 1 });
    e.send({ t: 'hash', tick: 100, h: 2 });
    expect((await c.wait('desync')).tick).toBe(100);
    expect((await e.wait('desync')).tick).toBe(100);
  });

  it('çok hızlı ileti yollayan bağlantı kapatılır', async () => {
    const port = await setup();
    const a = await join(port);
    const closed = new Promise<void>((resolve) => {
      (a as unknown as { ws: WebSocket }).ws.onclose = () => resolve();
    });
    for (let i = 0; i < 100; i++) a.send({ t: 'leave' });
    await closed;
  });
});
