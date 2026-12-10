/**
 * Zemin: çimen dokusu, ışık, binalar arası toprak yollar, bina meydanları ve süsler (ağaç
 * kümeleri, kaya, çalı, çiçek öbekleri, gölet). Bir kez tuvale çizilir; oyunda maliyeti yok.
 * Işık sol üstten; gölgeler sağ alta düşer. `random` tohumlu: aynı harita hep aynı görünür.
 */
import { fill, line, linear, radial, softShadow, type Ctx } from './paint.ts';

export interface GroundSpot {
  readonly x: number;
  readonly y: number;
}

/** Süs konmayacak dikdörtgen (arayüzün altı): x, y, genişlik, yükseklik. */
export type GroundRect = readonly [number, number, number, number];

/** Yol: dünya biriminde köşe noktaları [x0, y0, x1, y1, ...]. */
export type Road = readonly number[];

const GRASS = {
  dark: [52, 92, 44],
  mid: [78, 124, 58],
  light: [108, 150, 70],
  dry: [138, 160, 82],
} as const;

export function drawGround(
  ctx: Ctx,
  w: number,
  h: number,
  spots: readonly GroundSpot[],
  random: () => number,
  avoid: readonly GroundRect[] = [],
  roads: readonly Road[] = [],
): void {
  const r = (a: number, b: number) => a + (b - a) * random();
  const roadDist = (x: number, y: number) => {
    let best = Infinity;
    for (const p of roads) {
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i];
        const dy = p[i + 3] - p[i + 1];
        const l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / l2)) : 0;
        best = Math.min(best, Math.hypot(x - p[i] - t * dx, y - p[i + 1] - t * dy));
      }
    }
    return best;
  };
  const spotDist = (x: number, y: number) => spots.reduce((m, s) => Math.min(m, Math.hypot(s.x - x, s.y - y)), Infinity);
  const inHud = (x: number, y: number, pad: number) =>
    avoid.some(([ax, ay, aw, ah]) => x > ax - pad && x < ax + aw + pad && y > ay - pad && y < ay + ah + pad);
  // Süs için boş yer: binalardan, yollardan ve arayüzden uzak.
  const free = (x: number, y: number, spot: number, road: number, hud = 10) =>
    spotDist(x, y) > spot && roadDist(x, y) > road && !inHud(x, y, hud);

  grass(ctx, w, h, random);
  for (const s of spots) plaza(ctx, s.x, s.y, random);
  for (const p of roads) road(ctx, p, random);
  pond(ctx, w, h, random, (x, y, rad) => free(x, y, rad + 70, rad + 30, 20) && x > rad + 20 && x < w - rad - 20 && y > rad + 20 && y < h - rad - 20);

  // Ot öbekleri ve çiçek kümeleri (yolun ve meydanın üstüne değil).
  ctx.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const x = r(0, w);
    const y = r(0, h);
    if (spotDist(x, y) < 40 || roadDist(x, y) < 8) continue;
    tuft(ctx, x, y, r(0.8, 1.3), random);
  }
  for (let i = 0, placed = 0; i < 300 && placed < 26; i++) {
    const x = r(30, w - 30);
    const y = r(30, h - 30);
    if (!free(x, y, 50, 16, 0)) continue;
    placed++;
    flowers(ctx, x, y, random);
  }
  // Kayalar ve çalılar.
  for (let i = 0, placed = 0; i < 300 && placed < 14; i++) {
    const x = r(20, w - 20);
    const y = r(20, h - 20);
    if (!free(x, y, 62, 22)) continue;
    placed++;
    rock(ctx, x, y, r(0.7, 1.4), random);
  }
  for (let i = 0, placed = 0; i < 400 && placed < 22; i++) {
    const x = r(20, w - 20);
    const y = r(20, h - 20);
    if (!free(x, y, 70, 24)) continue;
    placed++;
    bush(ctx, x, y, r(0.8, 1.3), random);
  }
  // Ağaç kümeleri: kenarlarda ve boş yerlerde; ön ağaçlar sonra çizilir (y'ye göre sıralı).
  const trees: Array<[number, number, number, boolean]> = [];
  for (let i = 0; i < 1400 && trees.length < 46; i++) {
    const edge = random() < 0.75;
    const x = edge ? (random() < 0.5 ? r(-10, 70) : r(w - 70, w + 10)) : r(40, w - 40);
    const y = edge ? r(-10, h + 10) : r(40, h - 40);
    if (!free(x, y, 88, 34, 4)) continue;
    if (trees.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < 22)) continue;
    trees.push([x, y, r(0.85, 1.25), random() < 0.35]);
  }
  trees.sort((a, b) => a[1] - b[1]);
  for (const [x, y, k, pine] of trees) tree(ctx, x, y, k, pine, random);

  light(ctx, w, h);
}

// ------------------------------------------------------------------ katmanlar

/** Üç ölçekte renk lekeleri: küçük tuvaller yumuşatılarak büyütülür. */
function grass(ctx: Ctx, w: number, h: number, random: () => number): void {
  const layer = (cols: number, alpha: number, pick: () => readonly number[]) => {
    const rows = Math.ceil((cols * h) / w);
    const c = document.createElement('canvas');
    c.width = cols;
    c.height = rows;
    const g = c.getContext('2d')!;
    const img = g.createImageData(cols, rows);
    for (let i = 0; i < cols * rows; i++) {
      const [cr, cg, cb] = pick();
      img.data[i * 4] = cr;
      img.data[i * 4 + 1] = cg;
      img.data[i * 4 + 2] = cb;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, cols, rows, -w / cols, -h / rows, w + (2 * w) / cols, h + (2 * h) / rows);
    ctx.restore();
  };
  const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  layer(22, 1, () => {
    const t = random();
    if (t < 0.12) return mix(GRASS.mid, GRASS.dry, 0.6 + 0.4 * random());
    return t < 0.55 ? mix(GRASS.dark, GRASS.mid, random()) : mix(GRASS.mid, GRASS.light, random());
  });
  layer(90, 0.35, () => mix(GRASS.dark, GRASS.light, random()));
  layer(360, 0.16, () => mix(GRASS.dark, GRASS.light, random()));
}

/** Binanın altındaki çiğnenmiş toprak ve kenarındaki taşlar. */
function plaza(ctx: Ctx, x: number, y: number, random: () => number): void {
  fill(ctx, radial(ctx, x, y + 8, 46, [[0, 'rgba(150,122,78,0.75)'], [0.55, 'rgba(132,108,68,0.55)'], [1, 'rgba(120,100,60,0)']]), () =>
    ctx.ellipse(x, y + 8, 46, 30, 0, 0, Math.PI * 2),
  );
  for (let i = 0; i < 14; i++) {
    const a = random() * Math.PI * 2;
    const d = 28 + random() * 10;
    const sx = x + Math.cos(a) * d * 1.25;
    const sy = y + 10 + Math.sin(a) * d * 0.72;
    pebble(ctx, sx, sy, 1.1 + random() * 1.4);
  }
}

/** Toprak yol: yumuşak kenar, açık orta şerit, iki tekerlek izi, kenarda çakıllar. */
function road(ctx: Ctx, p: Road, random: () => number): void {
  if (p.length < 4) return;
  const path = (pts: readonly number[]) => {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const scale = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  ctx.filter = `blur(${(3 * scale).toFixed(1)}px)`;
  path(p);
  ctx.lineWidth = 22;
  ctx.strokeStyle = 'rgba(70,58,30,0.28)';
  ctx.stroke();
  ctx.filter = `blur(${(1 * scale).toFixed(1)}px)`;
  path(p);
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#a3875a';
  ctx.stroke();
  ctx.filter = 'none';
  path(p);
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(214,190,140,0.35)';
  ctx.stroke();
  for (const side of [-3.2, 3.2]) {
    path(offset(p, side));
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(96,74,42,0.4)';
    ctx.stroke();
  }
  ctx.restore();
  // Kenarlarda çakıl.
  for (let i = 0; i + 3 < p.length; i += 2) {
    const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
    for (let d = 0; d < len; d += 9) {
      if (random() > 0.35) continue;
      const t = d / len;
      const nx = -(p[i + 3] - p[i + 1]) / len;
      const ny = (p[i + 2] - p[i]) / len;
      const side = (random() < 0.5 ? -1 : 1) * (6 + random() * 3);
      pebble(ctx, p[i] + (p[i + 2] - p[i]) * t + nx * side, p[i + 1] + (p[i + 3] - p[i + 1]) * t + ny * side, 0.8 + random());
    }
  }
}

/** Çizgiyi yanal olarak kaydırır (köşelerde komşu parçaların ortalama normali). */
function offset(p: Road, d: number): number[] {
  const out: number[] = [];
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    let nx = 0;
    let ny = 0;
    for (const j of [i - 1, i]) {
      if (j < 0 || j + 1 >= n) continue;
      const dx = p[2 * j + 2] - p[2 * j];
      const dy = p[2 * j + 3] - p[2 * j + 1];
      const l = Math.hypot(dx, dy) || 1;
      nx += -dy / l;
      ny += dx / l;
    }
    const l = Math.hypot(nx, ny) || 1;
    out.push(p[2 * i] + (nx / l) * d, p[2 * i + 1] + (ny / l) * d);
  }
  return out;
}

/** Boş bir yerde küçük gölet: kıyı, su gradyanı, parıltı, nilüfer. */
function pond(ctx: Ctx, w: number, h: number, random: () => number, ok: (x: number, y: number, rad: number) => boolean): void {
  for (let i = 0; i < 400; i++) {
    const rad = 34 + random() * 16;
    const x = random() * w;
    const y = random() * h;
    if (!ok(x, y, rad)) continue;
    const ry = rad * 0.62;
    fill(ctx, radial(ctx, x, y, rad + 9, [[0.75, 'rgba(120,104,66,0.8)'], [1, 'rgba(120,104,66,0)']]), () => ctx.ellipse(x, y, rad + 9, ry + 7, 0, 0, Math.PI * 2));
    fill(ctx, linear(ctx, x, y - ry, x, y + ry, [[0, '#2f6f86'], [0.6, '#3f8aa0'], [1, '#5aa7b8']]), () => ctx.ellipse(x, y, rad, ry, 0, 0, Math.PI * 2), 1.2, 'rgba(60,48,30,0.7)');
    // Kıyıdaki koyu iç gölge ve parıltılar.
    fill(ctx, 'rgba(10,40,50,0.25)', () => ctx.ellipse(x - rad * 0.06, y - ry * 0.18, rad * 0.94, ry * 0.8, 0, Math.PI, Math.PI * 2));
    for (let k = 0; k < 3; k++) {
      const gx = x - rad * 0.4 + k * rad * 0.3;
      const gy = y + ry * (0.15 + 0.15 * k);
      line(ctx, 'rgba(255,255,255,0.45)', 1.2, [gx, gy, gx + rad * 0.22, gy]);
    }
    for (let k = 0; k < 3; k++) {
      const lx = x + (random() - 0.2) * rad * 0.9;
      const ly = y + (random() - 0.5) * ry * 0.9;
      fill(ctx, '#4f8a3c', () => {
        ctx.moveTo(lx, ly);
        ctx.arc(lx, ly, 4, 0.4, Math.PI * 2 - 0.1);
        ctx.closePath();
      }, 0.6, 'rgba(30,60,25,0.8)');
    }
    // Kıyıda sazlar.
    for (let k = 0; k < 7; k++) {
      const a = Math.PI * (0.05 + 0.9 * random());
      const sx = x + Math.cos(a) * rad * 1.02;
      const sy = y + Math.sin(a) * ry * 1.02;
      line(ctx, '#3d6a2c', 1.1, [sx, sy, sx - 1.5, sy - 9]);
      line(ctx, '#4f7f36', 1.1, [sx + 1.5, sy, sx + 2.5, sy - 7]);
      fill(ctx, '#6b4a2a', () => ctx.ellipse(sx - 1.5, sy - 9.5, 0.9, 2.2, 0, 0, Math.PI * 2));
    }
    return;
  }
}

/** Genel ışık: sol üst açık, sağ alt koyu; kenarlarda vinyet. */
function light(ctx: Ctx, w: number, h: number): void {
  fill(ctx, linear(ctx, 0, 0, w, h, [[0, 'rgba(255,244,200,0.12)'], [0.5, 'rgba(255,244,200,0)'], [1, 'rgba(0,25,10,0.16)']]), () => ctx.rect(0, 0, w, h));
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.58);
  v.addColorStop(0, 'rgba(8,22,10,0)');
  v.addColorStop(1, 'rgba(8,22,10,0.42)');
  fill(ctx, v, () => ctx.rect(0, 0, w, h));
}

// ------------------------------------------------------------------ süsler

function pebble(ctx: Ctx, x: number, y: number, k: number): void {
  fill(ctx, 'rgba(40,30,15,0.3)', () => ctx.ellipse(x + 0.6, y + 0.7, 1.6 * k, 1 * k, 0, 0, Math.PI * 2));
  fill(ctx, linear(ctx, x, y - k, x, y + k, [[0, '#d8d0c0'], [1, '#8f877a']]), () => ctx.ellipse(x, y, 1.5 * k, 1 * k, 0, 0, Math.PI * 2));
}

function tuft(ctx: Ctx, x: number, y: number, k: number, random: () => number): void {
  const dark = random() < 0.45;
  for (let i = -1; i <= 1; i++) {
    const tip = 4 + random() * 2.5;
    line(ctx, dark ? 'rgba(34,70,30,0.75)' : 'rgba(118,166,84,0.8)', 1.1, [x + i * 1.2 * k, y, x + (i * 2.4 + (random() - 0.5)) * k, y - tip * k]);
  }
}

function flowers(ctx: Ctx, x: number, y: number, random: () => number): void {
  const colors = ['#fff6e0', '#ffd75e', '#f49ac0', '#b9a6ff', '#ff8a5c'];
  const color = colors[Math.floor(random() * colors.length)];
  const n = 5 + Math.floor(random() * 8);
  for (let i = 0; i < n; i++) {
    const fx = x + (random() - 0.5) * 22;
    const fy = y + (random() - 0.5) * 12;
    line(ctx, 'rgba(40,80,30,0.8)', 0.8, [fx, fy + 3, fx, fy]);
    fill(ctx, color, () => ctx.arc(fx, fy, 1.4 + random() * 0.6, 0, Math.PI * 2));
    fill(ctx, 'rgba(255,255,255,0.7)', () => ctx.arc(fx - 0.4, fy - 0.4, 0.5, 0, Math.PI * 2));
  }
}

function rock(ctx: Ctx, x: number, y: number, k: number, random: () => number): void {
  softShadow(ctx, x + 3 * k, y + 3 * k, 9 * k, 3.5 * k, 0.35, 1.5);
  const pts: number[] = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = (0.75 + random() * 0.35) * 7 * k;
    pts.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.62 - 2 * k);
  }
  const body = () => {
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, x - 7 * k, y - 7 * k, x + 7 * k, y + 5 * k, [[0, '#d2ccc0'], [0.5, '#a39d92'], [1, '#6e695f']]), body, 0.9, 'rgba(40,36,30,0.7)');
  fill(ctx, 'rgba(255,255,255,0.3)', () => ctx.ellipse(x - 2.5 * k, y - 4 * k, 3 * k, 1.5 * k, -0.3, 0, Math.PI * 2));
  if (random() < 0.5) fill(ctx, 'rgba(90,130,60,0.6)', () => ctx.ellipse(x + 2 * k, y - 5 * k, 2.5 * k, 1.1 * k, 0.2, 0, Math.PI * 2));
}

function bush(ctx: Ctx, x: number, y: number, k: number, random: () => number): void {
  softShadow(ctx, x + 3 * k, y + 4 * k, 12 * k, 4 * k, 0.35, 1.5);
  const blobs = [
    [-5, -2, 6],
    [5, -2, 6.5],
    [0, -6, 6.5],
    [0, 0, 6],
  ];
  for (const [dx, dy, br] of blobs) {
    const bx = x + dx * k;
    const by = y + dy * k;
    fill(ctx, radial(ctx, bx, by, br * k, [[0, '#5d9a45'], [0.7, '#3f7432'], [1, '#2c5826']], bx - br * 0.35 * k, by - br * 0.4 * k), () => ctx.arc(bx, by, br * k, 0, Math.PI * 2), 0.8, 'rgba(22,44,20,0.7)');
  }
  if (random() < 0.45) {
    const berry = random() < 0.5 ? '#d6453f' : '#f2f0e6';
    for (let i = 0; i < 5; i++) fill(ctx, berry, () => ctx.arc(x + (random() - 0.5) * 14 * k, y - 3 * k + (random() - 0.5) * 8 * k, 1.1 * k, 0, Math.PI * 2));
  }
}

function tree(ctx: Ctx, x: number, y: number, k: number, pine: boolean, random: () => number): void {
  softShadow(ctx, x + 10 * k, y + 2 * k, 20 * k, 7 * k, 0.4, 2.5);
  fill(ctx, linear(ctx, x - 2.5 * k, 0, x + 2.5 * k, 0, [[0, '#7a5534'], [1, '#4a3220']]), () => ctx.rect(x - 2.5 * k, y - 12 * k, 5 * k, 13 * k), 0.9, 'rgba(30,20,12,0.8)');
  if (pine) {
    for (let i = 0; i < 4; i++) {
      const top = y - (16 + i * 8) * k;
      const half = (15 - i * 3) * k;
      fill(
        ctx,
        linear(ctx, x - half, 0, x + half, 0, [[0, '#3f7a45'], [0.45, '#2f6338'], [1, '#1f4527']]),
        () => {
          ctx.moveTo(x, top - 12 * k);
          ctx.lineTo(x - half, top + 5 * k);
          ctx.quadraticCurveTo(x, top + 8 * k, x + half, top + 5 * k);
          ctx.closePath();
        },
        0.9,
        'rgba(16,34,18,0.8)',
      );
    }
    return;
  }
  const blobs = [
    [-8, -18, 9],
    [8, -18, 9.5],
    [0, -14, 9],
    [-4, -27, 10],
    [5, -27, 9.5],
  ];
  for (const [dx, dy, br] of blobs) {
    const bx = x + dx * k;
    const by = y + dy * k;
    fill(ctx, radial(ctx, bx, by, br * k, [[0, '#6aa84e'], [0.65, '#447f37'], [1, '#2e5b28']], bx - br * 0.4 * k, by - br * 0.45 * k), () => ctx.arc(bx, by, br * k, 0, Math.PI * 2), 0.9, 'rgba(20,40,18,0.75)');
  }
  // Yaprak parıltıları.
  for (let i = 0; i < 6; i++) {
    fill(ctx, 'rgba(190,230,140,0.35)', () => ctx.arc(x + (random() - 0.6) * 14 * k, y - (20 + random() * 12) * k, 1.6 * k, 0, Math.PI * 2));
  }
}
