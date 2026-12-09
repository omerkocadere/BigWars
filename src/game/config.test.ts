import { describe, expect, it } from 'vitest';
import { readGameConfig } from './config.ts';
import { COLOR, ownerColor } from './palette.ts';

describe('maç ayarları', () => {
  it('adres çubuğundaki geçerli değerleri okuyor', () => {
    expect(readGameConfig('?bot=saldirgan&think=10&seed=5&map=duel-01')).toEqual({
      map: 'duel-01',
      bot: 'saldirgan',
      thinkEvery: 10,
      seed: 5,
      demo: null,
      skipMenu: false,
      stress: false,
    });
    expect(readGameConfig('?stress')).toMatchObject({ stress: true, skipMenu: true });
    expect(readGameConfig('?demo').demo).toBe('saldirgan');
    expect(readGameConfig('?demo').skipMenu).toBe(true);
    expect(readGameConfig('?play').skipMenu).toBe(true);
    expect(readGameConfig('?demo=ekonomist').demo).toBe('ekonomist');
  });

  it('geçersiz değerlerde varsayılana dönüyor', () => {
    const c = readGameConfig('?bot=yok&think=0&map=hiç&seed=abc');
    expect(c).toMatchObject({ map: 'duel-01', bot: 'ekonomist', thinkEvery: 20 });
    expect(Number.isInteger(c.seed)).toBe(true);
  });
});

describe('renkler', () => {
  it('oyuncu her zaman mavi, tarafsız gri, rakip turuncu', () => {
    expect(ownerColor(1, 1)).toBe(COLOR.you);
    expect(ownerColor(2, 2)).toBe(COLOR.you);
    expect(ownerColor(0, 1)).toBe(COLOR.neutral);
    expect(ownerColor(2, 1)).toBe(COLOR.enemies[0]);
    expect(ownerColor(1, 2)).toBe(COLOR.enemies[0]);
  });
});
