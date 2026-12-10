import { isPresetName, type PresetName } from '../ai/SimpleBot.ts';
import { isModeId, type ModeId } from '../content/modes.ts';

/** Maç ayarları. Adres çubuğundan değiştirilebilir: ?mode=ffa4&map=quad-02&bot=zor&think=5&seed=5&demo&play */
export interface GameConfig {
  /** Maç türü (K12.1): duel, ffa3, ffa4, team2v2. */
  readonly mode: ModeId;
  /** Haritayı sabitler (yalnız o türün haritasıysa); verilmezse tohumdan seçilir. */
  readonly map: string | undefined;
  readonly bot: PresetName;
  /** Botlara kaç adımda bir sorulduğu; asıl tepki süresini zorluk belirler (reactTicks). */
  readonly thinkEvery: number;
  /** Maçın tohumu (botlar ve eşitlik bozucu); verilmezse her maç farklı. */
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
  const mode = q.get('mode') ?? '';
  const bot = q.get('bot') ?? '';
  const think = Number(q.get('think'));
  const seed = Number(q.get('seed'));
  const demo = q.get('demo');
  return {
    mode: isModeId(mode) ? mode : 'duel',
    map: q.get('map') ?? undefined,
    bot: isPresetName(bot) ? bot : 'orta',
    thinkEvery: Number.isInteger(think) && think >= 1 && think <= 200 ? think : 5,
    seed: q.has('seed') && Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31),
    demo: demo === null ? null : isPresetName(demo) ? demo : 'zor',
    skipMenu: q.has('play') || q.has('stress') || demo !== null,
    stress: q.has('stress'),
  };
}
