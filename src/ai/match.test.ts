import { describe, expect, it } from 'vitest';
import { MAPS } from '../content/maps/index.ts';
import { MODES, MODE_IDS } from '../content/modes.ts';
import { World } from '../core/world.ts';
import { runMatch, type MatchOptions } from './match.ts';
import { PRESETS, simpleBot } from './SimpleBot.ts';

const map = MAPS['duel-01'];
const duel = (seed: number, extra: Partial<MatchOptions> = {}): MatchOptions => ({
  map,
  bots: [simpleBot(PRESETS.saldirgan), simpleBot(PRESETS.ekonomist)],
  seed,
  ...extra,
});

describe('duel-01 haritası', () => {
  it('geçerli ve x ekseninde ayna simetrik', () => {
    expect(() => new World(map)).not.toThrow();
    const key = (b: (typeof map.buildings)[number], x: number, owner: number) =>
      `${b.type}/${b.level}/${owner}/${b.units}/${x}/${b.y}`;
    const swap = (o: number) => (o === 0 ? 0 : 3 - o);
    const left = map.buildings.map((b) => key(b, b.x, b.owner)).sort();
    const mirrored = map.buildings.map((b) => key(b, map.width - b.x, swap(b.owner))).sort();
    expect(mirrored).toEqual(left);
  });
});

describe('bot maçı', () => {
  it('aynı tohum aynı maçı veriyor', () => {
    const a = runMatch(duel(7));
    const b = runMatch(duel(7));
    expect(b).toEqual(a);
    expect(runMatch(duel(8)).hash).not.toBe(a.hash);
  });

  it('botlar geçersiz komut vermiyor ve maçlar süre dolmadan bitiyor', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const r = runMatch(duel(seed));
      expect(r.rejected).toBe(0);
      expect(r.reason).toBe('elimination');
      expect(r.winner).not.toBeNull();
      expect(r.units[r.winner === 1 ? 2 : 1]).toBe(0);
    }
  });

  it('süre dolunca en çok askeri olan kazanıyor', () => {
    const r = runMatch(duel(3, { maxSeconds: 20 }));
    expect(r.reason).toBe('time');
    expect(r.ticks).toBe(400);
    const best = r.units[1] > r.units[2] ? 1 : r.units[2] > r.units[1] ? 2 : null;
    expect(r.winner).toBe(best);
  });

  it('bot sayısı haritaya uymazsa hata veriyor', () => {
    expect(() => runMatch(duel(1, { bots: [simpleBot(PRESETS.saldirgan)] }))).toThrow(/2 oyunculu/);
  });
});

describe('çok oyunculu bot maçı (K12)', () => {
  it.each(MODE_IDS)('%s: botlar geçersiz komut vermiyor, maç bitiyor, kazanan takım tutarlı', (id) => {
    const mode = MODES[id];
    for (let seed = 1; seed <= 3; seed++) {
      const r = runMatch({
        map: mode.map,
        teams: mode.teams,
        bots: mode.teams.map((_, i) => simpleBot(i % 2 ? PRESETS.ekonomist : PRESETS.saldirgan)),
        seed,
      });
      expect(r.rejected).toBe(0);
      expect(r.reason).toBe('elimination');
      expect(r.winnerTeam).not.toBeNull();
      expect(mode.teams[r.winner! - 1]).toBe(r.winnerTeam);
      // Kaybeden takımların hiç askeri kalmadı.
      mode.teams.forEach((team, i) => {
        if (team !== r.winnerTeam) expect(r.units[i + 1]).toBe(0);
      });
    }
  });
});

describe('zorluklar (Faz 3)', () => {
  const wins = (a: keyof typeof PRESETS, b: keyof typeof PRESETS, n: number) => {
    let won = 0;
    for (let i = 0; i < n; i++) {
      const swap = i % 2 === 1;
      const bots = swap ? [simpleBot(PRESETS[b]), simpleBot(PRESETS[a])] : [simpleBot(PRESETS[a]), simpleBot(PRESETS[b])];
      const r = runMatch({ map, bots, seed: 100 + i, thinkEvery: 5 });
      expect(r.rejected).toBe(0);
      if (r.winner === (swap ? 2 : 1)) won++;
    }
    return won / n;
  };

  it('zor ortayı, orta kolayı açıkça yeniyor', () => {
    expect(wins('zor', 'orta', 20)).toBeGreaterThanOrEqual(0.65);
    expect(wins('orta', 'kolay', 20)).toBeGreaterThanOrEqual(0.85);
  });
});
