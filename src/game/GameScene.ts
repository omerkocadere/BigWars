import * as Phaser from 'phaser';
import type { Bot } from '../ai/bot.ts';
import { PRESETS, simpleBot, type PresetName } from '../ai/SimpleBot.ts';
import { mapFor, MODES, type ModeId } from '../content/modes.ts';
import { mulberry32 } from '../core/rng.ts';
import { compileRules } from '../core/rules.ts';
import type { Command, PlayerId } from '../core/types.ts';
import { World } from '../core/world.ts';
import { connection, disconnect, type NetClient } from '../net/client.ts';
import { MatchDriver } from '../net/driver.ts';
import { buildAtlas } from './art.ts';
import { addGround, roadsOf } from './ground.ts';
import type { GameConfig } from './config.ts';
import { Controls } from './Controls.ts';
import { Hud, upgradeBlocker } from './Hud.ts';
import { CSS, PlayerColors } from './palette.ts';
import { DEPTH, fitView, VIEW } from './layout.ts';
import type { MatchStart } from './MenuScene.ts';
import { playWorldSounds } from './audio.ts';
import { sound } from './sound.ts';
import type { OnlineStart } from './OnlineScene.ts';
import { STRESS_DRIVE_EVERY, StressTest } from './StressTest.ts';
import { textStyle } from './ui.ts';
import { WorldView } from './WorldView.ts';

const RULES = compileRules();
const TICK_MS = 1000 / RULES.ticksPerSecond;
/** Sekme arka plandayken biriken süre bir anda oynatılmasın. */
const MAX_FRAME_MS = 250;
/** Çevrimiçi: geride kalan adım bundan çoksa bir karede fazladan ilerlenir (yetişmek için). */
const CATCH_UP = { above: 6, maxPerFrame: 12 } as const;
/** Çevrimiçi: tur bu kadar süre gelmezse "bağlantı bekleniyor" yazar (ms). */
const STALL_MS = 1500;

declare global {
  interface Window {
    /** Geliştirme sırasında konsoldan ve test araçlarından erişim. */
    __game?: { world: World; scene: GameScene };
    /** Geliştirmede menüyü dokunmadan sürmek için (harita seçici). */
    __menu?: { openMaps: () => void };
  }
}

/**
 * Maç: sen (mavi) ve diğer yerlerde botlar ya da çevrimiçi oyuncular (K12). Çekirdek sabit
 * adımla (saniyede 20) ilerler; ekran adımlar arasında yürüyüşü yumuşatır.
 * - Yerel maçta uygulama arka plana geçince maç duraklar.
 * - Çevrimiçi maçta adımlar sunucunun turlarıyla ilerler (MatchDriver); duraklatma yoktur.
 */
export class GameScene extends Phaser.Scene {
  private readonly config: GameConfig;
  private world!: World;
  /** Senin oyuncu kimliğin: yerelde 1, çevrimiçinde sunucunun verdiği yer. */
  private you: PlayerId = 1;
  /** Çevrimiçi maçta turları uygulayan sürücü ve bağlantı; yerel maçta null. */
  private driver: MatchDriver | null = null;
  private net: NetClient | null = null;
  private netOff: Array<() => void> = [];
  private waitText: Phaser.GameObjects.Text | null = null;
  private stalledMs = 0;
  private overSent = false;
  /** Botlar: oyuncu kimliği ve beyni. Takım arkadaşı da bottur. */
  private bots: Array<{ player: PlayerId; bot: Bot }> = [];
  /** Gösteri ayarında senin yerine oynayan bot. */
  private autopilot: Bot | null = null;
  /** Performans testi açıksa yükü süren ve ölçen nesne; botlar o sırada oynamaz. */
  private stress: StressTest | null = null;
  private view!: WorldView;
  private controls!: Controls;
  private hud!: Hud;
  private botName: PresetName = 'orta';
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
  create(data: Partial<MatchStart> & Partial<OnlineStart> = {}): void {
    buildAtlas(this);
    fitView(this);
    const online = data.online ?? null;
    const stress = !online && (data.stress ?? this.config.stress);
    this.mode = online ? online.mode : stress ? 'duel' : (data.mode ?? this.config.mode);
    this.botName = data.bot ?? this.config.bot;
    const mode = MODES[this.mode];
    // Her maç yeni tohum (adresle sabitlenebilir): botlar ve eşitlik bozucu (K1.5).
    const seed = online ? online.seed : (data.seed ?? this.config.seed);
    this.driver = online ? new MatchDriver(online, RULES) : null;
    this.world = this.driver ? this.driver.world : new World(mapFor(mode, seed, data.map ?? this.config.map), RULES, { recordEvents: true, teams: mode.teams, seed });
    this.you = online ? online.you : 1;
    // Yeniden oyna aynı haritayı açar (seçildiyse); rastgeleyse yeni tohum yeni harita seçer.
    const start: MatchStart = { bot: this.botName, mode: this.mode, stress, ...(data.map ? { map: data.map } : {}) };
    this.stress = stress
      ? new StressTest(this, this.world, () => this.scene.start('menu'), () => this.scene.restart(start))
      : null;
    // Yerel maç: rakipler seçilen zorlukta, takım arkadaşı Orta oynar. Çevrimiçinde botları
    // sürücü oynatır (her istemcide aynı).
    this.bots = [];
    for (let id = 1; id < this.world.players.length && !online; id++) {
      if (id === this.you) continue;
      const preset = this.world.isAlly(id, this.you) ? 'orta' : this.botName;
      this.bots.push({ player: id, bot: simpleBot(PRESETS[preset])(mulberry32(seed + id)) });
    }
    const { demo } = this.config;
    this.autopilot = demo && !online ? simpleBot(PRESETS[demo])(mulberry32(seed + 101)) : null;
    this.setupNet(online !== null);
    this.acc = 0;
    this.paused = false;
    this.ended = false;
    this.eliminatedShown = false;
    const colors = new PlayerColors(this.world, this.you);
    addGround(this, this.world.map.name, this.world.buildings, roadsOf(this.world), this.world.map.theme, this.world.map.relief);
    this.view = new WorldView(this, this.world, colors);
    this.hud = new Hud(this, this.world, this.you, colors, {
      online: online !== null,
      command: (cmd) => this.issue(cmd),
      pause: () => this.pause(),
      resume: () => this.resume(),
      // Yeniden başlarken yeni tohum: aynı maç birebir tekrar etmesin. Çevrimiçinde lobiye dön.
      restart: () =>
        online ? this.leaveOnline('online') : this.scene.restart({ ...start, seed: newSeed() } satisfies MatchStart),
      mainMenu: () => (online ? this.leaveOnline('menu') : this.scene.start('menu')),
    });
    if (!stress && this.world.map.title) this.hud.banner(this.world.map.title);
    if (stress) sound.stopMusic();
    else sound.startMusic('battle');
    this.controls = new Controls(this, this.world, this.you, {
      send: (from, to) => {
        const own = from.filter((id) => this.world.buildings[id].owner === this.you);
        if (own.length > 0) this.issue({ kind: 'send', player: this.you, from: own, to, percent: this.hud.percent });
        this.hud.closeMenu();
      },
      // Aynı binaya yine dokunmak menüyü kapatır; başka binaya dokunmak onun menüsünü açar.
      tapOwn: (id) => {
        sound.play('select');
        if (this.hud.menuTarget === id) this.hud.closeMenu();
        else this.hud.openMenu(id);
      },
      // Çift dokunuş yükseltir; olmuyorsa binanın üstünde sebebi yazar.
      doubleTapOwn: (id) => {
        this.hud.closeMenu();
        const b = this.world.buildings[id];
        const why = upgradeBlocker(this.world, this.you, b);
        if (why) {
          sound.play('error');
          this.hud.flash(b.x, b.y - 44, why, CSS.dim);
        } else this.issue({ kind: 'upgrade', player: this.you, building: id });
      },
      inspect: (id) => this.hud.showInfo(id),
      tapEmpty: () => {
        this.hud.closeMenu();
        this.hud.closeInfo();
      },
    });
    // Çevrimiçinde arka plana geçmek maçı durdurmaz; dönünce geride kalan adımlara yetişilir.
    const onHidden = () => {
      if (!online) this.pause();
    };
    this.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.HIDDEN, onHidden));
    if (import.meta.env.DEV) window.__game = { world: this.world, scene: this };
  }

  pause(): void {
    if (this.paused || this.world.over) return;
    if (this.driver) {
      this.hud.showPause(); // çevrimiçi: menü açılır, maç sürer
      return;
    }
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
    if (this.driver) {
      this.stepOnline(time, delta);
    } else if (!this.paused && !w.over) {
      this.acc += Math.min(delta, MAX_FRAME_MS);
      while (this.acc >= TICK_MS && !w.over) {
        if (this.stress) {
          if (w.tick % STRESS_DRIVE_EVERY === 0) this.stress.drive();
        } else if (w.tick % this.config.thinkEvery === 0) {
          for (const { player, bot } of this.bots) {
            if (w.players[player].alive) for (const cmd of bot.think(w, player)) w.command(cmd);
          }
          if (this.autopilot && w.players[this.you].alive) for (const cmd of this.autopilot.think(w, this.you)) w.command(cmd);
        }
        w.step();
        this.view.handleEvents(w.events, time);
        if (!this.stress) playWorldSounds(w.events, w, this.you);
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
      if (this.driver && !this.overSent) {
        this.overSent = true;
        this.net?.send({ t: 'over' });
      }
      const result = w.winnerTeam === null ? 'draw' : w.hasWon(this.you) ? 'won' : 'lost';
      sound.stopMusic();
      sound.play(result === 'lost' ? 'lose' : 'win');
      this.hud.showGameOver(result);
    } else if (!w.over && !w.players[this.you].alive && !this.eliminatedShown) {
      this.eliminatedShown = true;
      this.controls.cancel();
      sound.play('lose');
      this.hud.showEliminated();
    }
  }

  private issue(cmd: Command): void {
    if (this.driver) this.net?.send({ t: 'cmd', cmd }); // sunucunun turuyla herkeste aynı adımda uygulanır
    else if (!this.world.command(cmd).ok) {
      sound.play('error');
      return;
    }
    // Çevrimiçinde komut birkaç adım sonra uygulanır; ses hemen çalar (dokunuşa cevap).
    sound.play(cmd.kind === 'send' ? 'send' : 'upgradeStart');
  }

  // ---------------------------------------------------------------- çevrimiçi

  private setupNet(online: boolean): void {
    for (const off of this.netOff) off();
    this.netOff = [];
    this.waitText = null;
    this.stalledMs = 0;
    this.overSent = false;
    this.net = online ? connection() : null;
    if (!this.net) return;
    const net = this.net;
    const fail = (title: string, body: string): void => {
      if (this.world.over) return;
      this.waitText?.destroy();
      this.waitText = null;
      this.hud.showNotice(title, body);
    };
    this.netOff.push(
      net.listen((m) => {
        if (m.t === 'turn') this.driver?.receive(m.n, m.cmds, m.left);
        else if (m.t === 'desync') fail('Maç eşitlenemedi', 'İki cihaz farklı sonuç hesapladı. Bu bir hata; maç burada bitti.');
      }),
      net.onStatus((s) => {
        if (s === 'closed') fail('Bağlantı koptu', 'Sunucuyla bağlantı kesildi. Diğer oyuncular için yerine bot oynuyor.');
      }),
    );
    this.waitText = this.add.text(VIEW.w / 2, 150, 'Maç başlıyor…', textStyle(30, CSS.sunText)).setOrigin(0.5).setDepth(DEPTH.overlay);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of this.netOff) off();
      this.netOff = [];
    });
  }

  /** Çevrimiçi adımlar: yalnızca turu gelmiş adımlar oynanır; geride kalınca hızlanır. */
  private stepOnline(time: number, delta: number): void {
    const d = this.driver!;
    const w = this.world;
    if (w.over) return;
    this.acc += Math.min(delta, MAX_FRAME_MS);
    let steps = 0;
    while (this.acc >= TICK_MS && d.ready) {
      d.step();
      this.view.handleEvents(w.events, time);
      playWorldSounds(w.events, w, this.you);
      this.acc -= TICK_MS;
      steps++;
    }
    // Arka plandan dönünce ya da ağ takılınca birikmiş turlara yetiş.
    while (d.backlog > CATCH_UP.above && steps < CATCH_UP.maxPerFrame && d.ready) {
      d.step();
      this.view.handleEvents(w.events, time);
      steps++;
    }
    if (!d.ready) this.acc = Math.min(this.acc, TICK_MS); // beklerken süre biriktirme
    for (const [tick, h] of d.hashes) this.net?.send({ t: 'hash', tick, h });
    d.hashes.length = 0;
    this.stalledMs = steps > 0 ? 0 : this.stalledMs + delta;
    if (this.waitText) {
      const waiting = w.tick === 0 || this.stalledMs > STALL_MS;
      this.waitText.setVisible(waiting && !w.over).setText(w.tick === 0 ? 'Maç başlıyor…' : 'Bağlantı bekleniyor…');
    }
  }

  /** Çevrimiçi maçtan çık: sunucuya bildir, bağlantıyı kapat, lobiye ya da menüye dön. */
  private leaveOnline(to: 'online' | 'menu'): void {
    this.net?.send({ t: 'leave' });
    disconnect();
    this.scene.start(to);
  }
}

/** Yeni maç tohumu (32 bit). */
function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}
