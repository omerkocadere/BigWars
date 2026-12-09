import { describe, expect, it } from 'vitest';
import { FrameRecorder, percentile, summarize } from '../render/perf.ts';
import { buildSuite, DEFAULT_PARAMS, readParams } from './params.ts';
import { mulberry32 } from '../core/rng.ts';
import { insertionSortBy } from './sort.ts';

describe('percentile / summarize', () => {
  const oneToHundred = Array.from({ length: 100 }, (_, i) => i + 1);

  it('en yakın sıra yüzdeliği verir', () => {
    expect(percentile(oneToHundred, 0.5)).toBe(50);
    expect(percentile(oneToHundred, 0.95)).toBe(95);
    expect(percentile(oneToHundred, 0.99)).toBe(99);
    expect(percentile([], 0.5)).toBe(0);
  });

  it('sırasız girdiyi özetler', () => {
    const s = summarize([30, 10, 20]);
    expect(s.avg).toBe(20);
    expect(s.p50).toBe(20);
    expect(s.max).toBe(30);
  });
});

describe('FrameRecorder', () => {
  it('kare aralığını, fps değerini ve kare işini ölçer', () => {
    const r = new FrameRecorder();
    for (const t of [0, 16, 32, 48, 64]) {
      r.frameStart(t);
      r.frameEnd(t + 4);
    }
    const s = r.summary();
    expect(s.frames).toBe(4);
    expect(s.fps).toBeCloseTo(62.5);
    expect(s.work.avg).toBe(4);
    expect(s.over20ms).toBe(0);
  });

  it('uzun kareleri sayar ve reset sonrası ilk aralığı atlar', () => {
    const r = new FrameRecorder();
    r.frameStart(0);
    r.frameStart(500);
    r.reset();
    for (const t of [1000, 1016, 1056, 1072]) r.frameStart(t);
    const s = r.summary();
    expect(s.frames).toBe(3);
    expect(s.over20ms).toBeCloseTo(1 / 3);
    expect(s.over33ms).toBeCloseTo(1 / 3);
  });
});

describe('params', () => {
  it('parametresiz adres 6 ayarlık seri verir, ilki 2000 asker Blitter', () => {
    const suite = buildSuite('');
    expect(suite).toHaveLength(6);
    expect(suite[0]).toMatchObject({ units: 2000, mode: 'blitter', sort: true, hd: false });
    expect(suite.some((p) => p.hd)).toBe(true);
    expect(suite.some((p) => p.mode === 'image')).toBe(true);
  });

  it('parametreli adres tek ayar verir ve sınırları uygular', () => {
    const suite = buildSuite('?units=999999&sort=0&hd=1&mode=image');
    expect(suite).toHaveLength(1);
    expect(suite[0]).toMatchObject({ units: 20000, sort: false, hd: true, mode: 'image' });
    expect(readParams('?units=abc').units).toBe(DEFAULT_PARAMS.units);
    expect(readParams('?mode=xyz').mode).toBe('blitter');
  });
});

describe('insertionSortBy', () => {
  it('indeksleri anahtara göre kararlı sıralar', () => {
    const keys = new Float32Array([5, 1, 3, 1, 0]);
    const order = new Int32Array([0, 1, 2, 3, 4]);
    insertionSortBy(order, keys);
    expect([...order]).toEqual([4, 1, 3, 2, 0]);
  });

  it('rastgele veride Array.sort ile aynı sonucu verir', () => {
    const rnd = mulberry32(3);
    const keys = new Float32Array(500).map(() => Math.round(rnd() * 100));
    const order = new Int32Array(500).map((_, i) => i);
    insertionSortBy(order, keys);
    const expected = [...Array(500).keys()].sort((a, b) => keys[a] - keys[b] || a - b);
    expect([...order]).toEqual(expected);
  });
});

describe('mulberry32', () => {
  it('aynı tohumla aynı diziyi üretir', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
    const v = mulberry32(7)();
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });
});
