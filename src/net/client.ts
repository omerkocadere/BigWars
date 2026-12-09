/**
 * Tarayıcıdaki çevrimiçi bağlantı. Sahneler arasında tek bağlantı yaşar (lobi → maç → lobi).
 * Sunucu adresi: adresteki ?server=, sonra kayıtlı ayar, yoksa sayfanın makinesindeki 8787.
 */
import { loadSetting, saveSetting } from '../game/settings.ts';
import { PROTOCOL, parseServerMessage, type ClientMessage, type ServerMessage } from './protocol.ts';

export type NetStatus = 'connecting' | 'open' | 'closed';

export const DEFAULT_PORT = 8787;

/** Kullanılacak sunucu adresi. */
export function serverUrl(search = location.search): string {
  const fromQuery = new URLSearchParams(search).get('server');
  if (fromQuery) return normalizeUrl(fromQuery);
  const saved = loadSetting('server');
  if (saved) return saved;
  const host = location.hostname || 'localhost';
  return `ws://${host}:${DEFAULT_PORT}`;
}

/** "192.168.1.5" ya da "oyun.ornek.com:8787" gibi yazımları tam adrese çevirir. */
export function normalizeUrl(text: string): string {
  const s = text.trim();
  if (/^wss?:\/\//i.test(s)) return s;
  if (/^https:\/\//i.test(s)) return `wss://${s.slice(8)}`;
  if (/^http:\/\//i.test(s)) return `ws://${s.slice(7)}`;
  return /:\d+$/.test(s) ? `ws://${s}` : `ws://${s}:${DEFAULT_PORT}`;
}

export function saveServerUrl(url: string): void {
  saveSetting('server', normalizeUrl(url));
}

type Listener = (m: ServerMessage) => void;

export class NetClient {
  readonly url: string;
  status: NetStatus = 'connecting';
  private readonly ws: WebSocket;
  private readonly listeners = new Set<Listener>();
  private readonly statusListeners = new Set<(s: NetStatus) => void>();

  constructor(url: string) {
    this.url = url;
    this.ws = new WebSocket(url);
    this.ws.onopen = () => {
      this.send({ t: 'hello', v: PROTOCOL });
      this.setStatus('open');
    };
    this.ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      const m = parseServerMessage(e.data);
      if (m) for (const l of [...this.listeners]) l(m);
    };
    this.ws.onclose = () => this.setStatus('closed');
    this.ws.onerror = () => this.setStatus('closed');
  }

  send(m: ClientMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** İleti dinleyicisi ekler; dönen işlev kaldırır. */
  listen(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onStatus(l: (s: NetStatus) => void): () => void {
    this.statusListeners.add(l);
    return () => this.statusListeners.delete(l);
  }

  close(): void {
    this.listeners.clear();
    this.ws.close();
    this.setStatus('closed');
  }

  private setStatus(s: NetStatus): void {
    if (this.status === s || this.status === 'closed') return;
    this.status = s;
    for (const l of [...this.statusListeners]) l(s);
  }
}

let current: NetClient | null = null;

/** Açık bağlantı; yoksa ya da koptuysa yenisini açar. */
export function connection(url = serverUrl()): NetClient {
  if (!current || current.status === 'closed' || current.url !== url) {
    current?.close();
    current = new NetClient(url);
  }
  return current;
}

/** Bağlantıyı kapatır (ana menüye dönerken). */
export function disconnect(): void {
  current?.close();
  current = null;
}
