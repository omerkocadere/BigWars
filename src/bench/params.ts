/** Performans testi ayarları. Adres çubuğundan verilir: ?units=2000&hd=1&sort=0&mode=image */
export interface BenchParams {
  /** Ekranda ortalama görünen asker sayısı. */
  units: number;
  /**
   * blitter: askerler tek Blitter nesnesinde hafif Bob'lar (varsayılan).
   * image: her asker ayrı Image nesnesi (karşılaştırma için).
   */
  mode: 'blitter' | 'image';
  buildings: number;
  /** Her karede askerleri y'ye göre sırala (öndeki arkadakinin üstünde çizilsin). */
  sort: boolean;
  /** 4 kareli yürüme animasyonu. */
  anim: boolean;
  /** 1920x1080 çiz (kapalıysa 1280x720). */
  hd: boolean;
  /** Ölçümden önce ısınma süresi (sn). */
  warmup: number;
  /** Ölçüm süresi (sn). */
  duration: number;
  seed: number;
}

export const DEFAULT_PARAMS: Readonly<BenchParams> = {
  units: 2000,
  mode: 'blitter',
  buildings: 20,
  sort: true,
  anim: true,
  hd: false,
  warmup: 3,
  duration: 15,
  seed: 1,
};

export function readParams(search: string): BenchParams {
  const q = new URLSearchParams(search);
  const int = (key: string, def: number, min: number, max: number): number => {
    const raw = q.get(key);
    if (raw === null || raw.trim() === '') return def;
    const v = Number(raw);
    return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def;
  };
  const flag = (key: string, def: boolean): boolean => {
    const raw = q.get(key);
    return raw === null ? def : raw !== '0' && raw !== 'false';
  };
  const d = DEFAULT_PARAMS;
  return {
    units: int('units', d.units, 0, 20000),
    mode: q.get('mode') === 'image' ? 'image' : 'blitter',
    buildings: int('buildings', d.buildings, 2, 60),
    sort: flag('sort', d.sort),
    anim: flag('anim', d.anim),
    hd: flag('hd', d.hd),
    warmup: int('warmup', d.warmup, 0, 60),
    duration: int('duration', d.duration, 1, 600),
    seed: int('seed', d.seed, 0, 2 ** 31 - 1),
  };
}

/**
 * Parametre verilmezse (telefonda uygulama böyle açılır) 6 ayarlık seri çalışır (~80 sn).
 * Parametre verilirse yalnızca o ayar ölçülür.
 */
export function buildSuite(search: string): BenchParams[] {
  if (search.replace(/^\?/, '').trim() !== '') return [readParams(search)];
  const base: BenchParams = { ...DEFAULT_PARAMS, duration: 10 };
  return [
    // İlk testte JS motoru kodu henüz derliyor (JIT); ısınmayı uzun tut ki ilk sonuç haksız düşük çıkmasın.
    { ...base, warmup: 8 },
    { ...base, hd: true },
    { ...base, units: 3000 },
    { ...base, units: 1000 },
    { ...base, sort: false },
    { ...base, mode: 'image' },
  ];
}
