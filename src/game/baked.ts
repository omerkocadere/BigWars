/**
 * Pişirilmiş çizimler: 3B modellerden (Kenney, CC0) üretilmiş bina ve asker resimleri.
 * Üretimi: `npm run dev` açıkken `/bake.html` (src/bake). Resim tek sayfadır; açılışta yüklenir,
 * oyun atlasına (art.ts) kopyalanır.
 */
import sheetJson from '../assets/baked/sprites.json';
import sheetUrl from '../assets/baked/sprites.png';

/** Sayfada dikdörtgen: x, y, genişlik, yükseklik (piksel). */
export type Rect = [x: number, y: number, w: number, h: number];

export interface BakedBuilding {
  /** Kendi renginde katman (gölge ve kontur dahil). */
  readonly art: Rect;
  /** Sahibin rengiyle çarpılan katman (gri tonlu). */
  readonly paint: Rect;
  /** Binanın yerdeki merkezi karede nerede (Phaser origin, 0–1). */
  readonly origin: [number, number];
  /** Sayı rozetinin yeri (merkeze göre, dünya birimi). */
  readonly label: [number, number];
  /** Okçunun yüksekliği (merkeze göre, dünya birimi); kule dışında null. */
  readonly archer: number | null;
  /** Baca ağzı (merkeze göre, dünya birimi); bacasız binada null. */
  readonly smoke: [number, number] | null;
}

export interface BakedSheet {
  /** Dünya birimi başına piksel. */
  readonly hd: number;
  /** `${tür}${seviye}` → bina. */
  readonly buildings: Readonly<Record<string, BakedBuilding>>;
  readonly units: {
    /** Yürüme karesi sayısı. */
    readonly frames: number;
    /** Karenin boyu ve ayağın karedeki yeri (dünya birimi). */
    readonly box: { readonly w: number; readonly h: number; readonly footX: number; readonly footY: number };
    /** [aşama][kare] → katmanlar. */
    readonly tiers: ReadonlyArray<ReadonlyArray<{ readonly art: Rect; readonly paint: Rect }>>;
  };
}

export const BAKED = sheetJson as unknown as BakedSheet;

let image: HTMLImageElement | null = null;

/** Sayfa resmini yükler; oyun başlamadan önce bir kez beklenir. */
export async function loadBaked(): Promise<void> {
  if (image) return;
  const img = new Image();
  img.src = sheetUrl;
  await img.decode();
  image = img;
}

export function bakedImage(): HTMLImageElement {
  if (!image) throw new Error('Pişirilmiş çizimler yüklenmedi (loadBaked)');
  return image;
}
