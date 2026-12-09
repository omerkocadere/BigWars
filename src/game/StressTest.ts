import * as Phaser from 'phaser';
import { mulberry32 } from '../core/rng.ts';
import { NEUTRAL } from '../core/types.ts';
import type { World } from '../core/world.ts';
import { FrameRecorder, fpsVerdict, type FrameSummary } from '../render/perf.ts';
import { DEPTH, VIEW } from './layout.ts';
import { COLOR, CSS } from './palette.ts';
import { Overlay, textStyle } from './ui.ts';

/**
 * Yoldaki ve çıkmayı bekleyen asker toplamı bu sayının altına inince yeni gönderim yapılır.
 * Ekranda ortalama ~1000 asker eder (Faz 2 bitiş ölçütü: 1000 asker ekrandayken akıcı).
 */
const TARGET = 1150;
/** Sahipli binaların askeri her yoklamada en az bu kadara tamamlanır. */
const TOPUP = 80;
/** Kaç adımda bir yük yoklanır (10 adım = 0,5 sn). */
export const STRESS_DRIVE_EVERY = 10;
const SENDS_PER_DRIVE = 3;
const WARMUP_MS = 5000;
const MEASURE_MS = 30000;
const LABEL_MS = 500;

/**
 * Telefonda performans testi: gerçek maç sahnesi (binalar, arayüz, kule atışları) açıkken
 * ekranda ~1000 asker sürekli yürür. 5 sn ısınma, 30 sn ölçüm; sonuç ekranda ve konsolda
 * (`[perf]`, Android'de `adb logcat`). Kuralları bozan tek şey: binaların askeri elle
 * tamamlanır, böylece yük hiç düşmez. Ölçüm docs/performans-kapisi.md ile aynı.
 */
export class StressTest {
  private readonly scene: Phaser.Scene;
  private readonly world: World;
  private readonly onExit: () => void;
  private readonly onAgain: () => void;
  private readonly random = mulberry32(1);
  private readonly recorder = new FrameRecorder();
  private readonly label: Phaser.GameObjects.Text;
  private phaseStart = -1;
  private measuring = false;
  private done = false;
  private unitSum = 0;
  private unitFrames = 0;
  private lastLabel = 0;

  constructor(scene: Phaser.Scene, world: World, onExit: () => void, onAgain: () => void) {
    this.scene = scene;
    this.world = world;
    this.onExit = onExit;
    this.onAgain = onAgain;
    // Sol yarı mavi, sağ yarı turuncu, ortadaki binalar tarafsız (tarafsız kuleler herkese ateş eder).
    for (const b of world.buildings) {
      b.owner = b.x < VIEW.w / 2 ? 1 : b.x > VIEW.w / 2 ? 2 : NEUTRAL;
      b.units = TOPUP;
    }
    this.label = scene.add
      .text(VIEW.w / 2, 88, '', textStyle(18, '#ffd23f'))
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);
    const onStart = () => this.recorder.frameStart(performance.now());
    const onEnd = () => this.recorder.frameEnd(performance.now());
    scene.game.events.on(Phaser.Core.Events.PRE_STEP, onStart);
    scene.game.events.on(Phaser.Core.Events.POST_RENDER, onEnd);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.game.events.off(Phaser.Core.Events.PRE_STEP, onStart);
      scene.game.events.off(Phaser.Core.Events.POST_RENDER, onEnd);
    });
  }

  /** Yükü tutar: askerleri tamamlar, yoldaki asker azsa yeni gönderimler yapar. */
  drive(): void {
    const w = this.world;
    for (const b of w.buildings) if (b.owner !== NEUTRAL && b.units < TOPUP) b.units = TOPUP;
    let inFlight = 0;
    for (const r of w.rows) inFlight += r.size;
    for (const d of w.dispatches) inFlight += d.remaining;
    if (inFlight >= TARGET) return;
    const busy = new Set(w.dispatches.map((d) => d.from));
    for (let k = 0; k < SENDS_PER_DRIVE; k++) {
      const sources = w.buildings.filter((b) => b.owner !== NEUTRAL && !busy.has(b.id));
      if (sources.length === 0) return;
      const s = sources[Math.floor(this.random() * sources.length)];
      const targets = w.buildings.filter((b) => b.owner !== s.owner);
      if (targets.length === 0) return;
      const t = targets[Math.floor(this.random() * targets.length)];
      w.command({ kind: 'send', player: s.owner, from: [s.id], to: t.id, percent: 100 });
      busy.add(s.id);
    }
  }

  /** Her kare çağrılır: evreyi ilerletir, ekrandaki askeri sayar, yazıyı günceller. */
  frame(now: number): void {
    if (this.done) return;
    if (this.phaseStart < 0) this.phaseStart = now;
    const elapsed = now - this.phaseStart;
    if (!this.measuring && elapsed >= WARMUP_MS) {
      this.measuring = true;
      this.phaseStart = now;
      this.recorder.reset();
      this.unitSum = 0;
      this.unitFrames = 0;
    } else if (this.measuring) {
      let units = 0;
      for (const r of this.world.rows) units += r.size;
      this.unitSum += units;
      this.unitFrames++;
      if (elapsed >= MEASURE_MS || this.world.over) {
        this.finish();
        return;
      }
    }
    if (now - this.lastLabel >= LABEL_MS) {
      this.lastLabel = now;
      const fps = this.scene.game.loop.actualFps.toFixed(0);
      let units = 0;
      for (const r of this.world.rows) units += r.size;
      const phase = this.measuring
        ? `ölçüm ${Math.floor(elapsed / 1000)}/${MEASURE_MS / 1000} sn`
        : `ısınma ${Math.ceil((WARMUP_MS - elapsed) / 1000)} sn`;
      this.label.setText(`Performans testi · ${phase} · ${fps} fps · ekranda ${units} asker`);
    }
  }

  /** Duraklatılınca ölçüm geçersizdir; ısınmadan yeniden başlar. */
  restartMeasure(): void {
    if (this.done) return;
    this.measuring = false;
    this.phaseStart = -1;
  }

  private finish(): void {
    this.done = true;
    this.label.setVisible(false);
    const s = this.recorder.summary();
    const units = this.unitFrames > 0 ? Math.round(this.unitSum / this.unitFrames) : 0;
    const gpu = gpuName(this.scene);
    console.log(`[perf] ${JSON.stringify({ units, gpu, ...round(s) })}`);
    this.showResult(s, units, gpu);
  }

  private showResult(s: FrameSummary, units: number, gpu: string): void {
    const o = new Overlay(this.scene, 0.85);
    const cx = VIEW.w / 2;
    const good = s.fps >= 29;
    o.text(cx, 90, 'Performans testi', textStyle(44, '#ffd23f'));
    o.text(cx, 175, `${s.fps.toFixed(1)} fps · ${fpsVerdict(s.fps)}`, textStyle(52, good ? CSS.text : CSS.enemy));
    const lines = [
      `Ekranda ortalama ${units} asker`,
      `Takılma (33 ms'yi aşan kare): %${(s.over33ms * 100).toFixed(1)}`,
      `Kare aralığı: %95'i ${s.interval.p95.toFixed(1)} ms, %99'u ${s.interval.p99.toFixed(1)} ms altında`,
      `Kare başına işlem: ortalama ${s.work.avg.toFixed(1)} ms, en kötü %5'te ${s.work.p95.toFixed(1)} ms`,
      `Ekran kartı: ${gpu}`,
    ];
    o.text(cx, 330, lines.join('\n'), { ...textStyle(21, CSS.dim), lineSpacing: 10 });
    o.button(cx - 180, 560, 320, 64, 'Tekrar ölç', COLOR.panel, () => this.onAgain());
    o.button(cx + 180, 560, 320, 64, 'Ana menü', COLOR.you, () => this.onExit());
  }
}

/** Ekran kartının adı (ör. "Mali-G72"); tarayıcı vermiyorsa "bilinmiyor". */
function gpuName(scene: Phaser.Scene): string {
  const renderer = scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  const gl = renderer.gl as WebGLRenderingContext | undefined;
  if (!gl) return 'Canvas (WebGL yok)';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return typeof name === 'string' && name.length > 0 ? name : 'bilinmiyor';
}

/** Konsol kaydı için sayıları 0,1'e yuvarlar. */
function round(s: FrameSummary): Record<string, unknown> {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    fps: r1(s.fps),
    frames: s.frames,
    over33: r1(s.over33ms * 100),
    intervalP95: r1(s.interval.p95),
    intervalP99: r1(s.interval.p99),
    workAvg: r1(s.work.avg),
    workP95: r1(s.work.p95),
  };
}
