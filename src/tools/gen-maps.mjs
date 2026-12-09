// Simetrik haritaları üretir: trio-01 (3 oyuncu, 120° dönme) ve quad-01 (4 oyuncu, iki ayna).
// Kullanım: node src/tools/gen-maps.mjs src/content/maps
import { writeFileSync } from 'node:fs';
const out = process.argv[2];
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const B = (type, level, owner, units, x, y) => ({ type, level, owner, units, x: r6(x), y: r6(y) });

// ---- trio-01
{
  // Üstteki kale saatin ve güneşlerin altında kalmasın diye merkez aşağıda. Her bina çifti en az
  // 140 aralıklı: iki binanın dolanma yayları (2 × 67) kesişmez, yollar aralarından rahat geçer.
  const C = { x: 640, y: 418 };
  const at = (r, deg) => { const a = (deg * Math.PI) / 180; return [C.x + r * Math.sin(a), C.y - r * Math.cos(a)]; };
  const R = { hq: 305, village: 265, inner: 165, tower: 85, forge: 225 };
  const seats = [240, 0, 120]; // 1. oyuncu sol alt, 2. üst, 3. sağ alt
  const bs = [];
  seats.forEach((th, k) => bs.push(B('village', 2, k + 1, 40, ...at(R.hq, th))));
  for (const th of seats) {
    bs.push(B('village', 1, 0, 10, ...at(R.village, th - 28)));
    bs.push(B('village', 1, 0, 10, ...at(R.village, th + 28)));
    bs.push(B('village', 2, 0, 20, ...at(R.inner, th)));
  }
  for (const th of seats) {
    bs.push(B('tower', 1, 0, 15, ...at(R.tower, th + 60)));
    bs.push(B('forge', 1, 0, 20, ...at(R.forge, th + 60)));
  }
  writeFileSync(`${out}/trio-01.json`, JSON.stringify({ name: 'trio-01', width: 1280, height: 720, players: 3, center: C, buildings: bs }, null, 2));
}

// ---- quad-01: sol üst çeyrek tanımlanır, iki aynayla çoğaltılır.
{
  const W = 1280, H = 720;
  // Ortada bina yok: köşeden köşeye çapraz yollar merkezden geçer; orada bina olsaydı iki yanı
  // eşit olmayan bir dolanma seçimi gerekirdi. Eksenlerde ikişer bina var.
  const quarter = [
    ['village', 1, 0, 10, 300, 90],
    ['village', 1, 0, 10, 110, 260],
    ['village', 2, 0, 20, 320, 250],
    ['forge', 1, 0, 20, 470, 120],
  ];
  // Köşeler ve sahipleri: 1 sol alt, 2 sağ üst, 3 sol üst, 4 sağ alt (2'ye 2: 1+3 sol, 2+4 sağ).
  const hq = [[1, 110, H - 110], [2, W - 110, 110], [3, 110, 110], [4, W - 110, H - 110]];
  const bs = hq.map(([p, x, y]) => B('village', 2, p, 40, x, y));
  for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    for (const [t, l, o, u, x, y] of quarter) bs.push(B(t, l, o, u, fx ? W - x : x, fy ? H - y : y));
  }
  bs.push(B('tower', 1, 0, 15, 640, 250), B('tower', 1, 0, 15, 640, H - 250));
  bs.push(B('village', 3, 0, 30, 500, 360), B('village', 3, 0, 30, W - 500, 360));
  writeFileSync(`${out}/quad-01.json`, JSON.stringify({ name: 'quad-01', width: W, height: H, players: 4, buildings: bs }, null, 2));
}
