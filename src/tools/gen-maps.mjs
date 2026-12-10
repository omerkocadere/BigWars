// Simetrik haritaları üretir. Kullanım: node src/tools/gen-maps.mjs src/content/maps
//
// Ekranın kenarlarında arayüz var: köşelerde oyuncu kartları (268×60), üstte ortada asker
// çubuğu ve saat, sağda yüzde düğmeleri. Binalar bunların altına girmez:
// - köşelerde (x < 300 ya da x > 980) y 130..600 arası (kartın altında, etiketiyle),
// - her yerde y ≥ 110, sağ kenarda (y 200..520) x ≤ 1170.
// Her bina çifti en az 120 aralıklı, kenardan en az 40 içeride (testler denetler).
//
// Yükseltiler (relief) yalnızca görünüş: yayla (h > 0) ya da çukur (h < 0). Haritanın
// simetrisiyle birlikte çoğaltılır. Bina ya yaylanın üstünde ya da yamaçtan uzakta durur
// (testler denetler).
import { writeFileSync } from 'node:fs';
const out = process.argv[2];
const W = 1280;
const H = 720;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const B = (type, level, owner, units, x, y) => ({ type, level, owner, units, x: r6(x), y: r6(y) });
const R = (x, y, rx, ry, h) => ({ x: r6(x), y: r6(y), rx, ry, h });
const save = (name, title, theme, symmetry, players, buildings, relief = [], extra = {}) =>
  writeFileSync(
    `${out}/${name}.json`,
    JSON.stringify({ name, title, theme, symmetry, width: W, height: H, players, ...extra, relief, buildings }, null, 2),
  );

const swap2 = (o) => (o === 0 ? 0 : 3 - o);

/** Sol yarı tanımlanır, x ekseninde aynalanır; sahip öbür yana geçer. */
function mirrorX(left) {
  const bs = [];
  for (const [t, l, o, u, x, y] of left) {
    bs.push(B(t, l, o, u, x, y));
    if (x !== W / 2) bs.push(B(t, l, swap2(o), u, W - x, y));
  }
  return bs;
}
const mirrorReliefX = (list) => list.flatMap(([x, y, rx, ry, h]) => (x === W / 2 ? [R(x, y, rx, ry, h)] : [R(x, y, rx, ry, h), R(W - x, y, rx, ry, h)]));

/** Yarı tanımlanır, merkez etrafında 180° döndürülür (çapraz harita); sahip öbür yana geçer. */
function point(half) {
  const bs = [];
  for (const [t, l, o, u, x, y] of half) {
    bs.push(B(t, l, o, u, x, y));
    if (x !== W / 2 || y !== H / 2) bs.push(B(t, l, swap2(o), u, W - x, H - y));
  }
  return bs;
}
const pointRelief = (list) =>
  list.flatMap(([x, y, rx, ry, h]) => (x === W / 2 && y === H / 2 ? [R(x, y, rx, ry, h)] : [R(x, y, rx, ry, h), R(W - x, H - y, rx, ry, h)]));

/** Sol üst çeyrek tanımlanır, iki aynayla çoğaltılır. Köşeler: 1 sol alt, 2 sağ üst, 3 sol üst, 4 sağ alt. */
function quad(quarter, axis) {
  const owner = [
    [3, 2],
    [1, 4],
  ];
  const bs = [];
  for (const [fx, fy] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ]) {
    for (const [t, l, o, u, x, y] of quarter) bs.push(B(t, l, o === -1 ? owner[fy][fx] : o, u, fx ? W - x : x, fy ? H - y : y));
  }
  return [...bs, ...axis.map(([t, l, o, u, x, y]) => B(t, l, o, u, x, y))];
}
/** Çeyrek yükseltileri dört köşeye (yayla güneye baktığı için y aynasında merkez korunur). */
const quadRelief = (quarter, axis = []) => [
  ...quarter.flatMap(([x, y, rx, ry, h]) => [R(x, y, rx, ry, h), R(W - x, y, rx, ry, h), R(x, H - y, rx, ry, h), R(W - x, H - y, rx, ry, h)]),
  ...axis.map(([x, y, rx, ry, h]) => R(x, y, rx, ry, h)),
];

// duel-01 "Ova" elle yazıldı (src/content/maps/duel-01.json); bot testleri onun bina sırasına bağlı.

// ---- duel-02 "Kule Geçidi": ortada yüksek bir geçit; iki 2. seviye kule ve büyük köy tepede.
save(
  'duel-02',
  'Kule Geçidi',
  'autumn',
  'mirror-x',
  2,
  mirrorX([
    ['village', 2, 1, 40, 125, 360],
    ['village', 1, 0, 10, 270, 200],
    ['village', 1, 0, 10, 270, 520],
    ['village', 2, 0, 20, 425, 360],
    ['tower', 2, 0, 25, 640, 230],
    ['tower', 2, 0, 25, 640, 490],
    ['village', 3, 0, 30, 640, 360],
    ['forge', 1, 0, 20, 460, 150],
    ['village', 1, 0, 10, 460, 590],
    ['village', 2, 0, 20, 140, 600],
  ]),
  mirrorReliefX([[640, 352, 100, 200, 26]]),
);

// ---- duel-03 "Karlı Geçit": üç şerit; üsler ve ortadaki iki büyük köy tepelerde.
save(
  'duel-03',
  'Karlı Geçit',
  'winter',
  'mirror-x',
  2,
  mirrorX([
    ['village', 2, 1, 40, 110, 360],
    ['village', 1, 0, 10, 240, 190],
    ['village', 1, 0, 10, 240, 530],
    ['tower', 1, 0, 15, 380, 360],
    ['village', 2, 0, 20, 470, 200],
    ['village', 2, 0, 20, 470, 520],
    ['forge', 1, 0, 20, 360, 120],
    ['village', 1, 0, 10, 400, 640],
    ['village', 3, 0, 30, 640, 250],
    ['village', 3, 0, 30, 640, 470],
  ]),
  mirrorReliefX([
    [70, 350, 110, 88, 20],
    [640, 242, 86, 56, 16],
    [640, 462, 86, 56, 16],
  ]),
);

// ---- duel-04 "Kale Tepesi": ortada büyük bir tepe (büyük köy ve iki kule üstünde); üsler
// aşağıda, demirhaneler iki uçta.
save(
  'duel-04',
  'Kale Tepesi',
  'steppe',
  'mirror-x',
  2,
  mirrorX([
    ['village', 2, 1, 40, 120, 470],
    ['village', 1, 0, 10, 150, 250],
    ['village', 1, 0, 10, 300, 600],
    ['village', 1, 0, 10, 300, 380],
    ['forge', 1, 0, 20, 420, 180],
    ['village', 2, 0, 20, 460, 520],
    ['tower', 1, 0, 15, 520, 330],
    ['village', 3, 0, 30, 640, 300],
    ['forge', 1, 0, 20, 640, 570],
  ]),
  mirrorReliefX([[640, 312, 190, 100, 32]]),
);

// ---- duel-05 "Çapraz Vadi": üsler çapraz köşelerde (180° dönme); iki köşede kule ve
// demirhaneli yaylalar, ortada tepede büyük köy.
save(
  'duel-05',
  'Çapraz Vadi',
  'meadow',
  'point',
  2,
  point([
    ['village', 2, 1, 40, 140, 540],
    ['village', 1, 0, 10, 150, 330],
    ['village', 1, 0, 10, 330, 600],
    ['village', 2, 0, 20, 330, 420],
    ['tower', 1, 0, 15, 230, 180],
    ['forge', 1, 0, 20, 400, 150],
    ['village', 2, 0, 20, 520, 300],
    ['village', 1, 0, 10, 500, 560],
    ['village', 3, 0, 30, 640, 360],
  ]),
  pointRelief([
    [300, 160, 170, 88, 22],
    [640, 352, 82, 54, 16],
  ]),
);

// ---- Üç oyunculu haritalar: merkez etrafında 120° dönme. Üç oyuncunun adil olduğu tek düzen bu:
// ekranı yana doğru dolduran ayna düzenlerinde (12 deneme) ortadaki oyuncu iki yandan sıkışıp
// bot maçlarının neredeyse hiçbirini kazanamadı. Dönme, binaları yatayda en çok ±300'e sığdırır;
// yanlar orman ve göl kalır. Her oyuncunun payı bir kez tanımlanır: [tür, seviye, asker, yarıçap,
// açı farkı]; ortadaki tek bina ayrı. Yükseltiler de [yarıçap, açı farkı, rx, ry, h] ile
// her oyuncu için döndürülür.
const C3 = { x: 640, y: 400 };
const SEATS = [240, 0, 120]; // 1. oyuncu sol alt, 2. üst, 3. sağ alt
const at3 = (r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [C3.x + r * Math.sin(a), C3.y - r * Math.cos(a)];
};
function trio(name, title, theme, share, middle, relief = [], middleRelief = null) {
  const bs = SEATS.map((th, k) => B('village', 2, k + 1, 40, ...at3(270, th)));
  // Pay gruplar halinde: her grup sırayla bütün oyuncular için yazılır (trio-01'in bina sırası
  // bot testlerine bağlı, değişmesin).
  for (const group of share) for (const th of SEATS) for (const [t, l, u, r, d] of group) bs.push(B(t, l, 0, u, ...at3(r, th + d)));
  if (middle) bs.push(B(middle[0], middle[1], 0, middle[2], C3.x, C3.y));
  const rl = [];
  for (const th of SEATS) for (const [r, d, rx, ry, h] of relief) rl.push(R(...at3(r, th + d).map((v, i) => v + (i === 1 ? -6 : 0)), rx, ry, h));
  if (middleRelief) rl.push(R(C3.x, C3.y + middleRelief[3], middleRelief[0], middleRelief[1], middleRelief[2]));
  save(name, title, theme, 'rotate-3', 3, bs, rl, { center: C3 });
}

// trio-01 "Üç Yol": ortada tepede tek 2. seviye kule.
trio(
  'trio-01',
  'Üç Yol',
  'meadow',
  [
    [
      ['village', 1, 10, 285, -28],
      ['village', 1, 10, 285, 28],
      ['village', 2, 20, 140, 0],
    ],
    [['forge', 1, 20, 225, 60]],
  ],
  ['tower', 2, 25],
  [],
  [82, 56, 18, -6],
);

// trio-02 "Donmuş Göller": oyuncunun önünde kule, aralarda tepelerde demirhane, ortada büyük köy.
trio(
  'trio-02',
  'Donmuş Göller',
  'winter',
  [
    [
      ['village', 1, 10, 290, -30],
      ['village', 1, 10, 290, 30],
      ['tower', 1, 15, 145, 0],
      ['forge', 1, 20, 230, 60],
    ],
  ],
  ['village', 3, 30],
  [[230, 60, 76, 50, 16]],
);

// trio-03 "Kızıl Krater": ortada çukurda demirhane, aralarda tepelerde kuleler.
trio(
  'trio-03',
  'Kızıl Krater',
  'steppe',
  [
    [
      ['village', 1, 10, 280, -32],
      ['village', 1, 10, 280, 32],
      ['village', 2, 20, 145, 0],
      ['tower', 1, 15, 215, 60],
    ],
  ],
  ['forge', 1, 20],
  [[215, 60, 70, 46, 16]],
  [96, 64, -18, 0],
);

// ---- quad-01 "Dört Köşe": üsler köşelerde yaylalarda; ortada bina yok (çapraz yollar oradan
// geçer); eksenlerde kuleler ve büyük köyler.
save(
  'quad-01',
  'Dört Köşe',
  'meadow',
  'mirror-xy',
  4,
  quad(
    [
      ['village', 2, -1, 40, 140, 172],
      ['village', 1, 0, 10, 330, 135],
      ['village', 1, 0, 10, 155, 298],
      ['village', 2, 0, 20, 335, 290],
      ['forge', 1, 0, 20, 500, 150],
    ],
    [
      ['tower', 1, 0, 15, 640, 245],
      ['tower', 1, 0, 15, 640, 475],
      ['village', 3, 0, 30, 490, 360],
      ['village', 3, 0, 30, 790, 360],
    ],
  ),
  quadRelief([[100, 160, 120, 78, 20]]),
);

// ---- quad-02 "Demirhane Meydanı": ortada çukur bir meydan, çevresinde dört demirhane;
// köşelerde birer kule.
save(
  'quad-02',
  'Demirhane Meydanı',
  'autumn',
  'mirror-xy',
  4,
  quad(
    [
      ['village', 2, -1, 40, 140, 172],
      ['village', 1, 0, 10, 330, 135],
      ['village', 1, 0, 10, 155, 298],
      ['tower', 1, 0, 15, 335, 290],
      ['village', 2, 0, 20, 500, 150],
    ],
    // Yerler Dört Köşe ile aynı: yolların iki yanı eşit kalsın (bina tam yol üstünde olmasın).
    [
      ['forge', 1, 0, 20, 640, 245],
      ['forge', 1, 0, 20, 640, 475],
      ['forge', 1, 0, 20, 490, 360],
      ['forge', 1, 0, 20, 790, 360],
    ],
  ),
  quadRelief([], [[640, 356, 92, 58, -16]]),
);

// ---- quad-03 "Buzul Meydanı": eksenlerde tepelerde kuleler ve iki büyük köy; ortası boş.
save(
  'quad-03',
  'Buzul Meydanı',
  'winter',
  'mirror-xy',
  4,
  quad(
    [
      ['village', 2, -1, 40, 140, 172],
      ['village', 1, 0, 10, 310, 130],
      ['village', 1, 0, 10, 145, 296],
      ['forge', 1, 0, 20, 330, 280],
      ['village', 2, 0, 20, 470, 160],
    ],
    [
      ['tower', 2, 0, 25, 640, 170],
      ['tower', 2, 0, 25, 640, 550],
      ['village', 3, 0, 30, 480, 360],
      ['village', 3, 0, 30, 800, 360],
    ],
  ),
  quadRelief(
    [],
    [
      [640, 164, 84, 54, 18],
      [640, 544, 84, 54, 18],
      [480, 354, 84, 56, 18],
      [800, 354, 84, 56, 18],
    ],
  ),
);

// ---- quad-04 "Kum Kalesi": ortada büyük bir kale tepesi (iki büyük köy, iki kule üstünde);
// köşelerde kule ve demirhane.
save(
  'quad-04',
  'Kum Kalesi',
  'steppe',
  'mirror-xy',
  4,
  quad(
    [
      ['village', 2, -1, 40, 140, 172],
      ['village', 1, 0, 10, 320, 150],
      ['tower', 1, 0, 15, 150, 296],
      ['village', 2, 0, 20, 320, 280],
      ['forge', 1, 0, 20, 500, 150],
    ],
    [
      ['village', 3, 0, 30, 640, 240],
      ['village', 3, 0, 30, 640, 480],
      ['tower', 2, 0, 25, 470, 360],
      ['tower', 2, 0, 25, 810, 360],
    ],
  ),
  quadRelief([], [[640, 352, 228, 168, 32]]),
);
