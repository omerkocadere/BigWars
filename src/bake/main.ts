/**
 * Pişirme sayfası (bake.html), yalnızca geliştirmede:
 * - `?catalog=<paket>&match=<düzenli ifade>`: paketteki parçaları tek tek çizer (seçmek için).
 * - parametresiz: oyunun bütün bina ve asker resimlerini çizer, gösterir ve
 *   `src/assets/baked/` altına yazar (`?save=0` ile yazmadan yalnızca gösterir).
 */
import * as THREE from 'three';
import { bakeAll } from './sheet.ts';
import { canvas, loadedModels, part, Stage } from './stage.ts';

const q = new URLSearchParams(location.search);
const out = document.getElementById('out')!;
const status = document.getElementById('status')!;

function show(label: string, ...images: HTMLCanvasElement[]): void {
  const fig = document.createElement('figure');
  for (const img of images) fig.appendChild(img);
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  fig.appendChild(cap);
  out.appendChild(fig);
}

/** Katmanları oyundaki gibi birleştirir: resim + boya × renk. */
export function preview(art: HTMLCanvasElement, paint: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const c = canvas(art.width, art.height);
  const g = c.getContext('2d')!;
  g.drawImage(art, 0, 0);
  g.drawImage(tint(paint, color), 0, 0);
  return c;
}

export function tint(img: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const c = canvas(img.width, img.height);
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(img, 0, 0);
  return c;
}

async function catalog(pack: string, match: RegExp): Promise<void> {
  const list = await fetch(`/__bake-list/${pack}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const names: string[] = list ?? (q.get('names') ?? '').split(',');
  const stage = new Stage();
  const px = Number(q.get('px') ?? 90);
  for (const name of names.filter((n) => match.test(n))) {
    const obj = await part(pack, name);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z, 0.3);
    const w = Math.ceil(span * px * 1.8);
    const layers = stage.shoot(obj, { pxPerM: px, w, h: w, originX: w / 2, originY: w * 0.7, outline: 1.2 });
    show(name, layers.art);
  }
}

async function main(): Promise<void> {
  const pack = q.get('catalog');
  if (pack) {
    await catalog(pack, new RegExp(q.get('match') ?? '.'));
  } else {
    await bakeAll({ show, preview, save: q.get('save') !== '0', status: (s) => (status.textContent = s) });
  }
  status.textContent = (status.textContent === 'Hazırlanıyor…' ? '' : status.textContent + ' · ') + 'bitti';
  // Kullanılan modeller: art-src'de yalnızca bunlar tutulur.
  document.body.dataset.models = loadedModels().join(',');
  document.body.dataset.done = '1';
}

main().catch((e: unknown) => {
  status.textContent = `Hata: ${e instanceof Error ? e.stack : String(e)}`;
  document.body.dataset.done = 'error';
});
