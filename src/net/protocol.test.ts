import { describe, expect, it } from 'vitest';
import { MODE_IDS, MODES } from '../content/modes.ts';
import { parseClientMessage, parseCommand, parseServerMessage, seatOrder } from './protocol.ts';

describe('iletiler', () => {
  it('geçerli istemci iletilerini çözer', () => {
    expect(parseClientMessage('{"t":"hello","v":1}')).toEqual({ t: 'hello', v: 1 });
    expect(parseClientMessage('{"t":"create","mode":"ffa4"}')).toEqual({ t: 'create', mode: 'ffa4' });
    expect(parseClientMessage('{"t":"join","code":"0427"}')).toEqual({ t: 'join', code: '0427' });
    expect(parseClientMessage('{"t":"start"}')).toEqual({ t: 'start' });
    expect(parseClientMessage('{"t":"hash","tick":100,"h":4294967295}')).toEqual({ t: 'hash', tick: 100, h: 4294967295 });
  });

  it('bozuk iletileri reddeder', () => {
    for (const bad of [
      'yazı',
      '[]',
      '{"t":"create","mode":"savas"}',
      '{"t":"join","code":"12"}',
      '{"t":"join","code":"12a4"}',
      '{"t":"hash","tick":-1,"h":0}',
      '{"t":"bilinmeyen"}',
      `{"t":"join","code":"${'1'.repeat(5000)}"}`,
    ]) {
      expect(parseClientMessage(bad), bad.slice(0, 40)).toBeNull();
    }
  });

  it('komutun biçimini denetler, fazla alanları atar', () => {
    expect(parseCommand({ kind: 'send', player: 2, from: [1, 3], to: 5, percent: 75, extra: 1 })).toEqual({
      kind: 'send',
      player: 2,
      from: [1, 3],
      to: 5,
      percent: 75,
    });
    expect(parseCommand({ kind: 'convert', player: 1, building: 4, to: 'tower' })).toEqual({
      kind: 'convert',
      player: 1,
      building: 4,
      to: 'tower',
    });
    expect(parseCommand({ kind: 'send', player: 1, from: [], to: 5, percent: 50 })).toBeNull();
    expect(parseCommand({ kind: 'send', player: 1, from: [1], to: 5, percent: 60 })).toBeNull();
    expect(parseCommand({ kind: 'send', player: 9, from: [1], to: 5, percent: 50 })).toBeNull();
    expect(parseCommand({ kind: 'convert', player: 1, building: 4, to: 'castle' })).toBeNull();
    expect(parseCommand({ kind: 'upgrade', player: 1, building: 1.5 })).toBeNull();
  });

  it('turdaki bozuk komut bütün turu geçersiz kılar', () => {
    expect(parseServerMessage('{"t":"turn","n":3,"cmds":[]}')).toEqual({ t: 'turn', n: 3, cmds: [] });
    expect(parseServerMessage('{"t":"turn","n":3,"cmds":[{"kind":"x"}]}')).toBeNull();
    expect(parseServerMessage('{"t":"turn","n":3,"cmds":[],"left":[2]}')).toEqual({ t: 'turn', n: 3, cmds: [], left: [2] });
  });

  it('yer sırası her yeri bir kez verir; 2v2de ilk ikisi aynı takımda', () => {
    for (const id of MODE_IDS) {
      const order = seatOrder(id);
      expect([...order].sort()).toEqual(Array.from({ length: MODES[id].map.players }, (_, i) => i));
    }
    const [a, b] = seatOrder('team2v2');
    expect(MODES.team2v2.teams[a]).toBe(MODES.team2v2.teams[b]);
  });
});
