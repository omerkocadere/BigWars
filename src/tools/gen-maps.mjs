// Simetrik haritaları üretir. Kullanım: node src/tools/gen-maps.mjs src/content/maps
//
// Ekranın kenarlarında arayüz var: köşelerde oyuncu kartları (268×60), üstte ortada asker
// çubuğu ve saat, sağda yüzde düğmeleri. Binalar bunların altına girmez:
// - köşelerde (x < 300 ya da x > 980) y 165..560 arası (kartın altında, etiketiyle),
// - üst ortada y ≥ 125, sağ kenarda (y 200..520) x ≤ 1160.
// Her bina çifti en az 120 aralıklı, kenardan en az 40 içeride (testler denetler).
import { writeFileSync } from 'node:fs';
const out = process.argv[2];
const W = 1280;
const H = 720;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const B = (type, level, owner, units, x, y) => ({ type, level, owner, units, x: r6(x), y: r6(y) });
const save = (name, title, theme, players, buildings, extra = {}) =>
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ name, title, theme, width: W, height: H, players, ...extra, buildings }, null, 2));

/** Sol yarı tanımlanır, x ekseninde aynalanır; `swap` sahibi öbür yana götürür. */
function mirrorX(left, swap) {
  const bs = [];
  for (const [t, l, o, u, x, y] of left) {
    bs.push(B(t, l, o, u, x, y));
    if (x !== W / 2) bs.push(B(t, l, swap(o), u, W - x, y));
  }
  return bs;
}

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

const swap2 = (o) => (o === 0 ? 0 : 3 - o);

// duel-01 "Ova" elle yazıldı (src/content/maps/duel-01.json); bot testleri onun bina sırasına bağlı.

// ---- duel-02 "Kule Geçidi": ortadaki geçidi iki 2. seviye kule tutar; yanlarda uzun yol.
save(
  'duel-02',
  'Kule Geçidi',
  'autumn',
  2,
  mirrorX(
    [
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
    ],
    swap2,
  ),
);

// ---- duel-03 "Karlı Geçit": üç şerit; üs önünde kule, ortada iki büyük köy, demirhane üstte.
save(
  'duel-03',
  'Karlı Geçit',
  'winter',
  2,
  mirrorX(
    [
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
    ],
    swap2,
  ),
);

// ---- duel-04 "Bozkır": üsler yukarıda; ortada büyük köy, üstte kule, altta demirhane.
save(
  'duel-04',
  'Bozkır',
  'steppe',
  2,
  mirrorX(
    [
      ['village', 2, 1, 40, 120, 250],
      ['village', 1, 0, 10, 150, 450],
      ['village', 1, 0, 10, 300, 150],
      ['tower', 2, 0, 25, 330, 360],
      ['village', 2, 0, 20, 250, 580],
      ['forge', 1, 0, 20, 480, 250],
      ['village', 2, 0, 20, 470, 500],
      ['village', 1, 0, 10, 450, 640],
      ['village', 3, 0, 30, 640, 360],
      ['tower', 1, 0, 15, 640, 160],
      ['forge', 1, 0, 20, 640, 590],
    ],
    swap2,
  ),
);

// ---- duel-05 "Yayla": çapraz dizilim; üsler üst köşelerde, yol aşağıya doğru açılır.
save(
  'duel-05',
  'Yayla',
  'meadow',
  2,
  mirrorX(
    [
      ['village', 2, 1, 40, 130, 170],
      ['village', 1, 0, 10, 150, 400],
      ['village', 1, 0, 10, 300, 290],
      ['village', 2, 0, 20, 330, 520],
      ['village', 1, 0, 10, 160, 590],
      ['forge', 1, 0, 20, 450, 160],
      ['tower', 1, 0, 15, 470, 390],
      ['village', 2, 0, 20, 560, 560],
      ['village', 3, 0, 30, 640, 260],
      ['tower', 2, 0, 25, 640, 440],
    ],
    swap2,
  ),
);

// ---- Üç oyunculu haritalar: merkez etrafında 120° dönme. Üç oyuncunun adil olduğu tek düzen bu:
// ekranı yana doğru dolduran ayna düzenlerinde (12 deneme) ortadaki oyuncu iki yandan sıkışıp
// bot maçlarının neredeyse hiçbirini kazanamadı. Dönme, binaları yatayda en çok ±300'e sığdırır;
// yanlar orman ve göl kalır. Her oyuncunun payı bir kez tanımlanır: [tür, seviye, asker, yarıçap,
// açı farkı]; ortadaki tek bina ayrı.
const C3 = { x: 640, y: 400 };
const SEATS = [240, 0, 120]; // 1. oyuncu sol alt, 2. üst, 3. sağ alt
function trio(name, title, theme, share, middle) {
  const at = (r, deg) => {
    const a = (deg * Math.PI) / 180;
    return [C3.x + r * Math.sin(a), C3.y - r * Math.cos(a)];
  };
  const bs = SEATS.map((th, k) => B('village', 2, k + 1, 40, ...at(270, th)));
  // Pay gruplar halinde: her grup sırayla bütün oyuncular için yazılır (trio-01'in bina sırası
  // bot testlerine bağlı, değişmesin).
  for (const group of share) for (const th of SEATS) for (const [t, l, u, r, d] of group) bs.push(B(t, l, 0, u, ...at(r, th + d)));
  if (middle) bs.push(B(middle[0], middle[1], 0, middle[2], C3.x, C3.y));
  save(name, title, theme, 3, bs, { center: C3 });
}

// trio-01 "Üç Yol": ortada tek 2. seviye kule (eskiden üç kule iç içeydi).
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
);

// trio-02 "Donmuş Göller": oyuncunun önünde kule, aralarda demirhane, ortada büyük köy.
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
);

// trio-03 "Kızıl Tepe": aralarda kuleler, önde köy, ortada demirhane.
trio(
  'trio-03',
  'Kızıl Tepe',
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
);

// ---- quad-01 "Dört Köşe": ortada bina yok (çapraz yollar oradan geçer); eksenlerde kuleler ve büyük köyler.
save(
  'quad-01',
  'Dört Köşe',
  'meadow',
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
);

// ---- quad-02 "Demirhane Meydanı": ortada dört demirhane, köşelerde birer kule.
save(
  'quad-02',
  'Demirhane Meydanı',
  'autumn',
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
);

// ---- quad-03 "Buzul Meydanı": eksenlerde kuleler ve iki büyük köy; ortası boş.
save(
  'quad-03',
  'Buzul Meydanı',
  'winter',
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
);

// ---- quad-04 "Kum Kalesi": köşelerde kule ve demirhane, yatay eksende kuleler, dikeyde büyük köyler.
save(
  'quad-04',
  'Kum Kalesi',
  'steppe',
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
);
