import * as Phaser from 'phaser';
import { ATLAS, FONT, UNIT_FRAMES, UNIT_H, UNIT_W, buildAtlas } from './atlas.ts';
import type { BenchParams } from './params.ts';
import { FrameRecorder, type FrameSummary } from './perf.ts';
import { mulberry32 } from '../core/rng.ts';
import { insertionSortBy } from './sort.ts';
import { UnitBlitter } from '../render/UnitBlitter.ts';

/**
 * Faz 0 performans kapısı: 20 bina arasında sürekli yürüyen 2000 asker.
 * Gerçek oyunun çizim yükünü taklit eder: 8'li sıralar, yürüme animasyonu,
 * y'ye göre derinlik sıralaması, saniyede 20 kez değişen bina sayaçları.
 * Oyun kuralı yoktur; amaç yalnızca çizim ve güncelleme maliyetini ölçmektir.
 */

const WORLD_W = 1280;
const WORLD_H = 720;
const TEAM_COLORS = [0x9a9a9a, 0xe0533d, 0x3d7be0, 0x4fb35a, 0xe0b83d];
const SQUAD = 40; // bir gönderimdeki asker
const ROW = 8; // sıra genişliği
const ROW_INTERVAL = 0.3; // sıralar arası çıkış aralığı (sn)
const SPEED = 60; // px/sn
const RADIUS = 28; // askerler bina kenarından çıkar
const LANE = 5.5; // sıradaki askerler arası yanal mesafe (px)
const TICK = 0.05; // simülasyon adımı: 20/sn
const WALK_FPS = 8;

export interface BenchResult {
  params: BenchParams;
  summary: FrameSummary;
  visibleAvg: number;
  renderer: string;
  gpu: string;
  canvas: string;
  dpr: number;
  userAgent: string;
}

export interface BenchStatus {
  phase: 'warmup' | 'measure' | 'done';
  run: number;
  runs: number;
  params: BenchParams;
  results: BenchResult[];
}

declare global {
  interface Window {
    __bench?: BenchStatus;
  }
}

export class BenchScene extends Phaser.Scene {
  private readonly suite: BenchParams[];
  private readonly results: BenchResult[] = [];

  private runIndex = 0;
  private p!: BenchParams;
  private rng: () => number = Math.random;
  private recorder = new FrameRecorder();
  private status!: BenchStatus;

  private frames: Phaser.Textures.Frame[] = [];
  private pool = 0;
  // mode=blitter: askerler tek Blitter içinde Bob; mode=image: her asker ayrı Image nesnesi
  private blitter: UnitBlitter | null = null;
  private bobs: Phaser.GameObjects.Bob[] = [];
  private images: Phaser.GameObjects.Image[] = [];
  private ys = new Float32Array(0); // sıralama anahtarı: askerin son y'si
  private order = new Int32Array(0); // arkadan öne asker indeksleri
  // Asker başına veri (yapısal diziler: hızlı, çöp üretmez)
  private sx = new Float32Array(0);
  private sy = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private t0 = new Float64Array(0);
  private invDur = new Float32Array(0);
  private walkPhase = new Float32Array(0);
  private visible = new Uint8Array(0);
  private frameIdx = new Int8Array(0);
  // Bölük başına veri
  private squadSize = new Int16Array(0);
  private squadTo = new Int16Array(0);
  private squadTeam = new Int8Array(0);
  private squadEnd = new Float64Array(0);
  // Bina başına veri
  private bx: number[] = [];
  private by: number[] = [];
  private bTeam: number[] = [];
  private bCount: number[] = [];
  private bShown: number[] = [];
  private bBody: Phaser.GameObjects.Image[] = [];
  private bLabel: Phaser.GameObjects.BitmapText[] = [];

  private hud!: Phaser.GameObjects.Text;
  private phaseEnd = 0;
  private nextTick = 0;
  private nextHud = 0;
  private visibleNow = 0;
  private visibleSum = 0;
  private visibleSamples = 0;

  constructor(suite: BenchParams[]) {
    super('bench');
    this.suite = suite;
  }

  init(data: { index?: number }): void {
    this.runIndex = data.index ?? 0;
    this.p = this.suite[this.runIndex];
  }

  create(): void {
    const p = this.p;
    const now = this.game.loop.time / 1000;
    this.rng = mulberry32(p.seed);
    this.recorder = new FrameRecorder();
    this.visibleSum = 0;
    this.visibleSamples = 0;

    const zoom = p.hd ? 1.5 : 1;
    this.scale.setGameSize(WORLD_W * zoom, WORLD_H * zoom);
    this.cameras.main.setZoom(zoom).centerOn(WORLD_W / 2, WORLD_H / 2);

    buildAtlas(this);
    this.frames = UNIT_FRAMES.map((name) => this.textures.getFrame(ATLAS, name));
    this.createBuildings();
    this.createUnits(now);

    this.hud = this.add
      .text(8, 8, '', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffffff',
        backgroundColor: '#000000b0',
        padding: { x: 6, y: 4 },
      })
      .setDepth(100);

    const onStart = () => this.recorder.frameStart(performance.now());
    const onEnd = () => this.recorder.frameEnd(performance.now());
    this.game.events.on(Phaser.Core.Events.PRE_STEP, onStart);
    this.game.events.on(Phaser.Core.Events.POST_RENDER, onEnd);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.PRE_STEP, onStart);
      this.game.events.off(Phaser.Core.Events.POST_RENDER, onEnd);
    });

    this.phaseEnd = now + p.warmup;
    this.nextTick = now;
    this.nextHud = 0;
    this.status = {
      phase: 'warmup',
      run: this.runIndex + 1,
      runs: this.suite.length,
      params: p,
      results: this.results,
    };
    window.__bench = this.status;
  }

  update(timeMs: number): void {
    const now = timeMs / 1000;

    for (let s = 0; s < this.squadEnd.length; s++) {
      if (now >= this.squadEnd[s]) {
        this.arrive(s);
        this.dispatch(s, this.squadTo[s], now, false);
      }
    }

    let ticks = 0;
    while (now >= this.nextTick && ticks < 5) {
      this.tick();
      this.nextTick += TICK;
      ticks++;
    }
    if (now > this.nextTick) this.nextTick = now;

    this.visibleNow = this.moveUnits(now);
    this.updatePhase(now);

    if (now >= this.nextHud) {
      this.nextHud = now + 0.5;
      this.updateHud(now);
    }
  }

  private createBuildings(): void {
    const n = this.p.buildings;
    const cols = Math.max(2, Math.ceil(Math.sqrt((n * WORLD_W) / WORLD_H)));
    const rows = Math.max(2, Math.ceil(n / cols));
    const slots: Array<[number, number]> = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) slots.push([c, r]);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }

    const margin = 90;
    const stepX = (WORLD_W - 2 * margin) / (cols - 1);
    const stepY = (WORLD_H - 2 * margin) / (rows - 1);
    this.bx = [];
    this.by = [];
    this.bTeam = [];
    this.bCount = [];
    this.bShown = [];
    this.bBody = [];
    this.bLabel = [];

    for (let i = 0; i < n; i++) {
      const [c, r] = slots[i];
      const x = margin + c * stepX + (this.rng() - 0.5) * 50;
      const y = margin + r * stepY + (this.rng() - 0.5) * 40;
      const team = i < 4 ? i + 1 : this.rng() < 0.4 ? 0 : 1 + Math.floor(this.rng() * 4);
      const count = 10 + Math.floor(this.rng() * 40);

      this.add.image(x, y + 22, ATLAS, 'shadow').setDepth(0);
      const body = this.add.image(x, y, ATLAS, 'building').setTint(TEAM_COLORS[team]).setDepth(1);
      const label = this.add.bitmapText(x, y - 42, FONT, String(count)).setOrigin(0.5).setDepth(20);

      this.bx.push(x);
      this.by.push(y);
      this.bTeam.push(team);
      this.bCount.push(count);
      this.bShown.push(count);
      this.bBody.push(body);
      this.bLabel.push(label);
    }
  }

  /**
   * `units` ekranda ortalama görünen asker sayısıdır. Sırasını bekleyen asker binanın içindedir
   * ve çizilmez; her asker bir turda (sıra sayısı - 1) × ROW_INTERVAL kadar gizli kalır.
   * Havuz bu oran kadar büyütülür: havuz = hedef × (ort. yol + bekleme) / ort. yol.
   */
  private poolSize(): number {
    let sum = 0;
    let pairs = 0;
    for (let a = 0; a < this.bx.length; a++) {
      for (let b = a + 1; b < this.bx.length; b++) {
        sum += Math.max(1, Math.hypot(this.bx[b] - this.bx[a], this.by[b] - this.by[a]) - 2 * RADIUS);
        pairs++;
      }
    }
    const avgDur = sum / Math.max(1, pairs) / SPEED;
    const wait = (Math.ceil(SQUAD / ROW) - 1) * ROW_INTERVAL;
    return Math.round((this.p.units * (avgDur + wait)) / avgDur);
  }

  private createUnits(now: number): void {
    const u = this.poolSize();
    this.sx = new Float32Array(u);
    this.sy = new Float32Array(u);
    this.vx = new Float32Array(u);
    this.vy = new Float32Array(u);
    this.t0 = new Float64Array(u);
    this.invDur = new Float32Array(u);
    this.walkPhase = new Float32Array(u);
    this.visible = new Uint8Array(u);
    this.frameIdx = new Int8Array(u).fill(-1);
    this.ys = new Float32Array(u);
    this.order = new Int32Array(u);
    this.pool = u;
    this.bobs = [];
    this.images = [];
    this.blitter = null;
    if (this.p.mode === 'blitter') {
      this.blitter = new UnitBlitter(this, 0, 0, ATLAS);
      this.add.existing(this.blitter);
      this.blitter.setDepth(10);
    }
    for (let i = 0; i < u; i++) {
      if (this.blitter) this.bobs.push(this.blitter.create(0, 0, this.frames[0]));
      else this.images.push(this.add.image(0, 0, ATLAS, UNIT_FRAMES[0]).setVisible(false).setDepth(10));
      this.walkPhase[i] = this.rng() * 4;
      this.order[i] = i;
    }

    const squads = Math.ceil(u / SQUAD);
    this.squadSize = new Int16Array(squads);
    this.squadTo = new Int16Array(squads);
    this.squadTeam = new Int8Array(squads);
    this.squadEnd = new Float64Array(squads);
    for (let s = 0; s < squads; s++) {
      this.squadSize[s] = Math.min(SQUAD, u - s * SQUAD);
      this.dispatch(s, Math.floor(this.rng() * this.p.buildings), now, true);
    }
  }

  /** Bölüğü `from` binasından rastgele başka bir binaya yollar. `midway`: test başında yolun ortasından başlat. */
  private dispatch(s: number, from: number, now: number, midway: boolean): void {
    const n = this.p.buildings;
    let to = Math.floor(this.rng() * n);
    if (to === from) to = (to + 1 + Math.floor(this.rng() * (n - 1))) % n;
    const team = this.bTeam[from] || 1 + (s % 4);
    const size = this.squadSize[s];

    const dx = this.bx[to] - this.bx[from];
    const dy = this.by[to] - this.by[from];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const travel = Math.max(1, len - 2 * RADIUS);
    const dur = travel / SPEED;
    const rows = Math.ceil(size / ROW);
    const start = midway ? now - this.rng() * dur : now;

    this.squadTo[s] = to;
    this.squadTeam[s] = team;
    this.squadEnd[s] = start + (rows - 1) * ROW_INTERVAL + dur;
    if (!midway) this.bCount[from] = Math.max(0, this.bCount[from] - size);

    const color = TEAM_COLORS[team];
    const flip = dx < 0;
    for (let k = 0; k < size; k++) {
      const i = s * SQUAD + k;
      const lateral = ((k % ROW) - (ROW - 1) / 2) * LANE + (this.rng() - 0.5) * 1.5;
      this.sx[i] = this.bx[from] + ux * RADIUS - uy * lateral;
      this.sy[i] = this.by[from] + uy * RADIUS + ux * lateral;
      this.vx[i] = ux * travel;
      this.vy[i] = uy * travel;
      this.t0[i] = start + Math.floor(k / ROW) * ROW_INTERVAL;
      this.invDur[i] = 1 / dur;
      if (this.blitter) {
        const bob = this.bobs[i];
        bob.tint = color;
        bob.flipX = flip;
      } else {
        this.images[i].setTint(color).setFlipX(flip);
      }
    }
  }

  private arrive(s: number): void {
    const to = this.squadTo[s];
    const team = this.squadTeam[s];
    const size = this.squadSize[s];
    if (this.bTeam[to] === team) {
      this.bCount[to] = Math.min(999, this.bCount[to] + size);
    } else {
      this.bCount[to] -= size;
      if (this.bCount[to] < 0) {
        this.bCount[to] = -this.bCount[to];
        this.bTeam[to] = team;
        this.bBody[to].setTint(TEAM_COLORS[team]);
      }
    }
  }

  /** 20/sn: üretim ve sayaç güncellemesi (gerçek oyundaki simülasyon adımının yerine). */
  private tick(): void {
    for (let b = 0; b < this.bCount.length; b++) {
      if (this.bTeam[b] !== 0 && this.bCount[b] < 999 && this.rng() < 0.3) this.bCount[b]++;
      if (this.bCount[b] !== this.bShown[b]) {
        this.bShown[b] = this.bCount[b];
        this.bLabel[b].setText(String(this.bCount[b]));
      }
    }
  }

  private moveUnits(now: number): number {
    return this.blitter ? this.moveBobs(now, this.blitter) : this.moveImages(now);
  }

  /** Blitter yolu: Bob'ları konumlandır, kendi sıralamamızla çizim listesini kur. */
  private moveBobs(now: number, blitter: UnitBlitter): number {
    const { sort, anim } = this.p;
    const walkClock = now * WALK_FPS;
    const halfW = UNIT_W / 2;
    const halfH = UNIT_H / 2;
    for (let i = 0; i < this.pool; i++) {
      const t = (now - this.t0[i]) * this.invDur[i];
      if (t < 0 || t >= 1) {
        // Binanın içinde: çizilmez. Sıralama anahtarı kapıdaki konumda kalsın ki
        // asker çıktığında dizide büyük sıçrama olmasın.
        this.visible[i] = 0;
        this.ys[i] = t < 0 ? this.sy[i] : this.sy[i] + this.vy[i];
        continue;
      }
      const y = this.sy[i] + this.vy[i] * t;
      const bob = this.bobs[i];
      bob.x = this.sx[i] + this.vx[i] * t - halfW;
      bob.y = y - halfH;
      this.ys[i] = y;
      this.visible[i] = 1;
      if (anim) {
        const f = Math.trunc(walkClock + this.walkPhase[i]) & 3;
        if (f !== this.frameIdx[i]) {
          bob.setFrame(this.frames[f]);
          this.frameIdx[i] = f;
        }
      }
    }
    if (sort) insertionSortBy(this.order, this.ys);

    const list = blitter.drawList;
    list.length = 0;
    for (let k = 0; k < this.pool; k++) {
      const i = this.order[k];
      if (this.visible[i]) list.push(this.bobs[i]);
    }
    return list.length;
  }

  /** Image yolu (karşılaştırma için): her asker ayrı oyun nesnesi, sıralamayı Phaser yapar. */
  private moveImages(now: number): number {
    const { sort, anim } = this.p;
    const walkClock = now * WALK_FPS;
    let shown = 0;
    for (let i = 0; i < this.pool; i++) {
      const img = this.images[i];
      const t = (now - this.t0[i]) * this.invDur[i];
      if (t < 0 || t >= 1) {
        if (this.visible[i]) {
          img.setVisible(false);
          this.visible[i] = 0;
        }
        continue;
      }
      if (!this.visible[i]) {
        img.setVisible(true);
        this.visible[i] = 1;
      }
      const y = this.sy[i] + this.vy[i] * t;
      img.x = this.sx[i] + this.vx[i] * t;
      img.y = y;
      if (sort) img.depth = 10 + y * 0.0001;
      if (anim) {
        const f = Math.trunc(walkClock + this.walkPhase[i]) & 3;
        if (f !== this.frameIdx[i]) {
          img.setFrame(this.frames[f], false, false);
          this.frameIdx[i] = f;
        }
      }
      shown++;
    }
    return shown;
  }

  private updatePhase(now: number): void {
    const st = this.status;
    if (st.phase === 'warmup' && now >= this.phaseEnd) {
      st.phase = 'measure';
      this.recorder.reset();
      this.phaseEnd = now + this.p.duration;
    } else if (st.phase === 'measure') {
      this.visibleSum += this.visibleNow;
      this.visibleSamples++;
      if (now >= this.phaseEnd) this.finish();
    }
  }

  private finish(): void {
    const result: BenchResult = {
      params: this.p,
      summary: this.recorder.summary(),
      visibleAvg: this.visibleSamples ? this.visibleSum / this.visibleSamples : 0,
      ...rendererInfo(this.game),
    };
    this.results.push(result);
    this.status.phase = 'done';
    console.info('[bench] ' + JSON.stringify(result));

    if (this.runIndex + 1 < this.suite.length) {
      this.time.delayedCall(300, () => this.scene.restart({ index: this.runIndex + 1 }));
    } else {
      console.info('[bench] SERİ BİTTİ ' + JSON.stringify(this.results.map(compact)));
    }
  }

  private updateHud(now: number): void {
    const p = this.p;
    const st = this.status;
    const lines: string[] = [];
    const fps = this.game.loop.actualFps.toFixed(0);
    const left = Math.max(0, this.phaseEnd - now).toFixed(0);
    const phase = st.phase === 'warmup' ? `ISINMA ${left} sn` : st.phase === 'measure' ? `ÖLÇÜM ${left} sn` : 'BİTTİ';
    lines.push(`Test ${st.run}/${st.runs} · ${describe(p)}`);
    lines.push(`${phase} · anlık ${fps} fps · ekranda ${this.visibleNow} asker (havuz ${this.pool})`);
    if (this.results.length) {
      lines.push('');
      this.results.forEach((r, i) => lines.push(resultLine(i, r)));
    }
    if (this.results.length === this.suite.length && this.results.length) {
      const r = this.results[0];
      lines.push('', `${r.renderer} · ${r.canvas} · dpr ${r.dpr} · ${r.gpu}`);
    }
    this.hud.setText(lines);
  }
}

function describe(p: BenchParams): string {
  const parts = [`${p.units} asker`, `${p.buildings} bina`, p.hd ? '1920x1080' : '1280x720'];
  if (!p.sort) parts.push('sıralama kapalı');
  if (!p.anim) parts.push('animasyon kapalı');
  if (p.mode === 'image') parts.push('Image nesneleri');
  return parts.join(' · ');
}

function verdict(fps: number): string {
  if (fps >= 57) return '60 hedefi ✓';
  if (fps >= 29) return '30 hedefi ✓';
  return 'hedef altı ✗';
}

function resultLine(i: number, r: BenchResult): string {
  const s = r.summary;
  return (
    `${i + 1}) ${describe(r.params)} → ${s.fps.toFixed(1)} fps (${verdict(s.fps)}) · ` +
    `p95 ${s.interval.p95.toFixed(1)} ms · JS işi ${s.work.avg.toFixed(1)} ms · ` +
    `takılma %${(s.over33ms * 100).toFixed(1)} · ekranda ort ${Math.round(r.visibleAvg)}`
  );
}

function compact(r: BenchResult) {
  const s = r.summary;
  return {
    test: describe(r.params),
    fps: +s.fps.toFixed(1),
    p95ms: +s.interval.p95.toFixed(1),
    p99ms: +s.interval.p99.toFixed(1),
    jsMs: +s.work.avg.toFixed(2),
    jsP95ms: +s.work.p95.toFixed(2),
    over33: +(s.over33ms * 100).toFixed(2),
    visible: Math.round(r.visibleAvg),
  };
}

function rendererInfo(game: Phaser.Game): Pick<BenchResult, 'renderer' | 'gpu' | 'canvas' | 'dpr' | 'userAgent'> {
  const isGL = game.renderer.type === Phaser.WEBGL;
  let gpu = '-';
  if (isGL) {
    const gl = (game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }
  return {
    renderer: isGL ? 'WebGL' : 'Canvas',
    gpu,
    canvas: `${game.canvas.width}x${game.canvas.height}`,
    dpr: window.devicePixelRatio,
    userAgent: navigator.userAgent,
  };
}
