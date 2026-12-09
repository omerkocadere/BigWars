/** Kare süresi ölçümü. Saf TypeScript; Phaser'a bağlı değil. */

export interface Stat {
  avg: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export interface FrameSummary {
  frames: number;
  seconds: number;
  fps: number;
  /** İki kare başlangıcı arası süre (ms): ekranda görülen akıcılık. */
  interval: Stat;
  /** Kare başına JS işi (ms): güncelleme + çizim komutlarının hazırlanması. GPU süresi dahil değil. */
  work: Stat;
  /** 20 ms'yi aşan kare aralıklarının oranı (0-1). */
  over20ms: number;
  /** 33 ms'yi aşan kare aralıklarının oranı (0-1): gözle görülen takılma. */
  over33ms: number;
}

/** Performans kapısının hedefleri (docs/performans-kapisi.md): orta telefonda 60, ucuzda 30 fps. */
export function fpsVerdict(fps: number): string {
  if (fps >= 57) return '60 hedefi ✓';
  if (fps >= 29) return '30 hedefi ✓';
  return 'hedef altı ✗';
}

/** En yakın sıra yöntemiyle yüzdelik. `sorted` artan sırada olmalı. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

export function summarize(values: readonly number[]): Stat {
  if (values.length === 0) return { avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const s = [...values].sort((a, b) => a - b);
  let sum = 0;
  for (const v of s) sum += v;
  return {
    avg: sum / s.length,
    p50: percentile(s, 0.5),
    p95: percentile(s, 0.95),
    p99: percentile(s, 0.99),
    max: s[s.length - 1],
  };
}

export class FrameRecorder {
  private intervals: number[] = [];
  private work: number[] = [];
  private lastStart = -1;
  private stepStart = -1;

  /** Kare başında çağrılır (Phaser: PRE_STEP). */
  frameStart(now: number): void {
    if (this.lastStart >= 0) this.intervals.push(now - this.lastStart);
    this.lastStart = now;
    this.stepStart = now;
  }

  /** Kare sonunda çağrılır (Phaser: POST_RENDER). */
  frameEnd(now: number): void {
    if (this.stepStart < 0) return;
    this.work.push(now - this.stepStart);
    this.stepStart = -1;
  }

  reset(): void {
    this.intervals = [];
    this.work = [];
    this.lastStart = -1;
    this.stepStart = -1;
  }

  summary(): FrameSummary {
    const n = this.intervals.length;
    let total = 0;
    let over20 = 0;
    let over33 = 0;
    for (const v of this.intervals) {
      total += v;
      if (v > 20) over20++;
      if (v > 33.4) over33++;
    }
    return {
      frames: n,
      seconds: total / 1000,
      fps: total > 0 ? (n * 1000) / total : 0,
      interval: summarize(this.intervals),
      work: summarize(this.work),
      over20ms: n ? over20 / n : 0,
      over33ms: n ? over33 / n : 0,
    };
  }
}
