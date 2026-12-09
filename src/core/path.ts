/**
 * Binalar arası yollar (K5.5). Yol, aradaki binaların etrafından dolanan kırık bir çizgidir;
 * harita yüklendikten sonra her bina çifti için bir kez hesaplanır. Yalnızca dört işlem ve
 * karekök kullanılır: her cihazda aynı yol çıkar.
 */

export interface Path {
  /** Köşeler: x0, y0, x1, y1, ... İlki kaynak binanın kenarı, sonuncusu hedefin kenarı. */
  readonly points: readonly number[];
  /** Her köşeye kadar yürünen yol; cum[0] = 0, sonuncusu = length. */
  readonly cum: readonly number[];
  readonly length: number;
}

/** Yolun bir noktası ve o andaki yürüyüş yönü (birim vektör). */
export interface PathSample {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface Circle {
  readonly x: number;
  readonly y: number;
}

export interface PathOptions {
  /** Bina yarıçapı: yol kaynağın ve hedefin kenarında başlar ve biter. */
  readonly radius: number;
  /** Yolun başka bir binanın merkezine en az bu kadar uzak geçmesi gerekir. */
  readonly clearance: number;
  /** Harita merkezi: dolanma yönü seçiminde kullanılır (ayna haritada iki taraf eşit yol alır). */
  readonly centerX: number;
  readonly centerY: number;
}

const MAX_DEPTH = 4;
/** Kare: `**` yerine çarpma (K1.2: üs alma kullanılmaz). */
const sq = (v: number) => v * v;
/** Çekirdekteki gibi 1e-6'ya yuvarlar: ayna haritada iki tarafın yolu birebir aynı uzunlukta olur. */
const snap = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * `from`'dan `to`'ya, `obstacles` içindeki binaların etrafından dolanan yol.
 * Engel yolu kesiyorsa, engelin yanına bir ara nokta konur ve iki parça yeniden denetlenir.
 */
export function buildPath(from: Circle, to: Circle, obstacles: readonly Circle[], o: PathOptions): Path {
  const corners = [from.x, from.y, ...detour(from.x, from.y, to.x, to.y, obstacles, o, 0), to.x, to.y];
  // Uçları binaların kenarına çek: ilk ve son parça yarıçap kadar kısalır.
  const n = corners.length;
  trimEnd(corners, 0, 2, o.radius);
  trimEnd(corners, n - 2, n - 4, o.radius);
  for (let i = 0; i < n; i++) corners[i] = snap(corners[i]);
  const cum = [0];
  for (let i = 2; i < n; i += 2) {
    const dx = corners[i] - corners[i - 2];
    const dy = corners[i + 1] - corners[i - 1];
    cum.push(snap(cum[cum.length - 1] + Math.sqrt(dx * dx + dy * dy)));
  }
  return { points: corners, cum, length: cum[cum.length - 1] };
}

/** Yol üzerinde `d` uzaklığındaki nokta. `seg` arama için ipucudur; bulunan parça döner. */
export function samplePath(path: Path, d: number, seg: number, out: PathSample): number {
  const { points, cum } = path;
  const last = cum.length - 2; // son parçanın indeksi
  let s = Math.min(Math.max(0, seg), last);
  while (s < last && d > cum[s + 1]) s++;
  while (s > 0 && d < cum[s]) s--;
  const x0 = points[2 * s];
  const y0 = points[2 * s + 1];
  const segLen = cum[s + 1] - cum[s];
  const dx = segLen > 0 ? (points[2 * s + 2] - x0) / segLen : 0;
  const dy = segLen > 0 ? (points[2 * s + 3] - y0) / segLen : 0;
  const t = Math.min(Math.max(0, d - cum[s]), segLen);
  out.x = x0 + dx * t;
  out.y = y0 + dy * t;
  out.dx = dx;
  out.dy = dy;
  return s;
}

/** (x1,y1)–(x2,y2) arasına gereken ara noktalar (uçlar hariç). */
function detour(x1: number, y1: number, x2: number, y2: number, obstacles: readonly Circle[], o: PathOptions, depth: number): number[] {
  if (depth >= MAX_DEPTH) return [];
  const hit = firstBlocker(x1, y1, x2, y2, obstacles, o.clearance);
  if (!hit) return [];
  const { c, px, py } = hit;
  // Dolanma yönü: engelden doğru parçaya dik doğrultu. Parça merkezden geçiyorsa harita
  // merkezine doğru (eşitlikte aşağı, sonra sağa) dön; böylece ayna haritada iki taraf eşit yol alır.
  let nx = px - c.x;
  let ny = py - c.y;
  let nl = Math.sqrt(nx * nx + ny * ny);
  if (nl < 1e-9) {
    const len = Math.sqrt(sq(x2 - x1) + sq(y2 - y1));
    nx = -(y2 - y1) / len;
    ny = (x2 - x1) / len;
    const toward = nx * (o.centerX - c.x) + ny * (o.centerY - c.y);
    if (toward < 0 || (toward === 0 && (ny < 0 || (ny === 0 && nx < 0)))) {
      nx = -nx;
      ny = -ny;
    }
    nl = 1;
  }
  nx /= nl;
  ny /= nl;
  // Ara noktayı, iki yeni parça da engelden yeterince uzak geçene kadar dışarı it.
  let r = o.clearance * 1.2;
  let wx = c.x + nx * r;
  let wy = c.y + ny * r;
  for (let i = 0; i < 12; i++) {
    if (segmentDist2(c, x1, y1, wx, wy) >= sq(o.clearance) && segmentDist2(c, wx, wy, x2, y2) >= sq(o.clearance)) break;
    r *= 1.15;
    wx = c.x + nx * r;
    wy = c.y + ny * r;
  }
  return [
    ...detour(x1, y1, wx, wy, obstacles, o, depth + 1),
    wx,
    wy,
    ...detour(wx, wy, x2, y2, obstacles, o, depth + 1),
  ];
}

/** Parçayı kesen engellerden başlangıca en yakın olanı ve parçadaki en yakın noktası. */
function firstBlocker(x1: number, y1: number, x2: number, y2: number, obstacles: readonly Circle[], clearance: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return null;
  let best: { c: Circle; px: number; py: number; t: number } | null = null;
  for (const c of obstacles) {
    const t = ((c.x - x1) * dx + (c.y - y1) * dy) / len2;
    if (t <= 0 || t >= 1) continue; // uçların gerisindeki binalar yolu kesmez
    const px = x1 + t * dx;
    const py = y1 + t * dy;
    if (sq(c.x - px) + sq(c.y - py) >= clearance * clearance) continue;
    if (!best || t < best.t) best = { c, px, py, t };
  }
  return best;
}

function segmentDist2(c: Circle, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((c.x - x1) * dx + (c.y - y1) * dy) / len2)) : 0;
  return sq(c.x - (x1 + t * dx)) + sq(c.y - (y1 + t * dy));
}

/** `corners[at]` köşesini `toward` köşesine doğru `by` kadar kaydırır (parçadan uzun değil). */
function trimEnd(corners: number[], at: number, toward: number, by: number): void {
  const dx = corners[toward] - corners[at];
  const dy = corners[toward + 1] - corners[at + 1];
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return;
  const k = Math.min(by, len / 2) / len;
  corners[at] += dx * k;
  corners[at + 1] += dy * k;
}
