import * as Phaser from 'phaser';
import type { Bot } from '../ai/bot.ts';
import { PRESETS, simpleBot } from '../ai/SimpleBot.ts';
import { MAPS } from '../content/maps/index.ts';
import { mulberry32 } from '../core/rng.ts';
import { compileRules } from '../core/rules.ts';
import type { Command, PlayerId } from '../core/types.ts';
import { World } from '../core/world.ts';
import { buildAtlas } from './art.ts';
import type { GameConfig } from './config.ts';
import { Controls } from './Controls.ts';
import { Hud } from './Hud.ts';
import { WorldView } from './WorldView.ts';

const RULES = compileRules();
const TICK_MS = 1000 / RULES.ticksPerSecond;
/** Sekme arka plandayken biriken süre bir anda oynatılmasın. */
const MAX_FRAME_MS = 250;
/** Oyun 1280×720 birimlik dünyada geçer; telefonda net görünsün diye 1.5 kat çizilir. */
const RENDER_SCALE = 1.5;
const YOU: PlayerId = 1;
const BOT: PlayerId = 2;

declare global {
  interface Window {
    /** Geliştirme sırasında konsoldan ve test araçlarından erişim. */
    __game?: { world: World; scene: GameScene };
  }
}

/**
 * Faz 2 gri kutu maçı: sen (mavi, 1. oyuncu) bota karşı. Çekirdek sabit adımla
 * (saniyede 20) ilerler; ekran adımlar arasında yürüyüşü yumuşatır.
 */
export class GameScene extends Phaser.Scene {
  private readonly config: GameConfig;
  private world!: World;
  private bot!: Bot;
  /** Gösteri ayarında senin yerine oynayan bot. */
  private autopilot: Bot | null = null;
  private view!: WorldView;
  private controls!: Controls;
  private hud!: Hud;
  private acc = 0;
  private started = false;
  private ended = false;

  constructor(config: GameConfig) {
    super('game');
    this.config = config;
  }

  /** `again`: "Tekrar oyna" ile açıldı; başlangıç ekranı atlanır. */
  create(data: { again?: boolean } = {}): void {
    buildAtlas(this);
    const map = MAPS[this.config.map];
    this.scale.setGameSize(map.width * RENDER_SCALE, map.height * RENDER_SCALE);
    this.cameras.main.setZoom(RENDER_SCALE).centerOn(map.width / 2, map.height / 2);
    this.world = new World(map, RULES, { recordEvents: true });
    this.bot = simpleBot(PRESETS[this.config.bot])(mulberry32(this.config.seed));
    const { demo } = this.config;
    this.autopilot = demo ? simpleBot(PRESETS[demo])(mulberry32(this.config.seed + 1)) : null;
    this.acc = 0;
    this.started = false;
    this.ended = false;
    this.view = new WorldView(this, this.world, YOU);
    this.hud = new Hud(this, this.world, YOU, {
      command: (cmd) => this.issue(cmd),
      restart: () => this.scene.restart({ again: true }),
    });
    this.controls = new Controls(this, this.world, YOU, {
      send: (from, to) => {
        const own = from.filter((id) => this.world.buildings[id].owner === YOU);
        if (own.length > 0) this.issue({ kind: 'send', player: YOU, from: own, to, percent: this.hud.percent });
        this.hud.closeMenu();
      },
      tapOwn: (id) => (this.hud.menuOpen ? this.hud.closeMenu() : this.hud.openMenu(id)),
      inspect: (id) => this.hud.showInfo(id),
      tapEmpty: () => {
        this.hud.closeMenu();
        this.hud.closeInfo();
      },
    });
    if (data.again) this.started = true;
    else this.hud.showStart(() => (this.started = true));
    if (import.meta.env.DEV) window.__game = { world: this.world, scene: this };
  }

  override update(time: number, delta: number): void {
    const w = this.world;
    if (this.started && !w.over) {
      this.acc += Math.min(delta, MAX_FRAME_MS);
      while (this.acc >= TICK_MS && !w.over) {
        if (w.tick % this.config.thinkEvery === 0) {
          if (w.players[BOT].alive) for (const cmd of this.bot.think(w, BOT)) w.command(cmd);
          if (this.autopilot && w.players[YOU].alive) for (const cmd of this.autopilot.think(w, YOU)) w.command(cmd);
        }
        w.step();
        this.view.handleEvents(w.events, time);
        this.acc -= TICK_MS;
      }
    }
    this.view.draw(w.over ? 0 : this.acc / TICK_MS, time, this.controls);
    this.hud.update();
    if (w.over && !this.ended) {
      this.ended = true;
      this.controls.cancel();
      this.hud.showGameOver(w.winner === null ? null : w.winner === YOU);
    }
  }

  private issue(cmd: Command): void {
    this.world.command(cmd);
  }
}
