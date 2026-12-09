import type * as Phaser from 'phaser';
import { BUILDING_TYPES, NEUTRAL, SEND_PERCENTS, type BuildingType, type Command, type PlayerId, type SendPercent } from '../core/types.ts';
import type { Building, World } from '../core/world.ts';
import { ART_SCALE, ATLAS, DIGIT_FONT, DIGIT_SIZE, SHAPE } from './art.ts';
import { COLOR, CSS } from './palette.ts';
import { showGuide } from './Guide.ts';
import { DEPTH, VIEW } from './layout.ts';
import { Overlay, RoundButton, textStyle } from './ui.ts';

export interface HudHandlers {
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
const SUN = { r: 11, gap: 30, x: 94 } as const;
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

/** Ekran üstü bilgiler ve düğmeler. Çekirdeği yalnızca okur; değişiklikler komutla gider. */
export class Hud {
  percent: SendPercent = 50;
  private shownPercent: SendPercent | null = null;

  private readonly scene: Phaser.Scene;
  private readonly world: World;
  private readonly you: PlayerId;
  private readonly enemy: PlayerId;
  private readonly handlers: HudHandlers;
  private readonly barMine: Phaser.GameObjects.Image;
  /** Güneş daireleri [oyuncu][sıra] ve sıradaki güneşin ilerleme yayı. */
  private readonly suns: Map<PlayerId, Phaser.GameObjects.Image[]>;
  /** Sıradaki güneşe ilerleme: güneşin altında ince çubuk. */
  private readonly sunProgress: Map<PlayerId, Phaser.GameObjects.Image>;
  private readonly youTotal: Phaser.GameObjects.BitmapText;
  private readonly enemyTotal: Phaser.GameObjects.BitmapText;
  private readonly clock: Phaser.GameObjects.BitmapText;
  private readonly stats: Phaser.GameObjects.Text;
  private readonly enemyStats: Phaser.GameObjects.Text;
  private readonly percentButtons: Array<{ p: SendPercent; button: RoundButton }>;
  private readonly info: Phaser.GameObjects.Text;
  private infoBuilding: number | null = null;
  private menuBuilding: number | null = null;
  private menuKey = '';
  private menu: MenuButton[] = [];

  constructor(scene: Phaser.Scene, world: World, you: PlayerId, handlers: HudHandlers) {
    this.scene = scene;
    this.world = world;
    this.you = you;
    this.enemy = world.players.find((p) => p.id !== NEUTRAL && p.id !== you)?.id ?? NEUTRAL;
    this.handlers = handlers;
    const add = scene.add;

    // Üst çubuk: koyu çerçeve, rakip rengi zemin, üstünde senin payın (Graphics yerine resim).
    const pixel = (x: number, y: number, w: number, h: number, color: number) =>
      add.image(x, y, ATLAS, 'pixel').setOrigin(0).setDisplaySize(w, h).setTint(color).setDepth(DEPTH.hud);
    pixel(BAR.x - 3, BAR.y - 3, BAR.w + 6, BAR.h + 6, COLOR.outline);
    pixel(BAR.x, BAR.y, BAR.w, BAR.h, COLOR.enemies[0]);
    this.barMine = pixel(BAR.x, BAR.y, BAR.w / 2, BAR.h, COLOR.you);
    const sunCount = world.rules.morale.levels.length - 1;
    const sunRow = (x0: number, dir: 1 | -1) =>
      Array.from({ length: sunCount }, (_, i) =>
        add
          .image(x0 + dir * i * SUN.gap, BAR.y + BAR.h / 2, ATLAS, 'village')
          .setScale((ART_SCALE * SUN.r) / SHAPE.village)
          .setDepth(DEPTH.hud),
      );
    this.suns = new Map([
      [this.you, sunRow(SUN.x, 1)],
      [this.enemy, sunRow(W - SUN.x, -1)],
    ]);
    const progress = () => pixel(0, BAR.y + BAR.h / 2 + SUN.r + 4, 0, 3, COLOR.sun);
    this.sunProgress = new Map([
      [this.you, progress()],
      [this.enemy, progress()],
    ]);
    const digits = (x: number, y: number, size: number, ox: number) =>
      add.bitmapText(x, y, DIGIT_FONT, '', size).setLetterSpacing(-6).setOrigin(ox, 0.5).setDepth(DEPTH.hud);
    this.youTotal = digits(BAR.x - 10, BAR.y + BAR.h / 2 + 1, DIGIT_SIZE * 1.3, 1);
    this.enemyTotal = digits(BAR.x + BAR.w + 10, BAR.y + BAR.h / 2 + 1, DIGIT_SIZE * 1.3, 0);
    this.clock = digits(W / 2, BAR.y + BAR.h + 15, DIGIT_SIZE * 0.85, 0.5).setTint(0xb8bcc8);
    this.stats = add.text(14, H - 10, '', { ...textStyle(16, CSS.youText), align: 'left' }).setOrigin(0, 1).setDepth(DEPTH.hud);
    this.enemyStats = add
      .text(W - 14, H - 10, '', { ...textStyle(16, CSS.enemyText), align: 'right' })
      .setOrigin(1, 1)
      .setDepth(DEPTH.hud);
    new RoundButton(scene, PAUSE.x, PAUSE.y, PAUSE.r, 'II', 18, DEPTH.hud, () => handlers.pause());

    this.percentButtons = [...SEND_PERCENTS].reverse().map((p, i) => ({
      p,
      button: new RoundButton(scene, W - 40, 250 + i * 74, 30, `%${p}`, 18, DEPTH.hud, () => (this.percent = p)),
    }));

    this.info = add
      .text(0, 0, '', { ...textStyle(16), align: 'left', backgroundColor: '#14161cdd', padding: { x: 12, y: 8 } })
      .setDepth(DEPTH.overlay)
      .setVisible(false);
  }

  update(): void {
    this.drawBar();
    this.updatePercent();
    this.updateStats();
    this.updateMenu();
    this.updateInfo();
  }

  // ---------------------------------------------------------------- üst çubuk

  private drawBar(): void {
    const w = this.world;
    const mine = w.totalUnits(this.you);
    const theirs = w.totalUnits(this.enemy);
    const share = mine + theirs > 0 ? mine / (mine + theirs) : 0.5;
    this.barMine.setDisplaySize(BAR.w * share, BAR.h);
    this.setText(this.youTotal, String(Math.floor(mine)));
    this.setText(this.enemyTotal, String(Math.floor(theirs)));
    const s = Math.floor(w.tick / w.rules.ticksPerSecond);
    this.setText(this.clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    this.drawSuns(this.you);
    this.drawSuns(this.enemy);
  }

  /** Moral güneşleri: dolu = kazanılmış, sıradaki güneşte ilerleme yayı (K9.2). */
  private drawSuns(player: PlayerId): void {
    const p = this.world.players[player];
    const levels = this.world.rules.morale.levels;
    const suns = this.suns.get(player) ?? [];
    suns.forEach((sun, i) => {
      const earned = i < p.level;
      sun.setTint(earned ? COLOR.sun : COLOR.panel).setAlpha(earned ? 1 : 0.7);
    });
    const bar = this.sunProgress.get(player);
    const next = suns[p.level];
    if (!bar) return;
    if (!next) {
      bar.setVisible(false); // tüm güneşler dolu
      return;
    }
    const from = levels[p.level].threshold;
    const done = Math.max(0, Math.min(1, (p.points - from) / (levels[p.level + 1].threshold - from)));
    const w = SUN.r * 2 * done;
    bar.setVisible(done > 0).setPosition(next.x - SUN.r, bar.y).setDisplaySize(w, 3);
  }

  private updatePercent(): void {
    // Yazı rengini değiştirmek dokuyu yeniden çizer; yalnızca seçim değişince yap.
    if (this.percent === this.shownPercent) return;
    this.shownPercent = this.percent;
    for (const b of this.percentButtons) b.button.setOn(b.p === this.percent);
  }

  /** Alt köşeler: senin (sol) ve rakibin (sağ) savunma, saldırı, hız çarpanları (moral × demirhane). */
  private updateStats(): void {
    this.setText(this.stats, `Sen   ${this.statLine(this.you)}`);
    this.setText(this.enemyStats, `${this.statLine(this.enemy)}   Rakip`);
  }

  private statLine(player: PlayerId): string {
    const w = this.world;
    const pct = (v: number) => `%${Math.round(v * 100)}`;
    const speed = w.rules.morale.levels[w.players[player].level].speed;
    return `Savunma ${pct(w.playerDefense(player))}   Saldırı ${pct(w.attackMultiplier(player))}   Hız ${pct(speed)}`;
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
      return;
    }
    const b = this.world.buildings[this.infoBuilding];
    this.setText(this.info, describe(this.world, this.you, b));
    const x = Math.min(W - this.info.width - 8, Math.max(8, b.x - this.info.width / 2));
    const above = b.y - 52 - this.info.height;
    const y = above > 50 ? above : b.y + 52;
    this.info.setPosition(x, y).setVisible(true);
  }

  // ---------------------------------------------------------------- paneller

  /** Duraklatma menüsü. Maç, `resume` çağrılana kadar durur. */
  showPause(): void {
    this.closeMenu();
    this.closeInfo();
    const o = new Overlay(this.scene);
    const cx = W / 2;
    o.text(cx, 150, 'Duraklatıldı', textStyle(56, '#ffd23f'));
    const item = (i: number, label: string, color: number, act: () => void) =>
      o.button(cx, 260 + i * 92, 360, 68, label, color, () => {
        o.destroy();
        act();
      });
    item(0, 'Devam et', COLOR.you, () => this.handlers.resume());
    item(1, 'Yeniden başla', COLOR.panel, () => this.handlers.restart());
    item(2, 'Nasıl oynanır', COLOR.panel, () => showGuide(this.scene, 'Geri', () => this.showPause()));
    item(3, 'Ana menü', COLOR.panel, () => this.handlers.mainMenu());
  }

  showGameOver(won: boolean | null): void {
    this.closeMenu();
    this.closeInfo();
    const o = new Overlay(this.scene, 0.6);
    const cx = W / 2;
    const title = won === null ? 'Berabere' : won ? 'Kazandın!' : 'Kaybettin';
    const s = Math.floor(this.world.tick / this.world.rules.ticksPerSecond);
    o.text(cx, H / 2 - 110, title, textStyle(72, won ? '#ffd23f' : CSS.text));
    o.text(cx, H / 2 - 40, `Süre ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, textStyle(22, CSS.dim));
    o.button(cx, H / 2 + 50, 320, 68, 'Tekrar oyna', COLOR.you, () => this.handlers.restart());
    o.button(cx, H / 2 + 142, 320, 60, 'Ana menü', COLOR.panel, () => this.handlers.mainMenu());
  }

  private setText(t: Phaser.GameObjects.Text | Phaser.GameObjects.BitmapText, s: string): void {
    if (t.text !== s) t.setText(s);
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
  const who = b.owner === NEUTRAL ? 'Tarafsız' : b.owner === you ? 'Senin' : 'Rakip';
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
  if (b.type === 'forge') lines.push('Tüm binalarına saldırı ve savunma bonusu');
  lines.push(`Savunma %${Math.round(world.defenseMultiplier(b) * 100)}`);
  if (b.task?.kind === 'upgrade') lines.push(`Yükseltiliyor → Seviye ${b.level + 1}`);
  if (b.task?.kind === 'convert') lines.push(`Dönüşüyor → ${TYPE_NAME[b.task.to]}`);
  return lines.join('\n');
}
