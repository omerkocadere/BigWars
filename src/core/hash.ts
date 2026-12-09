import type { World } from './world.ts';

/**
 * Dünyanın durum özeti (FNV-1a, 32 bit). Sayıların tam ikili gösterimi karıştırılır;
 * aynı durum = aynı özet. Belirlenimcilik testleri ve tekrar izleme doğrulaması için.
 */
export function stateHash(world: World): number {
  const buf = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  const num = (v: number) => {
    buf.setFloat64(0, v);
    for (let i = 0; i < 8; i++) {
      h ^= buf.getUint8(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  const TYPES = { village: 1, tower: 2, forge: 3 } as const;

  num(world.tick);
  num(world.over ? 1 : 0);
  num(world.winner ?? -1);
  num(world.winnerTeam ?? -1);
  for (const b of world.buildings) {
    num(TYPES[b.type]);
    num(b.level);
    num(b.owner);
    num(b.units);
    num(b.prodTicks);
    num(b.task ? b.task.endTick : -1);
    num(b.task?.kind === 'convert' ? TYPES[b.task.to] : 0);
    num(b.shotCharge);
    num(b.lastCaptureTick);
  }
  for (const p of world.players) {
    num(p.team);
    num(p.points);
    num(p.level);
    num(p.idleTicks);
    num(p.alive ? 1 : 0);
  }
  for (const d of world.dispatches) {
    num(d.owner);
    num(d.from);
    num(d.to);
    num(d.remaining);
    num(d.gap);
    num(d.split);
  }
  for (const r of world.rows) {
    num(r.id);
    num(r.owner);
    num(r.to);
    num(r.size);
    num(r.slot);
    num(r.dist);
  }
  return h >>> 0;
}
