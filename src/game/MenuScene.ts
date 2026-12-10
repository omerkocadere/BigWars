import * as Phaser from 'phaser';
import type { PresetName } from '../ai/SimpleBot.ts';
import { isModeId, MODE_IDS, MODES, type ModeId } from '../content/modes.ts';
import type { BuildingType } from '../core/types.ts';
import { ATLAS, buildAtlas, UNIT_SCALE, unitFrames } from './art.ts';
import type { GameConfig } from './config.ts';
import { addBuildingArt, addGround } from './ground.ts';
import { showGuide } from './Guide.ts';
import { mapLabel, RANDOM_MAP, showMapPicker } from './MapPicker.ts';
import { DEPTH, fitView, VIEW } from './layout.ts';
import { COLOR, CSS } from './palette.ts';
import { loadSetting, saveSetting } from './settings.ts';
import { audioLabel, toggleAudio } from './audio.ts';
import { sound } from './sound.ts';
import { Backing, PanelButton, textStyle } from './ui.ts';

/** Maç sahnesine giden veri. */
export interface MatchStart {
  readonly bot: PresetName;
  readonly mode?: ModeId;
  /** Seçilen harita; verilmezse maç tohumla türün haritalarından birini seçer. */
  readonly map?: string;
  /** Maç tohumu; verilmezse adres ayarındaki (o da yoksa rastgele). */
  readonly seed?: number;
  /** Performans testi (başlığa art arda 5 dokunuş ya da ?stress). */
  readonly stress?: boolean;
}

/** Başlığa bu kadar art arda dokunuş performans testini açar; dokunuşlar arası en çok TAP_GAP ms. */
const SECRET_TAPS = 5;
const TAP_GAP = 700;

const BOTS: ReadonlyArray<{ preset: PresetName; label: string }> = [
  { preset: 'kolay', label: 'Kolay' },
  { preset: 'orta', label: 'Orta' },
  { preset: 'zor', label: 'Zor' },
];

/** Ana menü: oyna, maç türü, rakip seçimi ve kılavuz. */
export class MenuScene extends Phaser.Scene {
  private readonly config: GameConfig;
  private bot: PresetName = 'orta';
  private mode: ModeId = 'duel';
  private botButtons: Array<{ preset: PresetName; button: PanelButton }> = [];
  private modeButtons: Array<{ id: ModeId; button: PanelButton }> = [];
  private modeNote!: Phaser.GameObjects.Text;
  private mapButton!: PanelButton;
  /** Bu türde seçili harita (adı ya da RANDOM_MAP). */
  private map = RANDOM_MAP;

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

    // Seçenekler arka plandaki süsün üstünde okunsun diye yarı saydam kartta.
    new Backing(this, DEPTH.hud, 0x10141b, 0.55).place(cx - 400, 316, 800, 266);
    this.add.text(cx, 332, 'Maç', textStyle(20, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.modeButtons = MODE_IDS.map((id, i) => ({
      id,
      button: new PanelButton(this, cx + (i - 1.5) * 190, 372, 170, 52, MODES[id].label, COLOR.panel, DEPTH.hud, () => this.pickMode(id)),
    }));
    this.modeNote = this.add.text(cx, 412, '', textStyle(17, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.mapButton = new PanelButton(this, cx, 456, 520, 50, '', COLOR.panel, DEPTH.hud, () =>
      showMapPicker(this, this.mode, this.map, (name) => this.pickMap(name)),
    );
    this.pickMode(this.mode);
    if (import.meta.env.DEV) window.__menu = { openMaps: () => showMapPicker(this, this.mode, this.map, (name) => this.pickMap(name)) };

    this.add.text(cx, 500, 'Zorluk', textStyle(20, CSS.dim)).setOrigin(0.5).setDepth(DEPTH.hud);
    this.botButtons = BOTS.map((b, i) => ({
      preset: b.preset,
      button: new PanelButton(this, cx + (i - 1) * 230, 542, 200, 52, b.label, COLOR.panel, DEPTH.hud, () => this.pickBot(b.preset)),
    }));
    this.pickBot(this.bot);

    new PanelButton(this, cx - 180, 618, 330, 56, 'Çevrimiçi', COLOR.panel, DEPTH.hud, () => this.scene.start('online'));
    // Sağ üstte efekt ve müzik düğmeleri; seçim cihazda kalır.
    for (const [i, key] of (['sfx', 'music'] as const).entries()) {
      const b: PanelButton = new PanelButton(this, VIEW.w - 110, 40 + i * 58, 190, 46, audioLabel(key), COLOR.panel, DEPTH.hud, () => {
        toggleAudio(key);
        b.setLabel(audioLabel(key));
      });
    }
    sound.startMusic('menu');
    new PanelButton(this, cx + 180, 618, 330, 56, 'Nasıl oynanır', COLOR.panel, DEPTH.hud, () =>
      showGuide(this, 'Tamam', () => {}),
    );
  }

  private pickMode(id: ModeId): void {
    this.mode = id;
    saveSetting('mode', id);
    for (const m of this.modeButtons) m.button.setOn(m.id === id);
    this.modeNote.setText(MODES[id].description);
    const saved = loadSetting(`map.${id}`) ?? RANDOM_MAP;
    this.pickMap(MODES[id].maps.some((m) => m.name === saved) ? saved : RANDOM_MAP);
  }

  private pickMap(name: string): void {
    this.map = name;
    saveSetting(`map.${this.mode}`, name);
    this.mapButton.setLabel(`Harita: ${mapLabel(this.mode, name)}`);
  }

  private pickBot(preset: PresetName): void {
    this.bot = preset;
    saveSetting('bot', preset);
    for (const b of this.botButtons) b.button.setOn(b.preset === preset);
  }

  /** İlk oyunda önce kılavuz açılır. */
  private play(): void {
    const start: MatchStart = {
      bot: this.bot,
      mode: this.mode,
      seed: Math.floor(Math.random() * 2 ** 31),
      ...(this.map === RANDOM_MAP ? {} : { map: this.map }),
    };
    if (loadSetting('guideSeen') === '1') {
      this.scene.start('game', start);
      return;
    }
    saveSetting('guideSeen', '1');
    showGuide(this, 'Anladım, başla', () => this.scene.start('game', start));
  }

  /** Arka plan: çimen, iki yanda binalar ve yürüyen askerler (maç haritasına benzemesi gerekmez). */
  private decorate(): void {
    const pieces: Array<[BuildingType, number, number, number]> = [
      ['village', 150, 400, COLOR.you],
      ['tower', 262, 585, COLOR.you],
      ['village', 1130, 400, COLOR.enemies[0]],
      ['forge', 1018, 585, COLOR.enemies[0]],
      ['village', 110, 640, COLOR.neutral],
      ['village', 1170, 640, COLOR.neutral],
    ];
    addGround(this, 'menu', pieces.map(([, x, y]) => ({ x, y })));
    for (const [type, x, y, tint] of pieces) {
      for (const image of addBuildingArt(this, type, x, y, tint)) image.setDepth(DEPTH.bodies);
    }
    // Soldan mavi muhafızlar, sağdan turuncu şövalyeler yürür (menüde biraz büyük).
    const big = UNIT_SCALE * 1.5;
    for (let k = 0; k < 6; k++) {
      this.add
        .image(192 + k * 12, 446 + k * 21, ATLAS, unitFrames(COLOR.you)[2][k % 4])
        .setScale(big)
        .setDepth(DEPTH.units);
      this.add
        .image(1088 - k * 12, 446 + k * 21, ATLAS, unitFrames(COLOR.enemies[0])[3][(k + 2) % 4])
        .setScale(big)
        .setFlipX(true)
        .setDepth(DEPTH.units);
    }
  }
}
