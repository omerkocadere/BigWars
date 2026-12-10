import * as Phaser from 'phaser';
import { MODE_IDS, MODES, isModeId, type ModeId } from '../content/modes.ts';
import { connection, disconnect, normalizeUrl, saveServerUrl, serverUrl, type NetClient } from '../net/client.ts';
import { CODE_LENGTH, ERROR_TEXT, type Seat, type ServerMessage, type StartInfo } from '../net/protocol.ts';
import { buildAtlas } from './art.ts';
import { addGround } from './ground.ts';
import { DEPTH, fitView, VIEW } from './layout.ts';
import { COLOR, CSS } from './palette.ts';
import { loadSetting, saveSetting } from './settings.ts';
import { sound } from './sound.ts';
import { Backing, PanelButton, textStyle } from './ui.ts';

/** Maç sahnesine giden çevrimiçi başlangıç. */
export interface OnlineStart {
  readonly online: StartInfo;
}

type Part = { destroy(): void };

/**
 * Çevrimiçi lobi: oda kur (maç türüyle), kodla katıl, odada bekle, kurucu başlatır.
 * Boş yerlere bot oturur. Ekranlar: giriş, tuş takımı (oda kodu), oda.
 */
export class OnlineScene extends Phaser.Scene {
  private net!: NetClient;
  private mode: ModeId = 'duel';
  private parts: Part[] = [];
  private status!: Phaser.GameObjects.Text;
  private unlisten: Array<() => void> = [];
  private code = '';

  constructor() {
    super('online');
  }

  create(): void {
    buildAtlas(this);
    fitView(this);
    // Ana menünün zemini binaların yerini boş bırakır; lobinin kendi zemini olsun.
    addGround(this, 'lobby', []);
    sound.startMusic('menu');
    const saved = loadSetting('mode') ?? '';
    this.mode = isModeId(saved) ? saved : 'duel';
    this.add.text(VIEW.w / 2, 64, 'Çevrimiçi', textStyle(56, CSS.sunText)).setOrigin(0.5).setDepth(DEPTH.hud);
    new Backing(this, DEPTH.hud, 0x10141b, 0.5).place(VIEW.w / 2 - 440, 112, 880, 590);
    this.status = this.add.text(VIEW.w / 2, 676, '', textStyle(18, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.parts = [];
    this.unlisten = [];
    this.connect();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const u of this.unlisten) u();
      this.unlisten = [];
    });
    this.showHome();
  }

  private connect(): void {
    for (const u of this.unlisten) u();
    this.net = connection(serverUrl());
    this.unlisten = [this.net.listen((m) => this.message(m)), this.net.onStatus(() => this.showStatus())];
    this.showStatus();
  }

  private showStatus(note?: string): void {
    const s = this.net.status;
    const state = s === 'open' ? 'bağlı' : s === 'connecting' ? 'bağlanıyor…' : 'bağlanamadı';
    this.status.setText(note ?? `Sunucu: ${this.net.url} · ${state}`).setColor(s === 'closed' ? CSS.enemyText : CSS.dim);
  }

  private message(m: ServerMessage): void {
    switch (m.t) {
      case 'room':
        this.showRoom(m.code, m.mode, m.seats, m.you, m.host);
        return;
      case 'error':
        this.showStatus(ERROR_TEXT[m.reason]);
        return;
      case 'start':
        this.scene.start('game', { online: m.start } satisfies OnlineStart);
        return;
      case 'closed':
        this.showHome();
        return;
      default:
    }
  }

  // ---------------------------------------------------------------- ekranlar

  private clear(): void {
    for (const p of this.parts) p.destroy();
    this.parts = [];
  }

  private text(x: number, y: number, s: string, size: number, color: string = CSS.text): Phaser.GameObjects.Text {
    const t = this.add.text(x, y, s, textStyle(size, color)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.parts.push(t);
    return t;
  }

  private button(x: number, y: number, w: number, h: number, label: string, color: number, onPress: () => void): PanelButton {
    const b = new PanelButton(this, x, y, w, h, label, color, DEPTH.hud, onPress);
    this.parts.push(b);
    return b;
  }

  /** Giriş: maç türü seç, oda kur ya da koda katıl. */
  private showHome(): void {
    this.clear();
    const cx = VIEW.w / 2;
    this.text(cx, 140, 'Arkadaşınla oyna: biri oda kurar, diğeri kodu girer. Boş yerlere bot oturur.', 20, CSS.dim);
    this.text(cx, 196, 'Maç', 20, CSS.dim);
    const modeButtons = MODE_IDS.map((id, i) => ({
      id,
      b: this.button(cx + (i - 1.5) * 190, 242, 170, 52, MODES[id].label, COLOR.panel, () => pick(id)),
    }));
    const pick = (id: ModeId) => {
      this.mode = id;
      saveSetting('mode', id);
      for (const m of modeButtons) m.b.setOn(m.id === id);
    };
    pick(this.mode);
    this.button(cx, 340, 360, 72, 'Oda kur', COLOR.you, () => {
      if (this.ensureOpen()) this.net.send({ t: 'create', mode: this.mode });
    });
    this.button(cx, 434, 360, 64, 'Koda katıl', COLOR.panel, () => this.showKeypad());
    this.button(cx - 190, 560, 340, 56, 'Sunucu adresi', COLOR.panel, () => this.askServer());
    this.button(cx + 190, 560, 340, 56, 'Ana menü', COLOR.panel, () => this.back());
    this.showStatus();
  }

  /** Oda kodu için tuş takımı. */
  private showKeypad(): void {
    this.clear();
    this.code = '';
    const cx = VIEW.w / 2;
    this.text(cx, 140, 'Oda kodunu gir', 24, CSS.dim);
    const shown = this.text(cx, 200, '', 56, CSS.sunText);
    const render = () => shown.setText(this.code.padEnd(CODE_LENGTH, '·').split('').join(' '));
    render();
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Sil', '0', 'Katıl'];
    keys.forEach((k, i) => {
      const x = cx + ((i % 3) - 1) * 150;
      const y = 290 + Math.floor(i / 3) * 84;
      const color = k === 'Katıl' ? COLOR.you : COLOR.panel;
      this.button(x, y, 130, 68, k, color, () => {
        if (k === 'Sil') this.code = this.code.slice(0, -1);
        else if (k === 'Katıl') {
          if (this.code.length === CODE_LENGTH && this.ensureOpen()) this.net.send({ t: 'join', code: this.code });
        } else if (this.code.length < CODE_LENGTH) this.code += k;
        render();
      });
    });
    this.button(cx, 640 - 6, 300, 52, 'Vazgeç', COLOR.panel, () => this.showHome());
  }

  /** Oda: kod, yerler, kurucuya başlat düğmesi. */
  private showRoom(code: string, mode: ModeId, seats: readonly Seat[], you: number, host: boolean): void {
    this.clear();
    const cx = VIEW.w / 2;
    this.text(cx, 132, `Oda kodu`, 22, CSS.dim);
    this.text(cx, 186, code, 64, CSS.sunText);
    this.text(cx, 240, `${MODES[mode].label} · ${MODES[mode].description}`, 20, CSS.dim);
    seats.forEach((s, i) => {
      const id = i + 1;
      const y = 296 + i * 46;
      const team = MODES[mode].teams[i];
      const mine = id === you;
      const label = `${id}. yer · ${mine ? 'Sen' : s.name}${MODES[mode].id === 'team2v2' ? ` · Takım ${team}` : ''}`;
      this.text(cx, y, label, 24, mine ? CSS.youText : s.kind === 'human' ? CSS.text : CSS.dim);
    });
    const y = 316 + seats.length * 46;
    if (host) this.button(cx, y + 20, 340, 68, 'Başlat', COLOR.you, () => this.net.send({ t: 'start' }));
    else this.text(cx, y + 20, 'Odayı kuranın başlatması bekleniyor…', 22, CSS.dim);
    this.button(cx, y + 104, 300, 52, 'Odadan çık', COLOR.panel, () => {
      this.net.send({ t: 'leave' });
      this.showHome();
    });
    this.showStatus('Kodu arkadaşına söyle. Boş yerlere bot oturur.');
  }

  /** Bağlantı koptuysa yeniden dener; açıksa true. */
  private ensureOpen(): boolean {
    if (this.net.status === 'open') return true;
    this.connect();
    this.showStatus('Sunucuya bağlanılıyor, birazdan yeniden dene.');
    return false;
  }

  private askServer(): void {
    const next = window.prompt('Sunucu adresi (ör. 192.168.1.5 ya da wss://oyun.ornek.com)', this.net.url);
    if (!next) return;
    saveServerUrl(normalizeUrl(next));
    disconnect();
    this.connect();
  }

  private back(): void {
    disconnect();
    this.scene.start('menu');
  }
}
