/**
 * Cihazda kalan küçük ayarlar (seçilen rakip ve maç türü, kılavuz görüldü mü, sunucu adresi,
 * efekt ve müzik açık mı). Depolama yoksa sessizce geçer.
 */
type SettingKey = 'bot' | 'mode' | 'guideSeen' | 'server' | 'sfx' | 'music';

const PREFIX = 'bigwars.';

export function loadSetting(key: SettingKey): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function saveSetting(key: SettingKey, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Gizli sekme ya da kapalı depolama: ayar bu oturumla sınırlı kalır.
  }
}

/** Efekt ve müzik ayarı: varsayılan açık ("0" kapalı). */
export function audioSetting(key: 'sfx' | 'music'): boolean {
  return loadSetting(key) !== '0';
}
