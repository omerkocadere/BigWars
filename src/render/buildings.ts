/**
 * Binalar: hafif yukarıdan, eğik bakışla (ön yüz ve sağ yan yüz görünür). Işık sol üstten.
 * Her bina iki katmandır:
 * - `art`: kendi renginde (duvar, taş, ahşap, ateş) ve yere düşen gölge.
 * - `paint`: çatı ve flama, gri tonlarda; ekranda sahibin rengiyle çarpılır (beyaz = tam renk).
 * Ölçüler tasarım birimidir; `K` ile büyütülüp dünya birimine çevrilir.
 */
import { clipped, fill, hash01, line, linear, poly, radial, softShadow, type Ctx } from './paint.ts';

export type BuildingArt = 'village' | 'tower' | 'forge';
export type Layer = 'art' | 'paint';

/** Binalar aşağıdaki ölçülerin bu katı büyüklükte çizilir. */
const K = 1.22;
const scaled = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x * K, y: b.y * K, w: b.w * K, h: b.h * K });

/** Her binanın çizim kutusu (merkeze göre, dünya birimi): sol, üst, genişlik, yükseklik. Gölge dahil. */
export const BUILDING_BOX: Record<BuildingArt, { x: number; y: number; w: number; h: number }> = {
  village: scaled({ x: -34, y: -33, w: 81, h: 70 }),
  tower: scaled({ x: -22, y: -57, w: 54, h: 92 }),
  forge: scaled({ x: -33, y: -40, w: 80, h: 75 }),
};

/** Köy biraz daha büyük çizilir (en çok görünen bina). */
const HUT = 1.12;
/** Sayı rozetinin yeri: ön duvarın ortası, tabanın hizası (rozet duvarın altına taşar). */
export const LABEL_X: Record<BuildingArt, number> = { village: -3 * HUT * K, tower: 0, forge: -7 * K };
export const LABEL_Y: Record<BuildingArt, number> = { village: 16 * HUT * K, tower: 20.5 * K, forge: 17 * K };
/** Seviye noktalarının dikey yeri: köyde mahyanın üstü, kulede mazgalların üstü. */
export const PIP_Y: Record<BuildingArt, number> = { village: -31 * K, tower: -12.5 * K, forge: 0 };
/** Demirhane bacasının ağzı (duman buradan çıkar). */
export const CHIMNEY = { x: -14.5 * K, y: -36 * K } as const;


/** Bina katmanı; (0,0) binanın merkezi. */
export function drawBuilding(ctx: Ctx, type: BuildingArt, layer: Layer): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.scale(K, K);
  if (type === 'village') drawHut(ctx, layer);
  else if (type === 'tower') drawTower(ctx, layer);
  else drawSmithy(ctx, layer);
}

// ------------------------------------------------------------------ parçalar

/** Ahşap kiriş: üstü açık, altı koyu. */
function beam(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const vertical = h > w;
  fill(ctx, vertical ? linear(ctx, x, 0, x + w, 0, [[0, '#8a6242'], [1, '#553722']]) : linear(ctx, 0, y, 0, y + h, [[0, '#8a6242'], [1, '#553722']]), () =>
    ctx.rect(x, y, w, h),
  );
}

/** İçi sıcak ışıkla aydınlanan pencere: çerçeve, haç kayıt. */
function warmWindow(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  fill(ctx, '#4a3020', () => ctx.rect(x - 0.9, y - 0.9, w + 1.8, h + 1.8));
  fill(ctx, radial(ctx, x + w * 0.4, y + h * 0.45, Math.max(w, h) * 0.8, [[0, '#fff2b0'], [0.5, '#ffc25a'], [1, '#d9792a']]), () => ctx.rect(x, y, w, h));
  line(ctx, '#4a3020', 0.8, [x + w / 2, y, x + w / 2, y + h]);
  line(ctx, '#4a3020', 0.8, [x, y + h / 2, x + w, y + h / 2]);
  // Pencere altı tahtası.
  fill(ctx, '#6e4a2f', () => ctx.rect(x - 1.4, y + h + 0.6, w + 2.8, 1.3));
}

/** Kemerli ahşap kapı; `bottom` eşiğin yüksekliği. */
function door(ctx: Ctx, x: number, top: number, w: number, bottom: number): void {
  const path = () => {
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, top + w / 2);
    ctx.arc(x + w / 2, top + w / 2, w / 2, Math.PI, 0);
    ctx.lineTo(x + w, bottom);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, x, 0, x + w, 0, [[0, '#8b5a33'], [1, '#5c3a20']]), path, 0.8);
  clipped(ctx, path, () => {
    for (let px = x + w / 3; px < x + w - 0.5; px += w / 3) line(ctx, 'rgba(40,24,12,0.55)', 0.5, [px, top, px, bottom]);
  });
  fill(ctx, '#e0c070', () => ctx.arc(x + w * 0.78, (top + bottom) / 2 + 1.5, 0.55, 0, Math.PI * 2));
}

/** Taş sırası (temel): rastgele tonlu, yuvarlak köşeli taşlar. */
function stones(ctx: Ctx, x: number, y: number, w: number, h: number, seed: number): void {
  fill(ctx, '#6f675c', () => ctx.rect(x, y, w, h));
  let i = 0;
  for (let px = x; px < x + w; i++) {
    const sw = 2.6 + hash01(seed + i) * 2.4;
    const tone = 150 + Math.floor(hash01(seed + i * 7) * 50);
    fill(ctx, linear(ctx, 0, y, 0, y + h, [[0, `rgb(${tone + 25},${tone + 20},${tone + 10})`], [1, `rgb(${tone - 30},${tone - 34},${tone - 40})`]]), () =>
      ctx.roundRect(px + 0.25, y + 0.3, Math.min(sw, x + w - px) - 0.5, h - 0.6, 0.8),
    );
    px += sw;
  }
}

/** Yüzeye taş örgüsü: sıralar, şaşırtmalı derzler, tek tek açık-koyu taşlar. */
function masonry(ctx: Ctx, x: number, y: number, w: number, h: number, row: number, seed: number, curve = 0): void {
  for (let r = 0, py = y; py < y + h; py += row, r++) {
    const len = row * 1.9;
    for (let c = 0, px = x - (r % 2) * len * 0.5; px < x + w; px += len, c++) {
      const n = hash01(seed + r * 31 + c);
      if (n > 0.55) {
        fill(ctx, n > 0.8 ? 'rgba(255,248,230,0.14)' : 'rgba(40,30,20,0.12)', () => ctx.rect(px + 0.4, py + 0.4, len - 0.8, row - 0.8));
      }
      line(ctx, 'rgba(60,50,40,0.45)', 0.45, [px, py, px, py + row]);
    }
    // Sıra çizgisi; yuvarlak gövdede hafif aşağı kavisli.
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.quadraticCurveTo(x + w / 2, py + curve, x + w, py);
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = 'rgba(60,50,40,0.5)';
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ köy

/** Köy: alnı öne bakan yarım ahşap kulübe; iki yana inen saz çatı oyuncunun rengi. */
function drawHut(ctx: Ctx, layer: Layer): void {
  ctx.scale(HUT, HUT);
  const L = -15;
  const R = 9;
  const T = 0;
  const B = 17;
  const cx = (L + R) / 2;
  const peak = -14; // ön alnın tepesi
  const deep = { x: 9, y: -6 }; // kulübe derin: arka kenar daha çok kayar
  // Çatı kenarları: saçaklar alından taşar.
  const eaveL = [L - 3.2, T + 2.4];
  const eaveR = [R + 3.2, T + 2.4];
  const apex = [cx, peak - 3.6];
  const back = (p: number[]) => [p[0] + deep.x, p[1] + deep.y];
  const gable = [L, B, L, T, cx, peak, R, T, R, B];
  if (layer === 'art') {
    softShadow(ctx, 7, B + 0.5, 28, 7);
    // Sağ yan duvar (gölgede): sıva, ahşap direk, küçük pencere, taş taban.
    const side = [R, T, R + deep.x, T + deep.y, R + deep.x, B + deep.y, R, B];
    fill(ctx, linear(ctx, R, 0, R + deep.x, 0, [[0, '#c9b087'], [1, '#a28a63']]), () => poly(ctx, side));
    fill(ctx, radial(ctx, R + 4.5, 5, 3.5, [[0, '#ffe39a'], [1, '#d9842f']]), () => poly(ctx, [R + 3, 3.4, R + 6, 1.4, R + 6, 6.9, R + 3, 8.9]), 0.5);
    beam(ctx, R + deep.x - 1.5, T + deep.y, 1.5, B - T);
    fill(ctx, linear(ctx, R, 0, R + deep.x, 0, [[0, '#8e877b'], [1, '#6c655b']]), () =>
      poly(ctx, [R, B - 2.6, R + deep.x, B - 2.6 + deep.y, R + deep.x, B + deep.y + 0.8, R, B + 0.8]),
    );
    // Ön alın: sıva, alt kenarda koyulaşma.
    fill(ctx, linear(ctx, L, peak, R, B, [[0, '#fbf2dc'], [1, '#d8c095']]), () => poly(ctx, gable));
    fill(ctx, linear(ctx, 0, B - 6, 0, B, [[0, 'rgba(80,50,25,0)'], [1, 'rgba(80,50,25,0.32)']]), () => poly(ctx, gable));
    // Çatkı: köşe direkleri, alın kirişi, tepe direği, payandalar.
    beam(ctx, L, T, 2.3, B - T);
    beam(ctx, R - 2.3, T, 2.3, B - T);
    beam(ctx, L, T - 0.4, R - L, 2.2);
    beam(ctx, cx - 1, peak + 2, 2, T - peak - 2);
    line(ctx, '#6a4528', 1.5, [L + 2, T, cx - 1, peak + 4.5]);
    line(ctx, '#6a4528', 1.5, [R - 2, T, cx + 1, peak + 4.5]);
    warmWindow(ctx, L + 3.6, 3.8, 5, 5);
    door(ctx, R - 7.4, 6.6, 4.8, B - 2.4);
    stones(ctx, L - 0.6, B - 2.4, R - L + 0.6, 3.2, 11);
    fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, [L - 0.6, B + 0.8, L - 0.6, T, cx, peak, R, T, R + deep.x, T + deep.y, R + deep.x, B + deep.y + 0.8, R, B + 0.8]), 0.9);
    barrel(ctx, L - 3.6, B - 0.4);
    return;
  }
  // Saz çatı: sağ eğim (görünen), sol eğimin üstte kalan şeridi, mahya; alnın önü kesilir.
  const right = [...apex, ...eaveR, ...back(eaveR), ...back(apex)];
  const left = [...eaveL, ...apex, ...back(apex), ...back(eaveL)];
  const thatch = (pts: number[], light: string, dark: string, seed: number) => {
    fill(ctx, linear(ctx, apex[0], apex[1], eaveR[0], eaveR[1], [[0, light], [1, dark]]), () => poly(ctx, pts));
    clipped(ctx, () => poly(ctx, pts), () => {
      // Saz demetleri: eğim boyunca sıralar, kısa çizgiler.
      for (let r = 0; r < 9; r++) {
        const t = (r + 0.5) / 9;
        const x0 = pts[0] + (pts[2] - pts[0]) * t;
        const y0 = pts[1] + (pts[3] - pts[1]) * t;
        for (let i = 0; i < 14; i++) {
          const u = (i + (r % 2) * 0.5) / 13;
          const x = x0 + deep.x * u;
          const y = y0 + deep.y * u;
          line(ctx, hash01(seed + r * 31 + i) > 0.5 ? 'rgba(110,110,110,0.5)' : 'rgba(255,255,255,0.4)', 0.6, [x, y, x + (pts[2] - pts[0]) * 0.08, y + (pts[3] - pts[1]) * 0.08]);
        }
      }
    });
    fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, pts), 0.9);
  };
  thatch(left, '#c8c8c8', '#9a9a9a', 3);
  thatch(right, '#ffffff', '#c4c4c4', 7);
  // Alın önündeki çatı kesilir (alın sanat katmanında görünsün).
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  fill(ctx, '#000', () => poly(ctx, [L - 0.2, T + 3, L - 0.2, T, cx, peak, R + 0.2, T, R + 0.2, T + 3]));
  ctx.restore();
  // Saçak tahtaları (alın kenarı) ve mahya.
  line(ctx, '#9c9c9c', 2.6, [...eaveL, ...apex, ...eaveR]);
  line(ctx, 'rgba(255,255,255,0.6)', 0.7, [eaveL[0] + 0.6, eaveL[1] - 1.2, apex[0], apex[1] - 1.1, eaveR[0] - 0.6, eaveR[1] - 1.2]);
  line(ctx, '#f4f4f4', 2, [...apex, ...back(apex)]);
}

function barrel(ctx: Ctx, x: number, y: number): void {
  softShadow(ctx, x + 1.5, y + 0.5, 3.6, 1.4, 0.35, 1);
  fill(ctx, linear(ctx, x - 2.6, 0, x + 2.6, 0, [[0, '#a0703f'], [0.4, '#8a5a30'], [1, '#52341c']]), () => ctx.roundRect(x - 2.6, y - 6.5, 5.2, 6.8, 1.6), 0.7);
  line(ctx, '#3d3a3a', 0.8, [x - 2.6, y - 4.8, x + 2.6, y - 4.8]);
  line(ctx, '#3d3a3a', 0.8, [x - 2.6, y - 1.6, x + 2.6, y - 1.6]);
  fill(ctx, '#6e4626', () => ctx.ellipse(x, y - 6.4, 2.4, 0.8, 0, 0, Math.PI * 2));
}

// ------------------------------------------------------------------ kule

/** Kule: yuvarlak taş gözcü kulesi; konik çatı ve flama oyuncunun rengi. */
function drawTower(ctx: Ctx, layer: Layer): void {
  // Yuvarlak gövde: soldan sağa açık-orta-koyu.
  const round = (x0: number, x1: number) =>
    linear(ctx, x0, 0, x1, 0, [
      [0, '#9b9386'],
      [0.22, '#dcd5c6'],
      [0.5, '#c3bba9'],
      [0.82, '#8f877a'],
      [1, '#6c655b'],
    ]);
  if (layer === 'art') {
    softShadow(ctx, 6, 22, 19, 5.5);
    // Taban.
    fill(ctx, round(-13.5, 13.5), () => {
      ctx.moveTo(-13.5, 17.5);
      ctx.lineTo(13.5, 17.5);
      ctx.lineTo(13.5, 21);
      ctx.quadraticCurveTo(0, 24.5, -13.5, 21);
      ctx.closePath();
    }, 0.9);
    const body = [-11.5, 18, -9.6, -8, 9.6, -8, 11.5, 18];
    fill(ctx, round(-11.5, 11.5), () => poly(ctx, body));
    clipped(ctx, () => poly(ctx, body), () => masonry(ctx, -12, -8, 24, 26, 4.2, 5, 1.4));
    // Kapı ve ok deliği.
    door(ctx, -3.2, 11, 6.4, 18);
    fill(ctx, '#2b2622', () => ctx.roundRect(-1, -5.5, 2, 6, 1));
    fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, body), 0.9);
    // Mazgallı üst kat: konsollar, parapet, dişler.
    for (let x = -11; x <= 9; x += 4) fill(ctx, round(x, x + 2), () => ctx.roundRect(x, -9.6, 2.2, 3.2, 0.8), 0.5);
    fill(ctx, round(-14, 14), () => ctx.rect(-14, -16.5, 28, 7.5), 0.9);
    clipped(ctx, () => ctx.rect(-14, -16.5, 28, 7.5), () => masonry(ctx, -14, -16.5, 28, 7.5, 3.75, 9, 0.8));
    for (const x of [-14, -5.2, 3.6]) fill(ctx, round(x, x + 5.4), () => ctx.rect(x, -20, 5.4 + (x > 0 ? 5 : 0) * 0.08, 3.6), 0.8);
    fill(ctx, round(10.5, 14), () => ctx.rect(10.5, -20, 3.5, 3.6), 0.8);
    return;
  }
  // Konik çatı.
  const cone = () => {
    ctx.moveTo(-16, -17.5);
    ctx.lineTo(0, -44);
    ctx.lineTo(16, -17.5);
    ctx.quadraticCurveTo(0, -13, -16, -17.5);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, -16, 0, 16, 0, [[0, '#f0f0f0'], [0.3, '#ffffff'], [0.65, '#d2d2d2'], [1, '#909090']]), cone);
  clipped(ctx, cone, () => {
    // Pul kiremit sıraları: aşağı kavisli.
    for (let y = -40; y < -14; y += 3.4) {
      const half = ((y + 44) / 26.5) * 16;
      ctx.beginPath();
      ctx.moveTo(-half - 1, y);
      ctx.quadraticCurveTo(0, y + 3.2 * (half / 16), half + 1, y);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(95,95,95,0.55)';
      ctx.stroke();
    }
    line(ctx, 'rgba(255,255,255,0.55)', 1.2, [-1.5, -41, -8, -19]);
  });
  fill(ctx, 'rgba(0,0,0,0)', cone, 1);
  // Direk ve dalgalı flama.
  line(ctx, '#4a3b30', 1.2, [0, -43, 0, -54]);
  const flag = () => {
    ctx.moveTo(0.4, -54);
    ctx.quadraticCurveTo(4, -55.5, 7, -53.6);
    ctx.quadraticCurveTo(9.5, -52.2, 12, -53.2);
    ctx.lineTo(11, -48.6);
    ctx.quadraticCurveTo(8.5, -47.6, 6.2, -49);
    ctx.quadraticCurveTo(3.5, -50.4, 0.4, -49.2);
    ctx.closePath();
  };
  fill(ctx, linear(ctx, 0, -55, 0, -48, [[0, '#ffffff'], [1, '#bdbdbd']]), flag, 0.8);
}

// ------------------------------------------------------------------ demirhane

/** Demirhane: taş atölye, akkor ocak, tüten baca, örs; kiremit çatı oyuncunun rengi. */
function drawSmithy(ctx: Ctx, layer: Layer): void {
  const L = -25;
  const R = 11;
  const T = 0;
  const B = 18;
  const ridge = -19;
  // Eğik bakışın derinlik yönü: arka kenar sağa ve yukarı kayar; atölye derin, yan yüz ve alın görünsün.
  const D = { x: 10, y: -7 };
  if (layer === 'art') {
    softShadow(ctx, 6, B + 1, 32, 7.5);
    // Ocağın yere vuran ışığı.
    fill(ctx, radial(ctx, R - 6, B + 2, 13, [[0, 'rgba(255,150,60,0.45)'], [1, 'rgba(255,150,60,0)']]), () => ctx.ellipse(R - 6, B + 2, 13, 5, 0, 0, Math.PI * 2));
    // Baca (çatının arkasında; çatı alt kısmını örter).
    const chimney = () => ctx.rect(-18, -34.5, 7, 30);
    fill(ctx, linear(ctx, -18, 0, -11, 0, [[0, '#cfc7b8'], [0.5, '#aaa293'], [1, '#7a7368']]), chimney, 0.9);
    clipped(ctx, chimney, () => masonry(ctx, -18, -34.5, 7, 30, 3.2, 21));
    fill(ctx, '#4a443d', () => ctx.rect(-19, -36.5, 9, 2.6), 0.8);
    fill(ctx, radial(ctx, -14.5, -36, 3, [[0, '#ffd27a'], [1, '#e0602a']]), () => ctx.rect(-17.4, -36.6, 5.8, 1.2));
    // Yan yüz.
    fill(ctx, linear(ctx, R, 0, R + D.x, 0, [[0, '#9a9285'], [1, '#756e63']]), () => poly(ctx, [R, T, R + D.x, T + D.y, R + D.x, B + D.y, R, B]), 0.9);
    clipped(ctx, () => poly(ctx, [R, T, R + D.x, T + D.y, R + D.x, B + D.y, R, B]), () => masonry(ctx, R, T - 6, D.x, B + 6, 3.6, 41));
    // Sağdaki üçgen alın: çatının yan kenarı bunun üstüne oturur.
    const gable = [R, T + 0.5, R + D.x, T + D.y, R + D.x / 2 + 1.2, ridge + 2.2];
    fill(ctx, linear(ctx, R, ridge, R + D.x, T, [[0, '#a59d90'], [1, '#7d766b']]), () => poly(ctx, gable), 0.8);
    clipped(ctx, () => poly(ctx, gable), () => masonry(ctx, R - 1, ridge, D.x + 2, T - ridge + 1, 3.4, 51));
    // Ön yüz: taş duvar.
    const front = () => ctx.rect(L, T, R - L, B - T);
    fill(ctx, linear(ctx, L, T, R, B, [[0, '#d3cbbb'], [1, '#9c9487']]), front);
    clipped(ctx, front, () => masonry(ctx, L, T, R - L, B - T, 3.6, 33));
    fill(ctx, linear(ctx, 0, B - 6, 0, B, [[0, 'rgba(50,35,20,0)'], [1, 'rgba(50,35,20,0.3)']]), front);
    // Ocak ağzı (sağda): kemer, akkor ateş, üstünde ahşap lento.
    const mouth = () => {
      ctx.moveTo(R - 11, B);
      ctx.lineTo(R - 11, 8);
      ctx.arc(R - 6.5, 8, 4.5, Math.PI, 0);
      ctx.lineTo(R - 2, B);
      ctx.closePath();
    };
    fill(ctx, radial(ctx, R - 6.5, B - 2, 9, [[0, '#fff4b8'], [0.35, '#ffb347'], [0.75, '#e2541c'], [1, '#6b1f0e']]), mouth, 0.9);
    fill(ctx, 'rgba(255,240,180,0.8)', () => ctx.ellipse(R - 6.5, B - 1.5, 2.6, 1.3, 0, 0, Math.PI * 2));
    beam(ctx, R - 12.5, 2.4, 12, 2);
    fill(ctx, 'rgba(0,0,0,0)', front, 0.9);
    // Örs (önde solda) ve kömür kovası.
    anvil(ctx, L + 7, B + 1.5);
    return;
  }
  // Kiremit çatı: ön eğim, sırt, sağda kenar.
  const eL = L - 3.5;
  const eR = R + 2.5;
  const eY = T + 3.5;
  const front = [eL, eY, eR, eY, eR + D.x / 2, ridge, eL + D.x / 2, ridge];
  const verge = [eR + D.x / 2, ridge, eR + D.x + 0.8, eY + D.y, eR + D.x - 0.8, eY + D.y + 1.8, eR + D.x / 2 - 1, ridge + 2.2];
  fill(ctx, linear(ctx, 0, ridge, 0, eY, [[0, '#c9c9c9'], [1, '#8a8a8a']]), () => poly(ctx, verge), 0.8);
  fill(ctx, linear(ctx, eL, ridge, eR, eY, [[0, '#ffffff'], [0.6, '#e3e3e3'], [1, '#b0b0b0']]), () => poly(ctx, front));
  clipped(ctx, () => poly(ctx, front), () => {
    // Oluklu kiremit sıraları: her sıranın alt kenarı kavisli.
    for (let r = 0, y = ridge + 3; y < eY + 3; y += 3.3, r++) {
      for (let x = eL - 6 + (r % 2) * 1.8; x < eR + 8; x += 3.6) {
        ctx.beginPath();
        ctx.arc(x + 1.8, y - 0.6, 1.8, 0, Math.PI);
        ctx.lineWidth = 0.6;
        ctx.strokeStyle = 'rgba(90,90,90,0.6)';
        ctx.stroke();
      }
      line(ctx, 'rgba(255,255,255,0.4)', 0.5, [eL - 6, y - 2.6, eR + 8, y - 2.6]);
    }
  });
  fill(ctx, linear(ctx, 0, eY, 0, eY + 2, [[0, '#a4a4a4'], [1, '#777777']]), () => poly(ctx, [eL, eY, eR, eY, eR, eY + 1.8, eL, eY + 1.8]), 0.8);
  line(ctx, '#ececec', 2, [eL + D.x / 2, ridge + 0.6, eR + D.x / 2, ridge + 0.6]);
  fill(ctx, 'rgba(0,0,0,0)', () => poly(ctx, front), 1);
}

function anvil(ctx: Ctx, x: number, y: number): void {
  softShadow(ctx, x + 1.5, y, 6, 1.6, 0.4, 1);
  const shape = [x - 5.5, y - 6, x + 5.5, y - 6, x + 3.8, y - 4.2, x + 1.6, y - 4.2, x + 1.6, y - 2, x + 3.6, y, x - 3.6, y, x - 1.6, y - 2, x - 1.6, y - 4.2, x - 4, y - 4.2];
  fill(ctx, linear(ctx, 0, y - 6, 0, y, [[0, '#6e6c78'], [1, '#2e2d35']]), () => poly(ctx, shape), 0.7);
  line(ctx, 'rgba(255,255,255,0.55)', 0.6, [x - 5, y - 5.7, x + 5, y - 5.7]);
}
