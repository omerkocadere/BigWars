import type { GameEvent, PlayerId } from '../core/types.ts';
import type { World } from '../core/world.ts';
import { audioSetting, saveSetting } from './settings.ts';
import { sound } from './sound.ts';

/**
 * Sesin oyuna bağlandığı yer: açılışta ayarlar, ilk dokunuşta ses bağlamı, uygulama gizlenince
 * susma; maç olaylarından efektler.
 */
export function initAudio(): void {
  sound.setSfxEnabled(audioSetting('sfx'));
  sound.setMusicEnabled(audioSetting('music'));
  // Tarayıcı sesi ancak kullanıcı hareketiyle açar; her dokunuşta çağırmak zararsız.
  document.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? sound.suspend() : sound.resume()));
}

/** Efekt ya da müziği açıp kapatır, ayarı saklar; yeni durumu döner. */
export function toggleAudio(key: 'sfx' | 'music'): boolean {
  const on = !audioSetting(key);
  saveSetting(key, on ? '1' : '0');
  if (key === 'sfx') sound.setSfxEnabled(on);
  else sound.setMusicEnabled(on);
  return on;
}

export const audioLabel = (key: 'sfx' | 'music'): string =>
  `${key === 'sfx' ? 'Ses' : 'Müzik'}: ${audioSetting(key) ? 'Açık' : 'Kapalı'}`;

/**
 * Bir adımın olaylarından efektler. Senin işin yüksek, başkalarınınki kısık çalar; motor sık
 * gelen aynı sesi zaten seyreltir.
 */
export function playWorldSounds(events: readonly GameEvent[], world: World, you: PlayerId): void {
  for (const e of events) {
    switch (e.kind) {
      case 'capture':
        if (e.to === you) sound.play('capture');
        else if (e.from === you) sound.play('lost');
        else if (world.isAlly(e.to, you)) sound.play('capture', 0.5);
        else sound.play('enemyCapture');
        break;
      case 'shot': {
        const tower = world.buildings[e.tower];
        const row = world.rows.find((r) => r.id === e.row);
        const mine = tower.owner === you || row?.owner === you;
        sound.play('shot', mine ? 0.8 : 0.35);
        break;
      }
      case 'taskDone':
        if (world.buildings[e.building].owner === you) sound.play('upgrade');
        break;
      default:
        break;
    }
  }
}
