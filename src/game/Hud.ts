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
 * Güneşler: tek satır büyük (r, gap). Bir yanda birden çok satır varsa senin satırın büyük kalır,
 * diğerleri küçük ve sıkı dizilir; rakip satırları köşedeki binanın üstüne binmesin diye içeride başlar.
 */
const SUN = { r: 11, gap: 30, x: 94, small: 8, smallGap: 22, smallRowGap: 20, smallTop: 20, enemyX: 150 } as const;
/** Sağ alttaki rakip satırları: birden çok rakipte küçük yazı. */
const ENEMY_STATS = { size: 16, smallSize: 13, gap: 24, smallGap: 18 } as const;
/** Sol üstteki menü düğmesi. */
const PAUSE = { x: 38, y: 38, r: 27 } as const;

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

/** Moral güneşi sırası: bir oyuncunun güneşleri, ilerleme çubuğu ve renk işareti. */
interface SunRow {
  readonly player: PlayerId;
  readonly suns: Phaser.GameObjects.Image[];
  readonly progress: Phaser.GameObjects.Image;
  readonly r: number;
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
  private readonly sunRows: SunRow[];
  private readonly youTotal: Phaser.GameObjects.BitmapText;
  private readonly enemyTotal: Phaser.GameObjects.BitmapText;
  private readonly clock: Phaser.GameObjects.BitmapText;
  private readonly stats: Phaser.GameObjects.Text;
  private readonly statsBack: Backing;
  /** Sağ altta rakip başına bir satır. */
  private readonly enemyStats: Array<{ player: PlayerId; text: Phaser.GameObjects.Text }>;
  private readonly enemyBack: Backing;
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

    // Moral güneşleri: solda sen ve müttefiklerin, sağda rakipler; ilk satır büyük, diğerleri küçük.
    const sunCount = world.rules.morale.levels.length - 1;
    const top = BAR.y + BAR.h / 2;
    const row = (player: PlayerId, side: 1 | -1, index: number): SunRow => {
      const many = (side === 1 ? this.friends : this.enemies).length > 1;
      const big = side === 1 ? index === 0 : !many;
      const r = big ? SUN.r : SUN.small;
      const gap = big ? SUN.gap : SUN.smallGap;
      // Sol: senin büyük satırın altında müttefikler. Sağ: tek rakip büyük, birden çoksa hepsi küçük.
      const y = side === 1 ? top + index * (SUN.r + SUN.small + 9) : many ? SUN.smallTop + index * SUN.smallRowGap : top;
      const x0 = side === 1 ? SUN.x : W - (many ? SUN.enemyX : SUN.x);
      const suns = Array.from({ length: sunCount }, (_, i) =>
        add
          .image(x0 + side * i * gap, y, ATLAS, 'sun-off')
          .setScale((ART_SCALE * r) / SUN_ART)
          .setDepth(DEPTH.hud),
      );
      // İkiden çok oyuncuda her satırın başında oyuncunun rengi.
      if (this.friends.length + this.enemies.length > 2) {
        add
          .image(x0 - side * (r + 10), y, ATLAS, 'disc')
          .setScale((ART_SCALE * 5) / SHAPE.disc)
          .setTint(colors.of(player))
          .setDepth(DEPTH.hud);
      }
      const progress = pixel(0, y + r + 3, 0, 3, COLOR.sun);
      return { player, suns, progress, r };
    };
    this.sunRows = [...this.friends.map((p, i) => row(p, 1, i)), ...this.enemies.map((p, i) => row(p, -1, i))];

    const digits = (x: number, y: number, size: number, ox: number) =>
      add.bitmapText(x, y, DIGIT_FONT, '', size).setLetterSpacing(-6).setOrigin(ox, 0.5).setDepth(DEPTH.hud);
    this.youTotal = digits(BAR.x - 10, BAR.y + BAR.h / 2 + 1, DIGIT_SIZE * 1.3, 1);
    this.enemyTotal = digits(BAR.x + BAR.w + 10, BAR.y + BAR.h / 2 + 1, DIGIT_SIZE * 1.3, 0);
    this.clock = digits(W / 2, BAR.y + BAR.h + 15, DIGIT_SIZE * 0.85, 0.5).setTint(0xb8bcc8);
    this.statsBack = new Backing(scene, DEPTH.hud);
    this.stats = add
      .text(20, H - 12, '', { ...textStyle(16, colors.text[you]), align: 'left' })
      .setOrigin(0, 1)
      .setDepth(DEPTH.hud);
    const many = this.enemies.length > 1;
    const statSize = many ? ENEMY_STATS.smallSize : ENEMY_STATS.size;
    const statGap = many ? ENEMY_STATS.smallGap : ENEMY_STATS.gap;
    // Birden çok rakip satırı tek zeminde.
    this.enemyBack = new Backing(scene, DEPTH.hud);
    this.enemyStats = this.enemies.map((player, i) => ({
      player,
      text: add
        .text(W - 20, H - 12 - (this.enemies.length - 1 - i) * statGap, '', { ...textStyle(statSize, colors.text[player]), align: 'right' })
        .setOrigin(1, 1)
        .setDepth(DEPTH.hud),
    }));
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

  update(): void {
    this.drawBar();
    this.updatePercent();
    this.updateStats();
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
    for (const row of this.sunRows) this.drawSuns(row);
  }

  /** Moral güneşleri: dolu = kazanılmış, sıradaki güneşin altında ilerleme çubuğu (K9.2). Elenen soluk. */
  private drawSuns(row: SunRow): void {
    const p = this.world.players[row.player];
    const levels = this.world.rules.morale.levels;
    row.suns.forEach((sun, i) => {
      const earned = i < p.level;
      const frame = earned ? 'sun-on' : 'sun-off';
      if (sun.frame.name !== frame) sun.setFrame(frame);
      sun.setAlpha(!p.alive ? 0.25 : 1);
    });
    const next = row.suns[p.level];
    if (!next || !p.alive) {
      row.progress.setVisible(false); // tüm güneşler dolu ya da oyuncu elendi
      return;
    }
    const from = levels[p.level].threshold;
    const done = Math.max(0, Math.min(1, (p.points - from) / (levels[p.level + 1].threshold - from)));
    row.progress.setVisible(done > 0).setPosition(next.x - row.r, row.progress.y).setDisplaySize(row.r * 2 * done, 3);
  }

  private updatePercent(): void {
    // Yazı rengini değiştirmek dokuyu yeniden çizer; yalnızca seçim değişince yap.
    if (this.percent === this.shownPercent) return;
    this.shownPercent = this.percent;
    for (const b of this.percentButtons) b.button.setOn(b.p === this.percent);
  }

  /** Alt köşeler: senin (sol) ve rakiplerin (sağ) savunma, saldırı, hız çarpanları (moral × demirhane). */
  private updateStats(): void {
    if (this.setText(this.stats, this.statLine(this.you))) this.statsBack.fit(this.stats);
    let changed = false;
    for (const e of this.enemyStats) {
      const alive = this.world.players[e.player].alive;
      changed = this.setText(e.text, alive ? this.statLine(e.player) : 'Elendi') || changed;
    }
    if (changed && this.enemyStats.length > 0) {
      // Bütün rakip satırlarını kapsayan zemin.
      const boxes = this.enemyStats.map((e) => e.text.getBounds());
      const left = Math.min(...boxes.map((b) => b.x));
      const top = Math.min(...boxes.map((b) => b.y));
      const right = Math.max(...boxes.map((b) => b.right));
      const bottom = Math.max(...boxes.map((b) => b.bottom));
      this.enemyBack.place(left - 10, top - 4, right - left + 20, bottom - top + 8);
    }
  }

  private statLine(player: PlayerId): string {
    const w = this.world;
    const pct = (v: number) => `%${Math.round(v * 100)}`;
    const speed = w.rules.morale.levels[w.players[player].level].speed;
    const tier = TIER_NAMES[tierFor(w.forgeCount(player))];
    return `${tier}   Savunma ${pct(w.playerDefense(player))}   Saldırı ${pct(w.attackMultiplier(player))}   Hız ${pct(speed)}`;
  }

  /** Demirhane alınca ya da kaybedilince askerlerinin yeni aşamasını kısa süre gösterir. */
  private updateTier(): void {
    const tier = tierFor(this.world.forgeCount(this.you));
    if (tier === this.shownTier) return;
    const up = tier > this.shownTier;
    this.shownTier = tier;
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

  /** Yazı değiştiyse yazar ve `true` döner. */
  private setText(t: Phaser.GameObjects.Text | Phaser.GameObjects.BitmapText, s: string): boolean {
    if (t.text === s) return false;
    t.setText(s);
    return true;
  }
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
