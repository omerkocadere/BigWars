/**
 * BigWars çevrimiçi sunucusu. Bağımlılık yok: `node src/server/main.ts` (Node 22.6+ tür
 * bilgisini kendisi atar). Ayarlar: PORT (8787), HOST (0.0.0.0).
 *
 * - `GET /` : durum (oda ve bağlantı sayısı, JSON).
 * - WebSocket: aynı adres. İletiler src/net/protocol.ts'de.
 */
import { createServer } from 'node:http';
import { MAX_MESSAGE } from '../net/protocol.ts';
import { Lobby } from './rooms.ts';
import { upgrade, type WsConnection } from './ws.ts';

export interface ServerHandle {
  readonly port: number;
  close(): Promise<void>;
}

const MAX_CONNECTIONS = 2000;
const HEARTBEAT_MS = 15000;
const IDLE_MS = 45000;

export interface ServerOptions {
  readonly host?: string;
  readonly log?: (s: string) => void;
  /** Tur aralığı ve başlangıç geri sayımı (ms); testler kısaltır. */
  readonly turnMs?: number;
  readonly startDelayMs?: number;
}

/** Sunucuyu başlatır; `port` 0 ise boş bir kapı seçilir (testler). */
export function startServer(port: number, opts: ServerOptions = {}): Promise<ServerHandle> {
  const host = opts.host ?? '0.0.0.0';
  const log = opts.log ?? (() => {});
  const lobby = new Lobby({
    maxRooms: 500,
    maxPerSecond: 60,
    random: Math.random,
    now: Date.now,
    turnMs: opts.turnMs,
    startDelayMs: opts.startDelayMs,
  });
  const conns = new Set<WsConnection>();

  const http = createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ name: 'BigWars', ...lobby.stats }));
      return;
    }
    res.writeHead(404).end();
  });

  http.on('upgrade', (req, socket) => {
    if (conns.size >= MAX_CONNECTIONS) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      return;
    }
    const ws = upgrade(req, socket, { maxMessage: MAX_MESSAGE, idleMs: IDLE_MS });
    if (!ws) return;
    conns.add(ws);
    const peer = lobby.connect({ send: (t) => ws.send(t), close: () => ws.close(1008) });
    ws.onMessage = (text) => peer.message(text);
    ws.onClose = () => {
      conns.delete(ws);
      peer.closed();
    };
  });

  const beat = setInterval(() => {
    const now = Date.now();
    for (const c of conns) c.heartbeat(now);
  }, HEARTBEAT_MS);

  return new Promise((resolve) => {
    http.listen(port, host, () => {
      const address = http.address();
      const actual = typeof address === 'object' && address ? address.port : port;
      log(`BigWars sunucusu ${host}:${actual} adresinde`);
      resolve({
        port: actual,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(beat);
            lobby.shutdown();
            for (const c of conns) c.close(1001);
            http.close(() => done());
          }),
      });
    });
  });
}

// Doğrudan çalıştırılınca (node src/server/main.ts) dinlemeye başla.
if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '0.0.0.0';
  void startServer(port, { host, log: (s) => console.log(s) });
}
