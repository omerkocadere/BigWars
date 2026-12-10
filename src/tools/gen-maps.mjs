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
const save = (name, title, players, buildings) =>
  writeFileSync(`${out}/${name}.json`, JSON.stringify({ name, title, width: W, height: H, players, buildings }, null, 2));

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

// ---- trio-01 "Üç Yol": merkez etrafında 120° dönme. Üç oyuncunun adil olduğu tek düzen bu:
// ekranı yana doğru dolduran ayna düzenlerinde (12 deneme) ortadaki oyuncu iki yandan sıkışıp
// bot maçlarının neredeyse hiçbirini kazanamadı. Dönme, binaları yatayda en çok ±300'e sığdırır;
// yanlar orman ve göl kalır. Ortada tek 2. seviye kule (eskiden üç kule iç içeydi).
{
  const C = { x: 640, y: 400 };
  const at = (r, deg) => {
    const a = (deg * Math.PI) / 180;
    return [C.x + r * Math.sin(a), C.y - r * Math.cos(a)];
  };
  const R = { hq: 270, village: 285, spread: 28, inner: 140, forge: 225 };
  const seats = [240, 0, 120]; // 1. oyuncu sol alt, 2. üst, 3. sağ alt
  const bs = seats.map((th, k) => B('village', 2, k + 1, 40, ...at(R.hq, th)));
  for (const th of seats) {
    bs.push(
      B('village', 1, 0, 10, ...at(R.village, th - R.spread)),
      B('village', 1, 0, 10, ...at(R.village, th + R.spread)),
      B('village', 2, 0, 20, ...at(R.inner, th)),
    );
  }
  for (const th of seats) bs.push(B('forge', 1, 0, 20, ...at(R.forge, th + 60)));
  bs.push(B('tower', 2, 0, 25, C.x, C.y));
  writeFileSync(`${out}/trio-01.json`, JSON.stringify({ name: 'trio-01', title: 'Üç Yol', width: W, height: H, players: 3, center: C, buildings: bs }, null, 2));
}

// ---- quad-01 "Dört Köşe": ortada bina yok (çapraz yollar oradan geçer); eksenlerde kuleler ve büyük köyler.
save(
  'quad-01',
  'Dört Köşe',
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
