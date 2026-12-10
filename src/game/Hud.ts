import type * as Phaser from 'phaser';
import { BUILDING_TYPES, NEUTRAL, SEND_PERCENTS, type BuildingType, type Command, type PlayerId, type SendPercent } from '../core/types.ts';
import type { Building, World } from '../core/world.ts';
import { TIER_NAMES, tierFor } from '../render/medieval.ts';
import { PANEL } from '../render/ui-art.ts';
import { ART_SCALE, ATLAS, DIGIT_FONT, DIGIT_SIZE, HD, SHAPE, SUN_ART } from './art.ts';
import { COLOR, CSS, type PlayerColors } from './palette.ts';
import { showGuide } from './Guide.ts';
import { DEPTH, VIEW } from './layout.ts';
import { Backing, Overlay, RoundButton, textStyle } from './ui.ts';
import { audioLabel, toggleAudio } from './audio.ts';
import { sound } from './sound.ts';

export interface HudHandlers {
  /** Çevrimiçi maç: duraklatma yok, "yeniden başla" lobiye döner. */
  readonly online?: boolean;
  command(cmd: Command): void;
  /** Sol üstteki menü düğmesi. */
  pause(): void;
  resume(): void;
  restart(): void;
  mainMenu(): void;
}

export const TYPE_NAME: Record<BuildingType, string> = { village: 'Köy', tower: 'Kule', forge: 'Demirhane' };

const W = VIEW.w;
const H = VIEW.h;
const BAR = { x: 440, y: 16, w: 400, h: 18 } as const;
/** Halka menü: düğme yarıçapı, binadan uzaklık, düğmeler arası açı (radyan). */
const MENU = { button: 38, ring: 98, step: 0.88 } as const;
/**
 * Oyuncu kartları: her oyuncu kendi üssüne en yakın köşede. Boyut, kenar boşluğu, satırlar,
 * güneşlerin yarıçapı ve aralığı.
 */
export const CARD = { w: 268, h: 60, margin: 10, top: 18, bottom: 43, sunR: 7.5, sunGap: 19 } as const;
/** Menü düğmesi: üst çubuğun solunda (sol üst köşe kartın). */
const PAUSE = { x: 318, y: 34, r: 24 } as const;

/** Köşeler: kartın sol üstü ve köşenin kendisi (oyuncunun üssüne uzaklık için). Sıra eşitlikte seçilir. */
const CORNERS = [
  { x: CARD.margin, y: VIEW.h - CARD.margin - CARD.h, cx: 0, cy: VIEW.h },
  { x: VIEW.w - CARD.margin - CARD.w, y: VIEW.h - CARD.margin - CARD.h, cx: VIEW.w, cy: VIEW.h },
  { x: CARD.margin, y: CARD.margin, cx: 0, cy: 0 },
  { x: VIEW.w - CARD.margin - CARD.w, y: CARD.margin, cx: VIEW.w, cy: 0 },
] as const;

/** Bina menüsündeki bir seçenek. */
interface MenuItem {
  readonly label: string;
  readonly cost: number;
  readonly command: Command;
}

interface MenuButton {
  readonly item: MenuItem;
  readonly button: RoundButton;
}

/** Bir oyuncunun köşe kartı: adı ve asker aşaması, moral güneşleri, saldırı/savunma/hız. */
interface PlayerCard {
  readonly player: PlayerId;
  readonly name: Phaser.GameObjects.Text;
  readonly stats: Phaser.GameObjects.Text;
  readonly suns: Phaser.GameObjects.Image[];
  readonly progress: Phaser.GameObjects.Image;
  readonly parts: Array<{ setAlpha(a: number): unknown }>;
  dimmed: boolean;
}

/** Ekran üstü bilgiler ve düğmeler. Çekirdeği yalnızca okur; değişiklikler komutla gider. */
export class Hud {
  percent: SendPercent = 50;
  private shownPercent: SendPercent | null = null;

  private readonly scene: Phaser.Scene;
  private readonly world: World;
  private readonly you: PlayerId;
  /** Sen ve müttefiklerin (çubuğun solu), rakipler (sağı). */
  private readonly friends: PlayerId[];
  private readonly enemies: PlayerId[];
  private readonly handlers: HudHandlers;
  /** Üst çubukta oyuncu başına bir parça: önce sen ve müttefikler, sonra rakipler. */
  private readonly segments: Array<{ player: PlayerId; image: Phaser.GameObjects.Image }>;
  private readonly cards: PlayerCard[];
  private readonly colors: PlayerColors;
  private readonly youTotal: Phaser.GameObjects.BitmapText;
  private readonly enemyTotal: Phaser.GameObjects.BitmapText;
  private readonly clock: Phaser.GameObjects.BitmapText;
  private readonly infoBack: Backing;
  private readonly percentButtons: Array<{ p: SendPercent; button: RoundButton }>;
  private readonly info: Phaser.GameObjects.Text;
  /** Askerlerinin gelişip zayıfladığını bildiren kısa yazı ve son bildirilen aşama. */
  private readonly tierNote: Phaser.GameObjects.Text;
  private shownTier = 0;
  private infoBuilding: number | null = null;
  private menuBuilding: number | null = null;
  private menuKey = '';
  private menu: MenuButton[] = [];

  constructor(scene: Phaser.Scene, world: World, you: PlayerId, colors: PlayerColors, handlers: HudHandlers) {
    this.scene = scene;
    this.world = world;
    this.you = you;
    this.handlers = handlers;
    this.colors = colors;
    const ids = world.players.filter((p) => p.id !== NEUTRAL).map((p) => p.id);
    this.friends = [you, ...ids.filter((id) => id !== you && world.isAlly(id, you))];
    this.enemies = ids.filter((id) => !world.friendly(id, you));
    const add = scene.add;

    // Üst çubuk: yuvarlak köşeli koyu yuva, oyuncu başına renkli parça, üstünde parlaklık
    // (Graphics yerine resim).
    const pixel = (x: number, y: number, w: number, h: number, color: number) =>
      add.image(x, y, ATLAS, 'pixel').setOrigin(0).setDisplaySize(w, h).setTint(color).setDepth(DEPTH.hud);
    const k = 0.5; // yuvanın köşeleri düğmelerden küçük
    const s = PANEL.slice * HD;
    add
      .nineslice(BAR.x + BAR.w / 2, BAR.y + BAR.h / 2, ATLAS, 'panel', (BAR.w + 10) / k * HD + 2 * PANEL.pad * HD, (BAR.h + 10) / k * HD + 2 * PANEL.pad * HD, s, s, s, s)
      .setScale(ART_SCALE * k)
      .setTint(0x262c38)
      .setDepth(DEPTH.hud);
    this.segments = [...this.friends, ...this.enemies].map((player) => ({
      player,
      image: pixel(BAR.x, BAR.y, 0, BAR.h, colors.of(player)),
    }));
    pixel(BAR.x, BAR.y, BAR.w, BAR.h * 0.42, COLOR.white).setAlpha(0.28);
    pixel(BAR.x, BAR.y + BAR.h * 0.7, BAR.w, BAR.h * 0.3, 0x000000).setAlpha(0.18);

    this.cards = assignCorners(world).map(({ player, corner }) => this.card(player, corner.x, corner.y));

    const digits = (x: number, y: number, size: number, ox: number) =>
      add.bitmapText(x, y, DIGIT_FONT, '', size).setLetterSpacing(-6).setOrigin(ox, 0.5).setDepth(DEPTH.hud);
    this.youTotal = digits(BAR.x - 10, BAR.y + BAR.h / 2 + 1, DIGIT_SIZE * 1.3, 1);
    this.enemyTotal = digits(BAR.x + BAR.w + 10, BAR.y + BAR.h / 2 + 1, DIGIT_SIZE * 1.3, 0);
    this.clock = digits(W / 2, BAR.y + BAR.h + 15, DIGIT_SIZE * 0.85, 0.5).setTint(0xb8bcc8);
    new RoundButton(scene, PAUSE.x, PAUSE.y, PAUSE.r, 'II', 18, DEPTH.hud, () => handlers.pause());

    this.percentButtons = [...SEND_PERCENTS].reverse().map((p, i) => ({
      p,
      button: new RoundButton(scene, W - 40, 250 + i * 74, 30, `%${p}`, 18, DEPTH.hud, () => (this.percent = p)),
    }));

    this.infoBack = new Backing(scene, DEPTH.overlay, 0x161a22, 0.88).setVisible(false);
    this.info = add
      .text(0, 0, '', { ...textStyle(16), align: 'left', padding: { x: 12, y: 8 } })
      .setDepth(DEPTH.overlay)
      .setVisible(false);
    this.tierNote = add.text(W / 2, 104, '', textStyle(26, CSS.sunText)).setOrigin(0.5).setDepth(DEPTH.overlay).setAlpha(0);
  }

  /** Köşe kartı: yarı saydam zemin, renk işareti ve ad, sağda güneşler, altta çarpanlar. */
  private card(player: PlayerId, x: number, y: number): PlayerCard {
    const add = this.scene.add;
    const back = new Backing(this.scene, DEPTH.hud, 0x141820, 0.7).place(x, y, CARD.w, CARD.h);
    const disc = add
      .image(x + 15, y + CARD.top, ATLAS, 'disc')
      .setScale((ART_SCALE * 6.5) / SHAPE.disc)
      .setTint(this.colors.of(player))
      .setDepth(DEPTH.hud);
    const name = add
      .text(x + 27, y + CARD.top, '', { ...textStyle(15, this.colors.text[player]), align: 'left' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);
    const count = this.world.rules.morale.levels.length - 1;
    const right = x + CARD.w - 14;
    const suns = Array.from({ length: count }, (_, i) =>
      add
        .image(right - (count - 1 - i) * CARD.sunGap, y + CARD.top, ATLAS, 'sun-off')
        .setScale((ART_SCALE * CARD.sunR) / SUN_ART)
        .setDepth(DEPTH.hud),
    );
    const progress = add
      .image(0, y + CARD.top + CARD.sunR + 3, ATLAS, 'pixel')
      .setOrigin(0)
      .setTint(COLOR.sun)
      .setDepth(DEPTH.hud);
    const stats = add
      .text(x + 12, y + CARD.bottom, '', { ...textStyle(13, CSS.text), align: 'left' })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.hud);
    return { player, name, stats, suns, progress, parts: [back, disc, name, stats, ...suns], dimmed: false };
  }

  update(): void {
    this.drawBar();
    this.updatePercent();
    this.updateCards();
    this.updateTier();
    this.updateMenu();
    this.updateInfo();
  }

  // ---------------------------------------------------------------- üst çubuk

  private drawBar(): void {
    const w = this.world;
    const units = this.segments.map((s) => w.totalUnits(s.player));
    const all = units.reduce((a, b) => a + b, 0);
    let x = BAR.x;
    this.segments.forEach((s, i) => {
      const width = all > 0 ? (BAR.w * units[i]) / all : i < this.friends.length ? BAR.w / 2 / this.friends.length : 0;
      s.image.setPosition(x, BAR.y).setDisplaySize(width, BAR.h);
      x += width;
    });
    const mine = units.slice(0, this.friends.length).reduce((a, b) => a + b, 0);
    this.setText(this.youTotal, String(Math.floor(mine)));
    this.setText(this.enemyTotal, String(Math.floor(all - mine)));
    const s = Math.floor(w.tick / w.rules.ticksPerSecond);
    this.setText(this.clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  }

  private updatePercent(): void {
    // Yazı rengini değiştirmek dokuyu yeniden çizer; yalnızca seçim değişince yap.
    if (this.percent === this.shownPercent) return;
    this.shownPercent = this.percent;
    for (const b of this.percentButtons) b.button.setOn(b.p === this.percent);
  }

  /**
   * Köşe kartları: moral güneşleri (dolu = kazanılmış, sıradakinin altında ilerleme, K9.2) ve
   * oyuncunun saldırı, savunma, hız çarpanları (moral × demirhane). Elenen oyuncunun kartı soluk.
   */
  private updateCards(): void {
    const w = this.world;
    const levels = w.rules.morale.levels;
    const pct = (v: number) => `%${Math.round(v * 100)}`;
    for (const c of this.cards) {
      const p = w.players[c.player];
      c.suns.forEach((sun, i) => {
        const frame = i < p.level ? 'sun-on' : 'sun-off';
        if (sun.frame.name !== frame) sun.setFrame(frame);
      });
      const tier = TIER_NAMES[tierFor(w.forgeCount(c.player))];
      this.setText(c.name, `${this.colors.names[c.player]} · ${p.alive ? tier : 'Elendi'}`);
      const speed = levels[p.level].speed;
      this.setText(c.stats, `Saldırı ${pct(w.attackMultiplier(c.player))}  Savunma ${pct(w.playerDefense(c.player))}  Hız ${pct(speed)}`);
      if (!p.alive && !c.dimmed) {
        c.dimmed = true;
        for (const part of c.parts) part.setAlpha(0.35);
      }
      const next = c.suns[p.level];
      if (!next || !p.alive) {
        c.progress.setVisible(false); // tüm güneşler dolu ya da oyuncu elendi
        continue;
      }
      const from = levels[p.level].threshold;
      const done = Math.max(0, Math.min(1, (p.points - from) / (levels[p.level + 1].threshold - from)));
      c.progress.setVisible(done > 0).setPosition(next.x - CARD.sunR, c.progress.y).setDisplaySize(CARD.sunR * 2 * done, 2.5);
    }
  }

  /** Demirhane alınca ya da kaybedilince askerlerinin yeni aşamasını kısa süre gösterir. */
  private updateTier(): void {
    const tier = tierFor(this.world.forgeCount(this.you));
    if (tier === this.shownTier) return;
    const up = tier > this.shownTier;
    this.shownTier = tier;
    if (up) sound.play('tier');
    const note = this.tierNote;
    note.setText(up ? `Askerlerin gelişti: ${TIER_NAMES[tier]}` : `Askerlerin geriledi: ${TIER_NAMES[tier]}`);
    note.setColor(up ? CSS.sunText : CSS.dim).setAlpha(1).setScale(up ? 1.15 : 1);
    this.scene.tweens.killTweensOf(note);
    this.scene.tweens.add({ targets: note, scale: 1, duration: 250, ease: 'Back.Out' });
    this.scene.tweens.add({ targets: note, alpha: 0, delay: 2200, duration: 600 });
  }

  // ---------------------------------------------------------------- bina menüsü

  /** Menüsü açık bina; yoksa null. */
  get menuTarget(): number | null {
    return this.menuBuilding;
  }

  openMenu(id: number): void {
    this.closeInfo();
    this.closeMenu();
    this.menuBuilding = id;
    this.updateMenu();
  }

  closeMenu(): void {
    for (const m of this.menu) m.button.destroy();
    this.menu = [];
    this.menuBuilding = null;
    this.menuKey = '';
  }

  private updateMenu(): void {
    if (this.menuBuilding === null) return;
    const b = this.world.buildings[this.menuBuilding];
    if (b.owner !== this.you || this.world.over) {
      this.closeMenu();
      return;
    }
    const key = `${b.type}:${b.level}:${b.task ? 1 : 0}`;
    if (key !== this.menuKey) this.buildMenu(b, key);
    for (const m of this.menu) m.button.setEnabled(!b.task && b.units >= m.item.cost);
  }

  private buildMenu(b: Building, key: string): void {
    const id = b.id;
    this.closeMenu();
    this.menuBuilding = id;
    this.menuKey = key;
    const items = menuItems(this.world, this.you, b);
    const center = b.y < 170 ? Math.PI / 2 : -Math.PI / 2; // üstte yer yoksa altta aç
    items.forEach((item, i) => {
      const a = center + (i - (items.length - 1) / 2) * MENU.step;
      const x = Math.min(W - MENU.button, Math.max(MENU.button, b.x + Math.cos(a) * MENU.ring));
      const y = Math.min(H - MENU.button, Math.max(60 + MENU.button, b.y + Math.sin(a) * MENU.ring));
      const button = new RoundButton(this.scene, x, y, MENU.button, `${item.label}\n${item.cost}`, 13, DEPTH.overlay, () => {
        const cur = this.world.buildings[id];
        if (!cur.task && cur.units >= item.cost) this.handlers.command(item.command);
        this.closeMenu();
      });
      this.menu.push({ item, button });
    });
  }

  // ---------------------------------------------------------------- bilgi

  showInfo(id: number | null): void {
    this.infoBuilding = id;
    if (id !== null) this.closeMenu();
    this.updateInfo();
  }

  closeInfo(): void {
    this.showInfo(null);
  }

  private updateInfo(): void {
    if (this.infoBuilding === null) {
      this.info.setVisible(false);
      this.infoBack.setVisible(false);
      return;
    }
    const b = this.world.buildings[this.infoBuilding];
    this.setText(this.info, describe(this.world, this.you, b));
    const x = Math.min(W - this.info.width - 8, Math.max(8, b.x - this.info.width / 2));
    const above = b.y - 52 - this.info.height;
    const y = above > 50 ? above : b.y + 52;
    this.info.setPosition(x, y).setVisible(true);
    // Yazının kendi iç boşluğu (padding) zeminin kenar payıdır.
    this.infoBack.place(x, y, this.info.width, this.info.height).setVisible(true);
  }

  // ---------------------------------------------------------------- paneller

  /** Duraklatma menüsü. Maç, `resume` çağrılana kadar durur. */
  showPause(): void {
    this.closeMenu();
    this.closeInfo();
    const o = new Overlay(this.scene);
    const cx = W / 2;
    const online = this.handlers.online === true;
    o.text(cx, 150, online ? 'Menü' : 'Duraklatıldı', textStyle(56, '#ffd23f'));
    if (online) o.text(cx, 204, 'Çevrimiçi maç durmaz.', textStyle(20, CSS.dim));
    const items: Array<[string, number, () => void]> = [
      ['Devam et', COLOR.you, () => this.handlers.resume()],
      ...(online ? [] : [['Yeniden başla', COLOR.panel, () => this.handlers.restart()] as [string, number, () => void]]),
      ['Nasıl oynanır', COLOR.panel, () => showGuide(this.scene, 'Geri', () => this.showPause())],
      [online ? 'Maçtan çık' : 'Ana menü', COLOR.panel, () => this.handlers.mainMenu()],
    ];
    items.forEach(([label, color, act], i) =>
      o.button(cx, 260 + i * 92, 360, 68, label, color, () => {
        o.destroy();
        act();
      }),
    );
    // Efekt ve müzik: menü açık kalır, yalnız düğmenin yazısı değişir.
    for (const [i, key] of (['sfx', 'music'] as const).entries()) {
      const b = o.button(cx + (i === 0 ? -105 : 105), 650, 190, 50, audioLabel(key), COLOR.panel, () => {
        toggleAudio(key);
        b.setLabel(audioLabel(key));
      });
    }
  }

  /** Kapanmayan uyarı (bağlantı koptu, eşitleme bozuldu): ana menüye döner. */
  showNotice(title: string, body: string): void {
    this.closeMenu();
    this.closeInfo();
    const o = new Overlay(this.scene, 0.7);
    const cx = W / 2;
    o.text(cx, H / 2 - 90, title, textStyle(52, '#ffd23f'));
    o.text(cx, H / 2 - 20, body, { ...textStyle(22, CSS.dim), wordWrap: { width: 900 } });
    o.button(cx, H / 2 + 80, 320, 64, 'Ana menü', COLOR.you, () => this.handlers.mainMenu());
  }

  /** Maç sonu. Takım maçında takımın kazanıp kazanmadığı yazılır. */
  showGameOver(result: 'won' | 'lost' | 'draw'): void {
    this.closeMenu();
    this.closeInfo();
    const o = new Overlay(this.scene, 0.6);
    const cx = W / 2;
    const team = this.world.teamGame;
    const title = result === 'draw' ? 'Berabere' : result === 'won' ? (team ? 'Takımın kazandı!' : 'Kazandın!') : 'Kaybettin';
    const s = Math.floor(this.world.tick / this.world.rules.ticksPerSecond);
    o.text(cx, H / 2 - 110, title, textStyle(72, result === 'won' ? '#ffd23f' : CSS.text));
    o.text(cx, H / 2 - 40, `Süre ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, textStyle(22, CSS.dim));
    o.button(cx, H / 2 + 50, 320, 68, this.handlers.online ? 'Yeni maç' : 'Tekrar oyna', COLOR.you, () => this.handlers.restart());
    o.button(cx, H / 2 + 142, 320, 60, 'Ana menü', COLOR.panel, () => this.handlers.mainMenu());
  }

  /** Sen elendin ama maç sürüyor (çok oyunculu): izlemeyi sürdür ya da çık. */
  showEliminated(): void {
    this.closeMenu();
    this.closeInfo();
    const o = new Overlay(this.scene, 0.6);
    const cx = W / 2;
    o.text(cx, H / 2 - 120, 'Elendin', textStyle(72, CSS.text));
    const note = this.world.teamGame ? 'Takım arkadaşın savaşıyor.' : 'Maç diğerleri arasında sürüyor.';
    o.text(cx, H / 2 - 50, note, textStyle(22, CSS.dim));
    o.button(cx, H / 2 + 30, 320, 64, 'İzle', COLOR.you, () => o.destroy());
    o.button(cx, H / 2 + 112, 320, 60, this.handlers.online ? 'Yeni maç' : 'Tekrar oyna', COLOR.panel, () => this.handlers.restart());
    o.button(cx, H / 2 + 190, 320, 60, 'Ana menü', COLOR.panel, () => this.handlers.mainMenu());
  }

  /** Kısa süre (x, y)'de beliren ve yükselerek sönen yazı: uyarı ya da bilgi. */
  flash(x: number, y: number, text: string, color: string = CSS.text): void {
    const t = this.scene.add.text(x, y, text, textStyle(18, color)).setOrigin(0.5).setDepth(DEPTH.overlay);
    this.scene.tweens.add({ targets: t, y: y - 26, alpha: 0, delay: 600, duration: 700, onComplete: () => t.destroy() });
  }

  /** Maç başında haritanın adı: ortada belirir, biraz durur, söner. */
  banner(text: string): void {
    const t = this.scene.add
      .text(VIEW.w / 2, VIEW.h / 2 - 40, text, textStyle(44, CSS.sunText))
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay)
      .setAlpha(0);
    this.scene.tweens.chain({
      targets: t,
      tweens: [
        { alpha: 1, duration: 300 },
        { alpha: 0, y: t.y - 20, delay: 1300, duration: 500 },
      ],
      onComplete: () => t.destroy(),
    });
  }

  /** Yazı değiştiyse yazar ve `true` döner. */
  private setText(t: Phaser.GameObjects.Text | Phaser.GameObjects.BitmapText, s: string): boolean {
    if (t.text === s) return false;
    t.setText(s);
    return true;
  }
}

/**
 * Her oyuncuya üssüne (haritadaki ilk binasına) en yakın boş köşe. Üssü köşeye en yakın olan önce
 * seçer; eşit uzaklıkta CORNERS sırası (sol alt, sağ alt, sol üst, sağ üst).
 */
export function assignCorners(world: World): Array<{ player: PlayerId; corner: (typeof CORNERS)[number] }> {
  const homes = world.players
    .filter((p) => p.id !== NEUTRAL)
    .map((p) => {
      const home = world.map.buildings.find((b) => b.owner === p.id) ?? { x: VIEW.w / 2, y: VIEW.h / 2 };
      const order = CORNERS.map((c, i) => ({ c, i, d: Math.hypot(c.cx - home.x, c.cy - home.y) })).sort((a, b) => a.d - b.d || a.i - b.i);
      return { player: p.id, order };
    })
    .sort((a, b) => a.order[0].d - b.order[0].d || a.player - b.player);
  const taken = new Set<number>();
  const out: Array<{ player: PlayerId; corner: (typeof CORNERS)[number] }> = [];
  for (const h of homes) {
    const pick = h.order.find((o) => !taken.has(o.i));
    if (!pick) continue;
    taken.add(pick.i);
    out.push({ player: h.player, corner: pick.c });
  }
  return out.sort((a, b) => a.player - b.player);
}

/** Bina şu an yükseltilebilir mi (K4.1, K11); değilse kısa sebep. */
export function upgradeBlocker(world: World, you: PlayerId, b: Building): string | null {
  if (b.owner !== you) return 'Senin binan değil';
  if (b.type === 'forge') return 'Demirhane yükseltilmez';
  if (b.task) return 'Bina meşgul';
  const table = b.type === 'village' ? world.rules.village : world.rules.tower;
  if (b.level >= table.maxUpgradeLevel) return 'En üst seviye';
  const cost = table.levels[b.level].upgradeCost;
  return b.units < cost ? `${cost} asker gerek` : null;
}

/** Kendi binan için menü seçenekleri: yükselt ve diğer iki türe dönüştür (K4). */
function menuItems(world: World, you: PlayerId, b: Building): MenuItem[] {
  const items: MenuItem[] = [];
  if (b.type !== 'forge') {
    const table = b.type === 'village' ? world.rules.village : world.rules.tower;
    if (b.level < table.maxUpgradeLevel) {
      items.push({
        label: 'Yükselt',
        cost: table.levels[b.level].upgradeCost,
        command: { kind: 'upgrade', player: you, building: b.id },
      });
    }
  }
  for (const to of BUILDING_TYPES) {
    if (to === b.type) continue;
    items.push({
      label: TYPE_NAME[to],
      cost: world.rules.conversionCost,
      command: { kind: 'convert', player: you, building: b.id, to },
    });
  }
  return items;
}

/** Basılı tutunca görünen bina bilgisi. */
function describe(world: World, you: PlayerId, b: Building): string {
  const r = world.rules;
  const who = b.owner === NEUTRAL ? 'Tarafsız' : b.owner === you ? 'Senin' : world.isAlly(b.owner, you) ? 'Müttefik' : 'Rakip';
  const head = b.type === 'forge' ? `${TYPE_NAME[b.type]} · ${who}` : `${TYPE_NAME[b.type]} · Seviye ${b.level} · ${who}`;
  const lines = [head];
  const units = Math.floor(b.units);
  const num = (v: number) => v.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
  if (b.type === 'village') {
    const lvl = r.village.levels[b.level - 1];
    lines.push(`Asker ${units} / ${lvl.capacity}`);
    lines.push(`Üretim: ${num(lvl.productionTicks / r.ticksPerSecond)} sn'de 1`);
  } else {
    lines.push(`Asker ${units}`);
  }
  if (b.type === 'tower') {
    const lvl = r.tower.levels[b.level - 1];
    lines.push(`Menzil ${Math.round(lvl.range)} · Saniyede ${num(lvl.shotsPerTick * r.ticksPerSecond)} atış`);
  }
  if (b.type === 'forge') lines.push('Saldırı ve savunma bonusu; askerlerin gelişir');
  lines.push(`Savunma %${Math.round(world.defenseMultiplier(b) * 100)}`);
  if (b.task?.kind === 'upgrade') lines.push(`Yükseltiliyor → Seviye ${b.level + 1}`);
  if (b.task?.kind === 'convert') lines.push(`Dönüşüyor → ${TYPE_NAME[b.task.to]}`);
  return lines.join('\n');
}
