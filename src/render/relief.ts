/**
 * Yükseltinin şekli: kenarı dalgalı bir elips. Zemin çizimi, süslerin yeri, harita önizlemesi
 * ve harita testleri aynı şekli kullanır. Dalga, yükseltinin kendi değerlerinden gelir (tohum
 * gerekmez): aynı harita hep aynı görünür.
 */
import type { Relief } from '../core/types.ts';

const TAU = Math.PI * 2;

/** Kenarın merkeze uzaklık katsayısı (elips yarıçaplarının katı), açıya göre 0,89..1,11. */
export function edgeScale(r: Relief, a: number): number {
  const s = r.x * 0.013 + r.y * 0.007;
  return 1 + 0.07 * Math.sin(3 * a + s) + 0.04 * Math.sin(5 * a + 2 * s);
}

/** Nokta yükseltinin içinde mi; `grow` şekli büyütür (1 kenarın kendisi). */
export function insideRelief(r: Relief, x: number, y: number, grow = 1): boolean {
  const dx = (x - r.x) / r.rx;
  const dy = (y - r.y) / r.ry;
  return Math.sqrt(dx * dx + dy * dy) <= edgeScale(r, Math.atan2(dy, dx)) * grow;
}

/** Kenar noktaları [x0, y0, x1, y1, ...]; `dy` aşağı kaydırır (yamacın alt kenarı için). */
export function reliefOutline(r: Relief, dy = 0, n = 64): number[] {
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = edgeScale(r, a);
    pts.push(r.x + Math.cos(a) * r.rx * k, r.y + dy + Math.sin(a) * r.ry * k);
  }
  return pts;
}

/**
 * Nokta yaylanın yamacında mı (üstünde değil, ama yamacın ekranda kapladığı yerde): yamaç,
 * yaylanın h kadar aşağı uzanmış hâlidir. `pad` kenarlara pay bırakır.
 */
export function onSlope(r: Relief, x: number, y: number, pad = 0): boolean {
  if (r.h <= 0) return false;
  const grow = 1 + pad / Math.min(r.rx, r.ry);
  if (insideRelief(r, x, y, 1 - pad / Math.min(r.rx, r.ry))) return false;
  for (let k = -pad; k <= r.h + pad; k += 2) if (insideRelief(r, x, y - k, grow)) return true;
  return false;
}

/** Nokta yükseltinin kenar bölgesinde mi (yayla yamacı ya da çukur): süsler buraya konmaz. */
export function nearReliefEdge(r: Relief, x: number, y: number, pad = 6): boolean {
  if (r.h > 0) return onSlope(r, x, y, pad);
  return insideRelief(r, x, y, 1 + pad / Math.min(r.rx, r.ry));
}
