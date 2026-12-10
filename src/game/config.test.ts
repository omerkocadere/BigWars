import { describe, expect, it } from 'vitest';
import { MODES } from '../content/modes.ts';
import { World } from '../core/world.ts';
import { readGameConfig } from './config.ts';
import { COLOR, PlayerColors } from './palette.ts';

describe('maç ayarları', () => {
  it('adres çubuğundaki geçerli değerleri okuyor', () => {
    expect(readGameConfig('?bot=saldirgan&think=10&seed=5&mode=ffa4&map=quad-02')).toEqual({
      mode: 'ffa4',
      map: 'quad-02',
      bot: 'saldirgan',
      thinkEvery: 10,
      seed: 5,
      demo: null,
      skipMenu: false,
      stress: false,
    });
    expect(readGameConfig('?stress')).toMatchObject({ stress: true, skipMenu: true });
    expect(readGameConfig('?demo').demo).toBe('zor');
    expect(readGameConfig('?demo').skipMenu).toBe(true);
    expect(readGameConfig('?play').skipMenu).toBe(true);
    expect(readGameConfig('?demo=ekonomist').demo).toBe('ekonomist');
  });

  it('geçersiz değerlerde varsayılana dönüyor', () => {
    const c = readGameConfig('?bot=yok&think=0&mode=hiç&seed=abc');
    expect(c).toMatchObject({ mode: 'duel', bot: 'orta', thinkEvery: 5 });
    expect(Number.isInteger(c.seed)).toBe(true);
  });
});

describe('renkler', () => {
  const colors = (id: keyof typeof MODES, you = 1) => {
    const m = MODES[id];
    return new PlayerColors(new World(m.map, undefined, { teams: m.teams }), you);
  };

  it('sen her zaman mavi, tarafsız gri; 1v1 rakip turuncu', () => {
    const c = colors('duel');
    expect(c.of(1)).toBe(COLOR.you);
    expect(c.of(0)).toBe(COLOR.neutral);
    expect(c.of(2)).toBe(COLOR.enemies[0]);
    expect(colors('duel', 2).of(1)).toBe(COLOR.enemies[0]);
  });

  it('herkes herkese karşı: her rakip ayrı renk', () => {
    const c = colors('ffa4');
    expect(new Set([c.of(1), c.of(2), c.of(3), c.of(4)]).size).toBe(4);
  });

  it('2v2: müttefik turkuaz, rakipler sıcak renkler', () => {
    const c = colors('team2v2');
    expect(c.of(3)).toBe(COLOR.ally);
    expect([c.of(2), c.of(4)]).toEqual([...COLOR.teamEnemies]);
    expect(c.text[1]).toMatch(/^#[0-9a-f]{6}$/);
  });
});
