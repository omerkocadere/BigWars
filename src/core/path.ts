/**
 * Binalar arası yollar (K5.5). Yol, aradaki binaların etrafından dolanır; köşeler yumuşak
 * kavislerle döner. Bir bina düz yolu kesiyorsa iki yol çıkar: binanın iki yanından. Askerler
 * binanın duruşuna göre bölünür (tam ortadaysa yarı yarıya). Yollar harita yüklenince her bina
 * çifti için bir kez hesaplanır. Yalnızca dört işlem ve karekök kullanılır: her cihazda aynı
 * yol çıkar.
 */

export interface Path {
  /** Köşeler: x0, y0, x1, y1, ... İlki kaynak binanın kenarı, sonuncusu hedefin kenarı. */
  readonly points: readonly number[];
  /** Her köşeye kadar yürünen yol; cum[0] = 0, sonuncusu = length. */
  readonly cum: readonly number[];
  readonly length: number;
}

/** İki bina arasındaki yol(lar). */
export interface Route {
  /**
   * Bir ya da iki yol. İki yolsa ikisi binaya yaklaşana kadar aynı çizgide gider, binanın
   * iki yanından dolanır ve binayı geçince yine birleşir.
   */
  readonly paths: readonly Path[];
  /** Her sıradaki askerlerin paths[0]'a giden payı (0,5..1); tek yolda 1. */
  readonly share: number;
  /** Her yolun binayı hangi yanından geçtiği, yürüyüş yönüne göre: +1 sağ, −1 sol; tek yolda 0. */
  readonly sides: readonly number[];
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
  /** Bina yarıçapı (dolanmalarda kullanılır). */
  readonly radius: number;
  /** Yolun uçlarının bina merkezine uzaklığı (kapı); verilmezse yarıçap, yani kenar. */
  readonly door?: number;
  /** Yolun başka bir binanın merkezine en az bu kadar uzak geçmesi gerekir. */
  readonly clearance: number;
  /**
   * İkiye ayrılan sıranın parçaları binanın merkezine bu kadar yaklaşabilir. Parçalar yarım
   * sıra genişliğinde olduğu için bütün sıradan daha yakından geçerler.
   */
  readonly splitClearance: number;
  /** Harita merkezi: dolanma yönü seçiminde kullanılır (ayna haritada iki taraf eşit yol alır). */
  readonly centerX: number;
  readonly centerY: number;
  /** Harita boyutu: ikinci yol haritanın dışına taşıyorsa kullanılmaz. */
  readonly width: number;
  readonly height: number;
}

const MAX_DEPTH = 4;
/**
 * Binanın etrafındaki yayın yarıçapı, `clearance` katı. Yay ~15°'lik kirişlerden oluşur;
 * kirişin merkeze uzaklığı r × cos 7,5° ≈ 0,99 r, yani hep `clearance`'ın dışında.
 */
const ARC_RADIUS = 1.08;
/** Yay parçasının en uzun kirişi, yarıçap katı (2 × sin 7,5° ≈ 0,26 → ~15°). */
const ARC_CHORD = 0.26;
/** Bundan yumuşak köşeler (cos > 0,94, yani ~20°'den az dönüş) kavislenmez; yay köşeleri böyle. */
const SMOOTH_COS = 0.94;
/** Köşe kavisi: köşeden önce ve sonra en çok bu kadar yol kavise ayrılır. */
const TURN = 45;
/** Bir kavisteki düz parça sayısı. */
const TURN_STEPS = 6;
/** İkinci yol birincisinden bu kattan uzunsa kullanılmaz (askerler hep kısa yoldan gider). */
const MAX_ALT_RATIO = 1.25;
/** Sıra binaya (yarıçap + pay) × bu kadar kala ikiye ayrılır, geçince aynı uzaklıkta birleşir. */
const SPLIT_LEAD = 1.6;
/** Ayrılma ve birleşme noktası bina kenarına bundan yakın olamaz. */
const SPLIT_MARGIN = 20;
/** Kavisler köşeyi en çok bu kadar keser; ayrılan yolların başka binalara uzaklık denetiminde pay. */
const CORNER_CUT = 5;
/** Bundan yakın iki köşe aynı köşedir. */
const SAME_POINT = 0.5;
/** Kare: `**` yerine çarpma (K1.2: üs alma kullanılmaz). */
const sq = (v: number) => v * v;
/** Çekirdekteki gibi 1e-6'ya yuvarlar: ayna haritada iki tarafın yolu birebir aynı uzunlukta olur. */
const snap = (v: number) => Math.round(v * 1e6) / 1e6;
/** Bundan yakın uzaklıklar "tam üstünde" sayılır (kayan nokta gürültüsü 1e-12 düzeyinde). */
const CENTERED = 1e-6;

/**
 * `from`'dan `to`'ya, `obstacles` içindeki binaların etrafından dolanan yol(lar).
 * Engel yolu kesiyorsa, engelin yanına bir ara nokta konur ve iki parça yeniden denetlenir.
 * Düz yolu kesen ilk engelin öbür yanından ikinci bir yol da kurulur.
 */
export function buildRoute(from: Circle, to: Circle, obstacles: readonly Circle[], o: PathOptions): Route {
  const way = (flip: boolean) =>
    finish([from.x, from.y, ...detour(from.x, from.y, to.x, to.y, obstacles, o, 0, flip), to.x, to.y], o);
  const plain = way(false);
  const single = (p: Path): Route => ({ paths: [p], share: 1, sides: [0] });
  const hit = firstBlocker(from.x, from.y, to.x, to.y, obstacles, o.clearance);
  if (!hit) return single(plain);

  // Ayrılma (S) ve birleşme (M) noktaları düz çizginin üstünde, binanın önünde ve arkasında.
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  const ux = dx / len;
  const uy = dy / len;
  const along = hit.t * len;
  const lead = o.clearance * SPLIT_LEAD;
  const edge = o.radius + SPLIT_MARGIN;
  const s = along - lead >= edge ? { x: from.x + ux * (along - lead), y: from.y + uy * (along - lead) } : null;
  const m = along + lead <= len - edge ? { x: from.x + ux * (along + lead), y: from.y + uy * (along + lead) } : null;
  // Ayrılan parçalar binayı daha dar bir yayla geçer. Kısa yan binadan zaten o kadar uzaksa düz gider.
  const rs = o.splitClearance * ARC_RADIUS;
  const offDist = Math.sqrt(sq(hit.px - hit.c.x) + sq(hit.py - hit.c.y));
  const others = obstacles.filter((c) => c !== hit.c);
  // `r`: yayın yarıçapı; yarım sıra için dar (rs), bütün sıra için geniş.
  const split = (flip: boolean, r = rs) => {
    const pts = [from.x, from.y];
    const a = s ?? from;
    const b = m ?? to;
    if (s) pts.push(...detour(from.x, from.y, s.x, s.y, obstacles, o, 0, false), s.x, s.y);
    if (flip || offDist < r) {
      const n = awayFrom(hit.c, hit.px, hit.py, a.x, a.y, b.x, b.y, o, flip);
      const t1 = tangent(a.x, a.y, hit.c, r, n.x, n.y);
      const t2 = tangent(b.x, b.y, hit.c, r, n.x, n.y);
      pts.push(
        ...detour(a.x, a.y, t1.x, t1.y, others, o, 1, false),
        ...arc(hit.c, r, t1, t2, n.x, n.y, b.x - a.x, b.y - a.y),
        ...detour(t2.x, t2.y, b.x, b.y, others, o, 1, false),
      );
    } else {
      pts.push(...detour(a.x, a.y, b.x, b.y, others, o, 1, false));
    }
    if (m) pts.push(m.x, m.y, ...detour(m.x, m.y, to.x, to.y, obstacles, o, 0, false));
    pts.push(to.x, to.y);
    return finish(pts, o);
  };
  const main = split(false);
  const alt = split(true);
  // Dar yay başka bir binaya sürtünüyorsa iki yan kullanılmaz: sıra bütün olarak dolanır.
  const narrow = o.clearance - CORNER_CUT;
  if (!keepsAway(main, others, narrow) || !keepsAway(alt, others, narrow)) return single(plain);
  if (!inside(alt, o) || !inside(main, o)) {
    if (inside(plain, o)) return single(plain);
    const other = way(true);
    return single(inside(other, o) ? other : plain); // kısa yan haritadan taşıyorsa öbür yandan
  }
  if (alt.length > main.length * MAX_ALT_RATIO) return single(plain);
  // Sıra yalnızca bölünmek yolu kısaltıyorsa bölünür: uzun yandan dar yayla dolanan yarım sıra,
  // bütün sıra kısa yandan geniş yayla dolansaydı yürüyeceğinden uzun yürümemeli. Bina yolun
  // ortasına yakınsa böyledir; kıyıdaysa herkes kısa yandan gider. Bütün sıranın yolu bölünen
  // yollar gibi kurulur: düz yol uzun güzergâhta dolanma derinliğine takılıp bir binanın içinden
  // geçebiliyor.
  const whole = split(false, o.clearance * ARC_RADIUS);
  if (alt.length > whole.length + CENTERED) return single(keepsAway(whole, others, narrow) && inside(whole, o) ? whole : plain);
  // Bina düz yolun tam ortasındaysa yarı yarıya; yola ne kadar kıyıdan değiyorsa o kadar
  // çok asker kısa yandan gider.
  const off = Math.sqrt(sq(hit.px - hit.c.x) + sq(hit.py - hit.c.y)) / o.clearance;
  const side = sideOf(main, hit.c, ux, uy);
  return { paths: [main, alt], share: snap(0.5 + 0.5 * Math.min(1, off)), sides: [side, -side] };
}

/** Yolun binayı hangi yanından geçtiği: binaya en yakın noktası yürüyüş yönünün sağındaysa +1. */
function sideOf(p: Path, c: Circle, ux: number, uy: number): number {
  let best = Infinity;
  let side = 1;
  for (let i = 0; i < p.points.length; i += 2) {
    const rx = p.points[i] - c.x;
    const ry = p.points[i + 1] - c.y;
    const d2 = rx * rx + ry * ry;
    if (d2 < best) {
      best = d2;
      side = rx * -uy + ry * ux >= 0 ? 1 : -1; // sağ dik = (−uy, ux), ekran y'si aşağı
    }
  }
  return side;
}

/** Tek yol: düz yolu kesen binanın kısa yanından. */
export function buildPath(from: Circle, to: Circle, obstacles: readonly Circle[], o: PathOptions): Path {
  return buildRoute(from, to, obstacles, o).paths[0];
}

/** Köşelerden yolu kurar: uçları binaların kapısına çeker, köşeleri kavisler, uzunlukları ölçer. */
function finish(corners: number[], o: PathOptions): Path {
  const n = corners.length;
  const door = o.door ?? o.radius;
  trimEnd(corners, 0, 2, door);
  trimEnd(corners, n - 2, n - 4, door);
  // Art arda iki dolanma uç uca değince aynı köşe, kayan nokta payıyla iki kez çıkar. Kavislemeden
  // önce birleştir: yoksa köşenin kavislenmesi bu paya kalır ve simetrik yollar ayrışır.
  const merged = [corners[0], corners[1]];
  for (let i = 2; i < n; i += 2) {
    const k = merged.length;
    if (Math.abs(corners[i] - merged[k - 2]) < SAME_POINT && Math.abs(corners[i + 1] - merged[k - 1]) < SAME_POINT) {
      if (i === n - 2) merged.splice(k - 2, 2, corners[i], corners[i + 1]); // uç noktası aynen kalır
      continue;
    }
    merged.push(corners[i], corners[i + 1]);
  }
  // Yuvarla; art arda iki kavis uç uca değiyorsa aynı nokta iki kez çıkar: tekini at.
  const points: number[] = [];
  const raw = round(merged);
  for (let i = 0; i < raw.length; i += 2) {
    const x = snap(raw[i]);
    const y = snap(raw[i + 1]);
    const n = points.length;
    if (n >= 2 && points[n - 2] === x && points[n - 1] === y) continue;
    points.push(x, y);
  }
  const cum = [0];
  for (let i = 2; i < points.length; i += 2) {
    const dx = points[i] - points[i - 2];
    const dy = points[i + 1] - points[i - 1];
    cum.push(snap(cum[cum.length - 1] + Math.sqrt(dx * dx + dy * dy)));
  }
  return { points, cum, length: cum[cum.length - 1] };
}

/**
 * Her iç köşeyi ikinci derece Bezier kavisiyle değiştirir: köşeden TURN kadar önce başlar,
 * TURN kadar sonra biter (parça kısaysa yarısı). Askerler köşede birden dönmez.
 */
function round(c: readonly number[]): number[] {
  const n = c.length / 2;
  if (n <= 2) return [...c];
  const out = [c[0], c[1]];
  for (let i = 1; i < n - 1; i++) {
    const wx = c[2 * i];
    const wy = c[2 * i + 1];
    const inX = wx - c[2 * i - 2];
    const inY = wy - c[2 * i - 1];
    const outX = c[2 * i + 2] - wx;
    const outY = c[2 * i + 3] - wy;
    const lenIn = Math.sqrt(inX * inX + inY * inY);
    const lenOut = Math.sqrt(outX * outX + outY * outY);
    const l = Math.min(TURN, lenIn / 2, lenOut / 2);
    const smooth = lenIn > 0 && lenOut > 0 && (inX * outX + inY * outY) / (lenIn * lenOut) > SMOOTH_COS;
    if (l < 1 || smooth) {
      out.push(wx, wy);
      continue;
    }
    const ax = wx - (inX / lenIn) * l;
    const ay = wy - (inY / lenIn) * l;
    const bx = wx + (outX / lenOut) * l;
    const by = wy + (outY / lenOut) * l;
    out.push(ax, ay);
    for (let k = 1; k < TURN_STEPS; k++) {
      const t = k / TURN_STEPS;
      const u = 1 - t;
      out.push(u * u * ax + 2 * u * t * wx + t * t * bx, u * u * ay + 2 * u * t * wy + t * t * by);
    }
    out.push(bx, by);
  }
  out.push(c[c.length - 2], c[c.length - 1]);
  return out;
}

/** Yolun bütün parçaları her engelin merkezinden en az `min` uzakta mı. */
function keepsAway(p: Path, obstacles: readonly Circle[], min: number): boolean {
  const min2 = min * min;
  const pts = p.points;
  for (const c of obstacles) {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const x1 = pts[i];
      const y1 = pts[i + 1];
      const dx = pts[i + 2] - x1;
      const dy = pts[i + 3] - y1;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((c.x - x1) * dx + (c.y - y1) * dy) / len2)) : 0;
      if (sq(c.x - (x1 + t * dx)) + sq(c.y - (y1 + t * dy)) < min2) return false;
    }
  }
  return true;
}

function inside(p: Path, o: PathOptions): boolean {
  for (let i = 0; i < p.points.length; i += 2) {
    const x = p.points[i];
    const y = p.points[i + 1];
    if (x < 0 || x > o.width || y < 0 || y > o.height) return false;
  }
  return true;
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

/**
 * (x1,y1)–(x2,y2) arasına gereken ara noktalar (uçlar hariç). `flip`: bu parçayı kesen ilk
 * engelin öbür (uzun) yanından dolan; yalnızca ilk çağrıda kullanılır.
 */
function detour(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacles: readonly Circle[],
  o: PathOptions,
  depth: number,
  flip: boolean,
): number[] {
  if (depth >= MAX_DEPTH) return [];
  const hit = firstBlocker(x1, y1, x2, y2, obstacles, o.clearance);
  if (!hit) return [];
  const { c } = hit;
  const { x: nx, y: ny } = awayFrom(c, hit.px, hit.py, x1, y1, x2, y2, o, flip);
  // Binanın etrafından dolan: teğet boyunca yaklaş, binayı sabit uzaklıkta yayla geç, öbür
  // teğetle ayrıl. Yayın köşeleri çember üstünde; kirişler de binadan `clearance` uzakta kalır.
  const r = o.clearance * ARC_RADIUS;
  const t1 = tangent(x1, y1, c, r, nx, ny);
  const t2 = tangent(x2, y2, c, r, nx, ny);
  return [
    ...detour(x1, y1, t1.x, t1.y, obstacles, o, depth + 1, false),
    ...arc(c, r, t1, t2, nx, ny, x2 - x1, y2 - y1),
    ...detour(t2.x, t2.y, x2, y2, obstacles, o, depth + 1, false),
  ];
}

/**
 * Dolanma yönü (birim vektör): engelden, parçanın engele en yakın noktasına (px, py) doğru.
 * Parça merkezden geçiyorsa harita merkezine doğru (eşitlikte aşağı, sonra sağa) döner; böylece
 * ayna haritada iki taraf eşit yol alır. `flip` öbür yanı seçer.
 */
function awayFrom(
  c: Circle,
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  o: PathOptions,
  flip: boolean,
): { x: number; y: number } {
  let nx = px - c.x;
  let ny = py - c.y;
  let nl = Math.sqrt(nx * nx + ny * ny);
  if (nl < CENTERED) {
    // Bina yolun tam ortasında: merkeze bakan yandan dolanılır. Yol harita merkezinden de
    // geçiyorsa yürüme yönünün sağından. Döndürülmüş haritalarda bu "tam" durumlar kayan noktada
    // ancak yaklaşık tutar; toleranssız karşılaştırma her oyuncuda başka yanı seçtirir (trio-01).
    const len = Math.sqrt(sq(x2 - x1) + sq(y2 - y1));
    nx = -(y2 - y1) / len;
    ny = (x2 - x1) / len;
    const toward = nx * (o.centerX - c.x) + ny * (o.centerY - c.y);
    if (toward < -CENTERED) {
      nx = -nx;
      ny = -ny;
    }
    nl = 1;
  }
  const k = flip ? -1 / nl : 1 / nl;
  return { x: nx * k, y: ny * k };
}

/** (ax, ay)'dan merkezi c, yarıçapı r olan çembere çizilen teğetin, n yanındaki değme noktası. */
function tangent(ax: number, ay: number, c: Circle, r: number, nx: number, ny: number): { x: number; y: number } {
  const vx = ax - c.x;
  const vy = ay - c.y;
  const d = Math.sqrt(vx * vx + vy * vy);
  if (d <= r) return { x: c.x + nx * r, y: c.y + ny * r }; // nokta çemberin içinde: doğrudan yana
  const ux = vx / d;
  const uy = vy / d;
  const ca = r / d;
  const sa = Math.sqrt(1 - ca * ca);
  const p1 = { x: c.x + r * (ca * ux - sa * uy), y: c.y + r * (ca * uy + sa * ux) };
  const p2 = { x: c.x + r * (ca * ux + sa * uy), y: c.y + r * (ca * uy - sa * ux) };
  const d1 = (p1.x - c.x) * nx + (p1.y - c.y) * ny;
  const d2 = (p2.x - c.x) * nx + (p2.y - c.y) * ny;
  return d1 >= d2 ? p1 : p2;
}

/**
 * Çember üstünde t1'den t2'ye, n yanından geçen yay (uçlar dahil). Parça sayısı kiriş
 * uzunluğundan seçilir: her parça ~15°. Açı hesabı yok, yalnızca dört işlem ve karekök.
 */
function arc(
  c: Circle,
  r: number,
  t1: { x: number; y: number },
  t2: { x: number; y: number },
  nx: number,
  ny: number,
  dx: number,
  dy: number,
): number[] {
  const mid = { x: c.x + nx * r, y: c.y + ny * r };
  // Yürüyüş yönündeki sıralama: t1, yanın ortası, t2.
  const a1 = (t1.x - c.x) * dx + (t1.y - c.y) * dy;
  const a2 = (t2.x - c.x) * dx + (t2.y - c.y) * dy;
  const stops = a1 < 0 && a2 > 0 ? [t1, mid, t2] : a1 < a2 ? [t1, t2] : [mid];
  const out = [stops[0].x, stops[0].y];
  for (let i = 1; i < stops.length; i++) {
    const ax = stops[i - 1].x - c.x;
    const ay = stops[i - 1].y - c.y;
    const bx = stops[i].x - c.x;
    const by = stops[i].y - c.y;
    const chord = Math.sqrt(sq(bx - ax) + sq(by - ay));
    const pieces = Math.max(1, Math.ceil(chord / (r * ARC_CHORD)));
    for (let k = 1; k <= pieces; k++) {
      const t = k / pieces;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const l = Math.sqrt(x * x + y * y);
      if (l > 1e-9) out.push(c.x + (x / l) * r, c.y + (y / l) * r);
    }
  }
  return out;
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
