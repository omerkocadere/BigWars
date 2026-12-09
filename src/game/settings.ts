/** Cihazda kalan küçük ayarlar (seçilen rakip ve maç türü, kılavuz görüldü mü, sunucu adresi). Depolama yoksa sessizce geçer. */
type SettingKey = 'bot' | 'mode' | 'guideSeen' | 'server';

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
