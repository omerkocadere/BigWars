/**
 * Bağımlılıksız, küçük WebSocket sunucusu (RFC 6455): yalnızca metin iletileri.
 * `node:http` sunucusunun `upgrade` olayına bağlanır.
 *
 * Desteklenen: el sıkışma, maskeli istemci çerçeveleri, parçalı iletiler, ping/pong, kapanış,
 * ileti boyu sınırı. Sıkıştırma (permessage-deflate) yok; tarayıcı bunu istemezse sorun olmaz.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const OP = { cont: 0x0, text: 0x1, binary: 0x2, close: 0x8, ping: 0x9, pong: 0xa } as const;

export interface WsOptions {
  /** Bir iletinin en büyük boyu (bayt); aşan bağlantı kapanır. */
  readonly maxMessage: number;
  /** Bu kadar süre ses gelmezse bağlantı düşer (ms). */
  readonly idleMs?: number;
}

/** El sıkışmanın kabul anahtarı. */
export function acceptKey(key: string): string {
  return createHash('sha1')
    .update(key + GUID)
    .digest('base64');
}

/** Sunucudan istemciye çerçeve (maskesiz). */
export function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  const head = len < 126 ? 2 : len < 65536 ? 4 : 10;
  const out = Buffer.alloc(head + len);
  out[0] = 0x80 | opcode;
  if (len < 126) {
    out[1] = len;
  } else if (len < 65536) {
    out[1] = 126;
    out.writeUInt16BE(len, 2);
  } else {
    out[1] = 127;
    out.writeBigUInt64BE(BigInt(len), 2);
  }
  payload.copy(out, head);
  return out;
}

/** İstemciden sunucuya çerçeve (maskeli); testler ve araçlar için. */
export function encodeClientFrame(opcode: number, payload: Buffer, mask: Buffer): Buffer {
  const plain = encodeFrame(opcode, payload);
  const head = plain.length - payload.length;
  const out = Buffer.alloc(plain.length + 4);
  plain.copy(out, 0, 0, head);
  out[1] |= 0x80;
  mask.copy(out, head);
  for (let i = 0; i < payload.length; i++) out[head + 4 + i] = payload[i] ^ mask[i & 3];
  return out;
}

export interface Frame {
  readonly fin: boolean;
  readonly opcode: number;
  readonly payload: Buffer;
}

/**
 * Tampondaki ilk çerçeveyi çözer. Eksikse null; bozuksa hata atar. `used`: tüketilen bayt.
 */
export function decodeFrame(buf: Buffer, maxPayload: number): { frame: Frame; used: number } | null {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  if ((buf[0] & 0x70) !== 0) throw new Error('rsv');
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let at = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    at = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    const big = buf.readBigUInt64BE(2);
    if (big > BigInt(maxPayload)) throw new Error('too-big');
    len = Number(big);
    at = 10;
  }
  if (len > maxPayload) throw new Error('too-big');
  if (!masked) throw new Error('unmasked'); // istemci çerçeveleri maskeli olmalı
  if (buf.length < at + 4 + len) return null;
  const mask = buf.subarray(at, at + 4);
  at += 4;
  const payload = Buffer.alloc(len);
  for (let i = 0; i < len; i++) payload[i] = buf[at + i] ^ mask[i & 3];
  return { frame: { fin, opcode, payload }, used: at + len };
}

/** Tek bir WebSocket bağlantısı. */
export class WsConnection {
  onMessage: (text: string) => void = () => {};
  onClose: () => void = () => {};
  private readonly socket: Duplex;
  private readonly opts: WsOptions;
  private buf: Buffer = Buffer.alloc(0);
  private parts: Buffer[] = [];
  private partsLen = 0;
  private closed = false;
  private lastSeen = Date.now();

  constructor(socket: Duplex, opts: WsOptions) {
    this.socket = socket;
    this.opts = opts;
    socket.on('data', (chunk: Buffer) => this.data(chunk));
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
  }

  get open(): boolean {
    return !this.closed;
  }

  send(text: string): void {
    if (this.closed) return;
    this.socket.write(encodeFrame(OP.text, Buffer.from(text, 'utf8')));
  }

  /** Canlılık denetimi: uzun süre ses yoksa kapatır, yoksa ping atar. */
  heartbeat(now: number): void {
    if (this.closed) return;
    if (this.opts.idleMs !== undefined && now - this.lastSeen > this.opts.idleMs) {
      this.close(1001);
      return;
    }
    this.socket.write(encodeFrame(OP.ping, Buffer.alloc(0)));
  }

  close(code = 1000): void {
    if (this.closed) return;
    const body = Buffer.alloc(2);
    body.writeUInt16BE(code, 0);
    this.socket.write(encodeFrame(OP.close, body));
    this.socket.end();
    this.finish();
  }

  private data(chunk: Buffer): void {
    this.lastSeen = Date.now();
    this.buf = this.buf.length === 0 ? chunk : Buffer.concat([this.buf, chunk]);
    try {
      for (;;) {
        const got = decodeFrame(this.buf, this.opts.maxMessage);
        if (!got) break;
        this.buf = this.buf.subarray(got.used);
        this.frame(got.frame);
        if (this.closed) return;
      }
    } catch {
      this.close(1002); // protokol hatası ya da çok büyük ileti
    }
  }

  private frame(f: Frame): void {
    switch (f.opcode) {
      case OP.ping:
        this.socket.write(encodeFrame(OP.pong, f.payload));
        return;
      case OP.pong:
        return;
      case OP.close:
        this.close(1000);
        return;
      case OP.text:
      case OP.binary:
      case OP.cont: {
        if (f.opcode !== OP.cont) {
          this.parts = [];
          this.partsLen = 0;
        }
        this.parts.push(f.payload);
        this.partsLen += f.payload.length;
        if (this.partsLen > this.opts.maxMessage) throw new Error('too-big');
        if (f.fin) {
          const text = Buffer.concat(this.parts).toString('utf8');
          this.parts = [];
          this.partsLen = 0;
          this.onMessage(text);
        }
        return;
      }
      default:
        throw new Error('opcode');
    }
  }

  private finish(): void {
    if (this.closed) return;
    this.closed = true;
    this.socket.destroy();
    this.onClose();
  }
}

/**
 * HTTP yükseltme isteğini WebSocket'e çevirir. Geçersiz istekte bağlantıyı kapatır ve null döner.
 */
export function upgrade(req: IncomingMessage, socket: Duplex, opts: WsOptions): WsConnection | null {
  const key = req.headers['sec-websocket-key'];
  const isWs = (req.headers.upgrade ?? '').toLowerCase() === 'websocket';
  if (!isWs || typeof key !== 'string' || key.length < 16) {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return null;
  }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`,
  );
  return new WsConnection(socket, opts);
}
