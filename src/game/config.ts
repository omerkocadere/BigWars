import { isPresetName, type PresetName } from '../ai/SimpleBot.ts';
import { MAPS } from '../content/maps/index.ts';

/** Maç ayarları. Adres çubuğundan değiştirilebilir: ?bot=saldirgan&think=10&seed=5&demo&play */
export interface GameConfig {
  readonly map: string;
  readonly bot: PresetName;
  /** Botun kaç adımda bir düşündüğü (20 = saniyede bir). */
  readonly thinkEvery: number;
  /** Botun rastgele sayı tohumu; verilmezse her maç farklı. */
  readonly seed: number;
  /** Gösteri: senin yerine de bot oynar (?demo=saldirgan). İzlemek ve ölçmek için. */
  readonly demo: PresetName | null;
  /** Ana menüyü atla, maç hemen başlasın (?play, ?demo ya da ?stress). Test ve ölçüm için. */
  readonly skipMenu: boolean;
  /** Performans testi: ~1000 asker yürür, 30 sn ölçülür (?stress). */
  readonly stress: boolean;
}

export function readGameConfig(search: string): GameConfig {
  const q = new URLSearchParams(search);
  const map = q.get('map') ?? '';
  const bot = q.get('bot') ?? '';
  const think = Number(q.get('think'));
  const seed = Number(q.get('seed'));
  const demo = q.get('demo');
  return {
    map: Object.hasOwn(MAPS, map) ? map : 'duel-01',
    bot: isPresetName(bot) ? bot : 'ekonomist',
    thinkEvery: Number.isInteger(think) && think >= 1 && think <= 200 ? think : 20,
    seed: q.has('seed') && Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31),
    demo: demo === null ? null : isPresetName(demo) ? demo : 'saldirgan',
    skipMenu: q.has('play') || q.has('stress') || demo !== null,
    stress: q.has('stress'),
  };
}
