/**
 * Boyama yardımcıları: ışık sol üstten gelir. Gölgeler sağ alta düşer, yüzeyler gradyanla
 * aydınlanır, konturlar ince ve sıcak koyu tondadır (siyah değil).
 */
export type Ctx = CanvasRenderingContext2D;

/** İnce, sıcak koyu kontur. */
export const LINE = 'rgba(38,26,20,0.9)';

export function poly(ctx: Ctx, pts: readonly number[]): void {
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

/** Doğrusal gradyan; `stops` [konum, renk] çiftleri. */
export function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: ReadonlyArray<readonly [number, string]>): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

export function radial(ctx: Ctx, x: number, y: number, r: number, stops: ReadonlyArray<readonly [number, string]>, fx = x, fy = y): CanvasGradient {
  const g = ctx.createRadialGradient(fx, fy, 0, x, y, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

/** Yolu doldurur, istenirse ince konturla çizer. */
export function fill(ctx: Ctx, style: string | CanvasGradient, path: () => void, line = 0, lineColor = LINE): void {
  ctx.beginPath();
  path();
  ctx.fillStyle = style;
  ctx.fill();
  if (line > 0) {
    ctx.lineWidth = line;
    ctx.strokeStyle = lineColor;
    ctx.stroke();
  }
}

export function line(ctx: Ctx, color: string, width: number, pts: readonly number[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** Yolun içine kırpıp çizer. */
export function clipped(ctx: Ctx, path: () => void, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  path();
  ctx.clip();
  draw();
  ctx.restore();
}

/** Yere düşen yumuşak gölge (bulanık elips); ışık sol üstten. */
export function softShadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, alpha = 0.38, blur = 2.5): void {
  ctx.save();
  // Bulanıklık tuval pikselindedir; dönüşümün ölçeğiyle büyütülür.
  const scale = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  ctx.filter = `blur(${(blur * scale).toFixed(1)}px)`;
  ctx.fillStyle = `rgba(20,24,10,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Tohumlu rastgele sayı yoksa çizim hep aynı kalsın diye basit karışım. */
export function hash01(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
