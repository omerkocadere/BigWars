import * as Phaser from 'phaser';
import type { PresetName } from '../ai/SimpleBot.ts';
import { isModeId, MODE_IDS, MODES, type ModeId } from '../content/modes.ts';
import { ART_SCALE, ATLAS, buildAtlas, UNIT_FRAMES } from './art.ts';
import type { GameConfig } from './config.ts';
import { showGuide } from './Guide.ts';
import { DEPTH, fitView, VIEW } from './layout.ts';
import { COLOR, CSS } from './palette.ts';
import { loadSetting, saveSetting } from './settings.ts';
import { PanelButton, textStyle } from './ui.ts';

/** Maç sahnesine giden veri. */
export interface MatchStart {
  readonly bot: PresetName;
  readonly mode?: ModeId;
  /** Maç tohumu; verilmezse adres ayarındaki (o da yoksa rastgele). */
  readonly seed?: number;
  /** Performans testi (başlığa art arda 5 dokunuş ya da ?stress). */
  readonly stress?: boolean;
}

/** Başlığa bu kadar art arda dokunuş performans testini açar; dokunuşlar arası en çok TAP_GAP ms. */
const SECRET_TAPS = 5;
const TAP_GAP = 700;

const BOTS: ReadonlyArray<{ preset: PresetName; label: string }> = [
  { preset: 'ekonomist', label: 'Ekonomist' },
  { preset: 'saldirgan', label: 'Saldırgan' },
];

/** Ana menü: oyna, maç türü, rakip seçimi ve kılavuz. */
export class MenuScene extends Phaser.Scene {
  private readonly config: GameConfig;
  private bot: PresetName = 'ekonomist';
  private mode: ModeId = 'duel';
  private botButtons: Array<{ preset: PresetName; button: PanelButton }> = [];
  private modeButtons: Array<{ id: ModeId; button: PanelButton }> = [];
  private modeNote!: Phaser.GameObjects.Text;

  constructor(config: GameConfig) {
    super('menu');
    this.config = config;
  }

  create(): void {
    buildAtlas(this);
    fitView(this);
    const saved = loadSetting('bot');
    this.bot = BOTS.some((b) => b.preset === saved) ? (saved as PresetName) : this.config.bot;
    const savedMode = loadSetting('mode') ?? '';
    this.mode = isModeId(savedMode) ? savedMode : this.config.mode;
    const cx = VIEW.w / 2;

    this.decorate();
    let taps = 0;
    let lastTap = -Infinity;
    this.add
      .text(cx, 100, 'BigWars', textStyle(100, '#ffd23f'))
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive()
      .on('pointerdown', () => {
        taps = this.time.now - lastTap <= TAP_GAP ? taps + 1 : 1;
        lastTap = this.time.now;
        if (taps >= SECRET_TAPS) this.scene.start('game', { bot: this.bot, stress: true } satisfies MatchStart);
      });
    this.add.text(cx, 176, 'Köyleri al, orduyu büyüt, rakibi sil.', textStyle(24, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);

    new PanelButton(this, cx, 268, 340, 80, 'Oyna', COLOR.you, DEPTH.hud, () => this.play());

    this.add.text(cx, 340, 'Maç', textStyle(20, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.modeButtons = MODE_IDS.map((id, i) => ({
      id,
      button: new PanelButton(this, cx + (i - 1.5) * 190, 386, 170, 52, MODES[id].label, COLOR.panel, DEPTH.hud, () => this.pickMode(id)),
    }));
    this.modeNote = this.add.text(cx, 432, '', textStyle(18, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.pickMode(this.mode);

    this.add.text(cx, 474, 'Rakip', textStyle(20, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.botButtons = BOTS.map((b, i) => ({
      preset: b.preset,
      button: new PanelButton(this, cx + (i - 0.5) * 230, 520, 200, 52, b.label, COLOR.panel, DEPTH.hud, () => this.pickBot(b.preset)),
    }));
    this.pickBot(this.bot);

    new PanelButton(this, cx, 618, 340, 56, 'Nasıl oynanır', COLOR.panel, DEPTH.hud, () =>
      showGuide(this, 'Tamam', () => {}),
    );
  }

  private pickMode(id: ModeId): void {
    this.mode = id;
    saveSetting('mode', id);
    for (const m of this.modeButtons) m.button.setOn(m.id === id);
    this.modeNote.setText(MODES[id].description);
  }

  private pickBot(preset: PresetName): void {
    this.bot = preset;
    saveSetting('bot', preset);
    for (const b of this.botButtons) b.button.setOn(b.preset === preset);
  }

  /** İlk oyunda önce kılavuz açılır. */
  private play(): void {
    const start: MatchStart = { bot: this.bot, mode: this.mode, seed: Math.floor(Math.random() * 2 ** 31) };
    if (loadSetting('guideSeen') === '1') {
      this.scene.start('game', start);
      return;
    }
    saveSetting('guideSeen', '1');
    showGuide(this, 'Anladım, başla', () => this.scene.start('game', start));
  }

  /** Arka plan: soluk binalar ve askerler (maç haritasına benzemesi gerekmez). */
  private decorate(): void {
    const pieces: Array<[string, number, number, number]> = [
      ['village', 150, 420, COLOR.you],
      ['tower', 260, 600, COLOR.you],
      ['village', 1130, 420, COLOR.enemies[0]],
      ['forge', 1020, 600, COLOR.enemies[0]],
      ['village', 120, 640, COLOR.neutral],
      ['village', 1160, 640, COLOR.neutral],
    ];
    for (const [frame, x, y, tint] of pieces) {
      this.add.image(x, y, ATLAS, frame).setScale(ART_SCALE).setTint(tint).setAlpha(0.55).setDepth(DEPTH.bodies);
    }
    for (let k = 0; k < 6; k++) {
      this.add
        .image(200 + k * 9, 470 + k * 16, ATLAS, UNIT_FRAMES[k % UNIT_FRAMES.length])
        .setTint(COLOR.you)
        .setAlpha(0.7)
        .setDepth(DEPTH.units);
      this.add
        .image(1080 - k * 9, 470 + k * 16, ATLAS, UNIT_FRAMES[(k + 2) % UNIT_FRAMES.length])
        .setTint(COLOR.enemies[0])
        .setFlipX(true)
        .setAlpha(0.7)
        .setDepth(DEPTH.units);
    }
  }
}
