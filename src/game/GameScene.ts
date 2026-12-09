import * as Phaser from 'phaser';
import type { Bot } from '../ai/bot.ts';
import { PRESETS, simpleBot, type PresetName } from '../ai/SimpleBot.ts';
import { MODES, type ModeId } from '../content/modes.ts';
import { mulberry32 } from '../core/rng.ts';
import { compileRules } from '../core/rules.ts';
import type { Command, PlayerId } from '../core/types.ts';
import { World } from '../core/world.ts';
import { buildAtlas } from './art.ts';
import { addGround } from './ground.ts';
import type { GameConfig } from './config.ts';
import { Controls } from './Controls.ts';
import { Hud } from './Hud.ts';
import { PlayerColors } from './palette.ts';
import { fitView } from './layout.ts';
import type { MatchStart } from './MenuScene.ts';
import { STRESS_DRIVE_EVERY, StressTest } from './StressTest.ts';
import { WorldView } from './WorldView.ts';

const RULES = compileRules();
const TICK_MS = 1000 / RULES.ticksPerSecond;
/** Sekme arka plandayken biriken süre bir anda oynatılmasın. */
const MAX_FRAME_MS = 250;
const YOU: PlayerId = 1;

declare global {
  interface Window {
    /** Geliştirme sırasında konsoldan ve test araçlarından erişim. */
    __game?: { world: World; scene: GameScene };
  }
}

/**
 * Maç: sen (mavi, 1. oyuncu) ve diğer yerlerde botlar (K12). Çekirdek sabit adımla (saniyede 20)
 * ilerler; ekran adımlar arasında yürüyüşü yumuşatır. Uygulama arka plana geçince maç duraklar.
 */
export class GameScene extends Phaser.Scene {
  private readonly config: GameConfig;
  private world!: World;
  /** Botlar: oyuncu kimliği ve beyni. Takım arkadaşı da bottur. */
  private bots: Array<{ player: PlayerId; bot: Bot }> = [];
  /** Gösteri ayarında senin yerine oynayan bot. */
  private autopilot: Bot | null = null;
  /** Performans testi açıksa yükü süren ve ölçen nesne; botlar o sırada oynamaz. */
  private stress: StressTest | null = null;
  private view!: WorldView;
  private controls!: Controls;
  private hud!: Hud;
  private botName: PresetName = 'ekonomist';
  private mode: ModeId = 'duel';
  private acc = 0;
  private paused = false;
  private ended = false;
  /** Sen elendiğinde bir kez gösterilen panel. */
  private eliminatedShown = false;

  constructor(config: GameConfig) {
    super('game');
    this.config = config;
  }

  /** Menüden gelen seçimler; adresle doğrudan açılınca adres ayarları geçerli. */
  create(data: Partial<MatchStart> = {}): void {
    buildAtlas(this);
    fitView(this);
    const stress = data.stress ?? this.config.stress;
    this.mode = stress ? 'duel' : (data.mode ?? this.config.mode);
    this.botName = data.bot ?? this.config.bot;
    const mode = MODES[this.mode];
    // Her maç yeni tohum (adresle sabitlenebilir): botlar ve eşitlik bozucu (K1.5).
    const seed = data.seed ?? this.config.seed;
    this.world = new World(mode.map, RULES, { recordEvents: true, teams: mode.teams, seed });
    const start: MatchStart = { bot: this.botName, mode: this.mode, stress };
    this.stress = stress
      ? new StressTest(this, this.world, () => this.scene.start('menu'), () => this.scene.restart(start))
      : null;
    // Rakipler seçilen botla, takım arkadaşı ekonomistle oynar.
    this.bots = [];
    for (let id = 1; id < this.world.players.length; id++) {
      if (id === YOU) continue;
      const preset = this.world.isAlly(id, YOU) ? 'ekonomist' : this.botName;
      this.bots.push({ player: id, bot: simpleBot(PRESETS[preset])(mulberry32(seed + id)) });
    }
    const { demo } = this.config;
    this.autopilot = demo ? simpleBot(PRESETS[demo])(mulberry32(seed + 101)) : null;
    this.acc = 0;
    this.paused = false;
    this.ended = false;
    this.eliminatedShown = false;
    const colors = new PlayerColors(this.world, YOU);
    addGround(this, this.world.map.name, this.world.buildings);
    this.view = new WorldView(this, this.world, colors);
    this.hud = new Hud(this, this.world, YOU, colors, {
      command: (cmd) => this.issue(cmd),
      pause: () => this.pause(),
      resume: () => this.resume(),
      // Yeniden başlarken yeni tohum: aynı maç birebir tekrar etmesin.
      restart: () => this.scene.restart({ ...start, seed: newSeed() } satisfies MatchStart),
      mainMenu: () => this.scene.start('menu'),
    });
    this.controls = new Controls(this, this.world, YOU, {
      send: (from, to) => {
        const own = from.filter((id) => this.world.buildings[id].owner === YOU);
        if (own.length > 0) this.issue({ kind: 'send', player: YOU, from: own, to, percent: this.hud.percent });
        this.hud.closeMenu();
      },
      // Aynı binaya yine dokunmak menüyü kapatır; başka binaya dokunmak onun menüsünü açar.
      tapOwn: (id) => (this.hud.menuTarget === id ? this.hud.closeMenu() : this.hud.openMenu(id)),
      inspect: (id) => this.hud.showInfo(id),
      tapEmpty: () => {
        this.hud.closeMenu();
        this.hud.closeInfo();
      },
    });
    const onHidden = () => this.pause();
    this.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.HIDDEN, onHidden));
    if (import.meta.env.DEV) window.__game = { world: this.world, scene: this };
  }

  pause(): void {
    if (this.paused || this.world.over) return;
    this.paused = true;
    this.controls.cancel();
    this.hud.showPause();
  }

  private resume(): void {
    this.paused = false;
    this.acc = 0;
    this.stress?.restartMeasure();
  }

  override update(time: number, delta: number): void {
    const w = this.world;
    if (!this.paused && !w.over) {
      this.acc += Math.min(delta, MAX_FRAME_MS);
      while (this.acc >= TICK_MS && !w.over) {
        if (this.stress) {
          if (w.tick % STRESS_DRIVE_EVERY === 0) this.stress.drive();
        } else if (w.tick % this.config.thinkEvery === 0) {
          for (const { player, bot } of this.bots) {
            if (w.players[player].alive) for (const cmd of bot.think(w, player)) w.command(cmd);
          }
          if (this.autopilot && w.players[YOU].alive) for (const cmd of this.autopilot.think(w, YOU)) w.command(cmd);
        }
        w.step();
        this.view.handleEvents(w.events, time);
        this.acc -= TICK_MS;
      }
    }
    this.view.draw(w.over ? 0 : this.acc / TICK_MS, time, this.controls);
    this.hud.update();
    if (this.stress) {
      if (!this.paused) this.stress.frame(performance.now());
      return; // testte maç sonu ekranı yok; sonucu test gösterir
    }
    if (w.over && !this.ended) {
      this.ended = true;
      this.controls.cancel();
      this.hud.showGameOver(w.winnerTeam === null ? 'draw' : w.hasWon(YOU) ? 'won' : 'lost');
    } else if (!w.over && !w.players[YOU].alive && !this.eliminatedShown) {
      this.eliminatedShown = true;
      this.controls.cancel();
      this.hud.showEliminated();
    }
  }

  private issue(cmd: Command): void {
    this.world.command(cmd);
  }
}

/** Yeni maç tohumu (32 bit). */
function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
