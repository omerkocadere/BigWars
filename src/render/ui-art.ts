/**
 * Arayüz parçaları: sayı rozeti, yuvarlak ve dikdörtgen düğmeler, moral güneşi, ok mermisi,
 * kıvılcım. Ölçüler dünya birimidir; atlas bunları 2 kat çözünürlükte çizer. Işık üstten gelir.
 * Beyaz tabanlı parçalar ekranda boyanır (tint); "doğal" parçalar kendi renginde kalır.
 */
import { fill, linear, radial, softShadow, type Ctx } from './paint.ts';

/** Kapsül (yuvarlak uçlu) rozet: yükseklik, kontur. Uçlar `h/2` genişlikte. */
export const PILL = { h: 17, line: 1.4 } as const;
/** Yuvarlak düğmenin çizildiği yarıçap (ekranda istenen yarıçapa ölçeklenir). */
export const ROUND = { r: 40, pad: 7 } as const;
/** Köşeli düğme dokusu: köşe yarıçapı ve dokunun iç kenar payı (dokuz dilim). */
export const PANEL = { w: 64, h: 64, r: 14, pad: 8, slice: 22 } as const;

const OUTLINE = 'rgba(22,18,16,0.92)';

/** Kapsül yolu. */
function capsule(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  ctx.roundRect(x, y, w, h, h / 2);
}

/**
 * Sahibin rengine boyanacak kapsül: beyazdan griye dikey gradyan (üst açık), üstte parlak şerit,
 * ince koyu kontur. (0,0) sol üst; `w` toplam genişlik.
 */
export function drawPill(ctx: Ctx, w: number): void {
  const h = PILL.h;
  const lw = PILL.line;
  const x = lw / 2;
  const y = lw / 2;
  const iw = w - lw;
  const ih = h - lw;
  fill(ctx, linear(ctx, 0, y, 0, y + ih, [[0, '#ffffff'], [0.5, '#e4e4e4'], [1, '#9c9c9c']]), () => capsule(ctx, x, y, iw, ih), lw, OUTLINE);
  // Üst parlaklık: içten bir şerit.
  fill(ctx, 'rgba(255,255,255,0.55)', () => capsule(ctx, x + 2.2, y + 1.6, iw - 4.4, ih * 0.36));
}

/**
 * Yuvarlak düğme, doğal renkte: koyu cam (kapalı) ya da altın (seçili). Altında yumuşak gölge,
 * kenarda ince açık halka. (0,0) merkez, yarıçap `ROUND.r`.
 */
export function drawRoundButton(ctx: Ctx, on: boolean): void {
  const r = ROUND.r;
  softShadow(ctx, 0, r * 0.18, r * 0.98, r * 0.98, 0.45, 3);
  const body = on
    ? radial(ctx, 0, 0, r, [[0, '#fff3b8'], [0.55, '#ffd23f'], [1, '#d9921a']], -r * 0.25, -r * 0.35)
    : radial(ctx, 0, 0, r, [[0, '#4a5468'], [0.6, '#2a3140'], [1, '#161a23']], -r * 0.25, -r * 0.35);
  fill(ctx, body, () => ctx.arc(0, 0, r - 1.5, 0, Math.PI * 2), 2.4, OUTLINE);
  // İç halka: açık kenar.
  ctx.beginPath();
  ctx.arc(0, 0, r - 4.2, 0, Math.PI * 2);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = on ? 'rgba(255,250,220,0.85)' : 'rgba(200,215,240,0.35)';
  ctx.stroke();
  // Üstte cam parlaklığı.
  fill(ctx, linear(ctx, 0, -r, 0, 0, [[0, on ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.28)'], [1, 'rgba(255,255,255,0)']]), () =>
    ctx.ellipse(0, -r * 0.42, r * 0.66, r * 0.4, 0, 0, Math.PI * 2),
  );
}

/**
 * Köşeli düğmenin dokuz dilimlik dokusu (boyanır): gölge, beyazdan griye gradyan, üst parlaklık,
 * kontur. Doku `PANEL.w + 2*pad` genişlikte; (0,0) sol üst.
 */
export function drawPanel(ctx: Ctx): void {
  const { w, h, r, pad } = PANEL;
  // Yumuşak gölge: bulanık, aşağı kaymış kutu.
  ctx.save();
  const scale = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
  ctx.filter = `blur(${(2.5 * scale).toFixed(1)}px)`;
  fill(ctx, 'rgba(10,12,16,0.5)', () => ctx.roundRect(pad, pad + 3, w, h, r));
  ctx.restore();
  fill(ctx, linear(ctx, 0, pad, 0, pad + h, [[0, '#ffffff'], [0.48, '#d8d8d8'], [0.52, '#c4c4c4'], [1, '#8a8a8a']]), () =>
    ctx.roundRect(pad + 1, pad + 1, w - 2, h - 2, r), 2.2, OUTLINE);
  // İç açık kenar.
  ctx.beginPath();
  ctx.roundRect(pad + 3.2, pad + 3.2, w - 6.4, h - 6.4, r - 2.5);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.stroke();
}

/** Seçili köşeli düğmenin çerçevesi (boyanır): kalın beyaz kenar. */
export function drawPanelRing(ctx: Ctx): void {
  const { w, h, r, pad } = PANEL;
  ctx.beginPath();
  ctx.roundRect(pad - 2, pad - 2, w + 4, h + 4, r + 2);
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
}

/**
 * Moral güneşi, doğal renkte. `on`: altın güneş, ışınlarıyla. Kapalı: koyu yuva.
 * (0,0) merkez, gövde yarıçapı `r`.
 */
export function drawSun(ctx: Ctx, r: number, on: boolean): void {
  if (on) {
    ctx.save();
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      fill(ctx, '#ffb11f', () => {
        ctx.moveTo(-r * 0.32, -r * 0.9);
        ctx.lineTo(0, -r * 1.42);
        ctx.lineTo(r * 0.32, -r * 0.9);
        ctx.closePath();
      }, 1, OUTLINE);
    }
    ctx.restore();
    fill(ctx, radial(ctx, 0, 0, r, [[0, '#fff6c4'], [0.55, '#ffd23f'], [1, '#e8951c']], -r * 0.3, -r * 0.35), () => ctx.arc(0, 0, r, 0, Math.PI * 2), 1.4, OUTLINE);
    fill(ctx, 'rgba(255,255,255,0.55)', () => ctx.ellipse(-r * 0.25, -r * 0.4, r * 0.4, r * 0.24, -0.4, 0, Math.PI * 2));
  } else {
    fill(ctx, radial(ctx, 0, 0, r, [[0, '#1a1e27'], [1, '#2c3342']], 0, -r * 0.4), () => ctx.arc(0, 0, r, 0, Math.PI * 2), 1.4, 'rgba(160,175,200,0.45)');
  }
}

/** İlerleme boncuğu (boyanır): parlak çekirdek, ince kontur, dışta yumuşak hale. (0,0) merkez. */
export function drawBead(ctx: Ctx, r: number): void {
  fill(ctx, radial(ctx, 0, 0, r * 1.8, [[0, 'rgba(255,255,255,0.5)'], [1, 'rgba(255,255,255,0)']]), () => ctx.arc(0, 0, r * 1.8, 0, Math.PI * 2));
  fill(ctx, radial(ctx, 0, 0, r, [[0, '#ffffff'], [1, '#cfcfcf']], -r * 0.3, -r * 0.3), () => ctx.arc(0, 0, r, 0, Math.PI * 2), 0.7, OUTLINE);
}

/** Seviye yıldızı, doğal renkte (altın); (0,0) merkez, dış yarıçap `r`. */
export function drawStar(ctx: Ctx, r: number): void {
  const path = () => {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const d = i % 2 ? r * 0.48 : r;
      if (i === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
  };
  fill(ctx, radial(ctx, 0, 0, r, [[0, '#fff6c4'], [0.5, '#ffd23f'], [1, '#e08a12']], -r * 0.2, -r * 0.3), path, 0.9, OUTLINE);
}

/** Kule oku: sağa bakar, uzunluk 16; (0,0) ortası. Doğal renkte. */
export function drawArrow(ctx: Ctx): void {
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(6, 0);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#6b4a2b';
  ctx.stroke();
  fill(ctx, '#d6d8dc', () => {
    ctx.moveTo(8.5, 0);
    ctx.lineTo(4.5, -2.2);
    ctx.lineTo(5.3, 0);
    ctx.lineTo(4.5, 2.2);
    ctx.closePath();
  }, 0.5, OUTLINE);
  for (const s of [-1, 1]) {
    fill(ctx, '#f2f2f2', () => {
      ctx.moveTo(-8.5, 0);
      ctx.lineTo(-6.5, 2.4 * s);
      ctx.lineTo(-3.8, 2.4 * s);
      ctx.lineTo(-5.4, 0);
      ctx.closePath();
    });
  }
}

/** Dört köşeli parıltı (boyanır), yarıçap `r`; (0,0) merkez. */
export function drawSpark(ctx: Ctx, r: number): void {
  fill(ctx, radial(ctx, 0, 0, r * 0.7, [[0, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]), () => ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2));
  fill(ctx, '#ffffff', () => {
    const k = r * 0.16;
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(k, -k, r, 0);
    ctx.quadraticCurveTo(k, k, 0, r);
    ctx.quadraticCurveTo(-k, k, -r, 0);
    ctx.quadraticCurveTo(-k, -k, 0, -r);
  });
}
