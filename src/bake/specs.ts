/**
 * Binaların ve askerlerin 3B kuruluşu: Kenney parçalarından (CC0) dizilir. Ölçü metre; (0,0,0)
 * binanın yerdeki merkezi, +Z kameraya bakan ön yüz, +X sağ yan.
 */
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGltf, part, type Cell } from './stage.ts';

/** Takım rengine boyanan doku hücreleri (paketin renk haritasında): çatılar, bayraklar. */
const TEAM_CELLS: Record<string, Cell[]> = {
  'castle-kit': [
    { col: 8, row: 2 },
    { col: 9, row: 2 },
  ],
  'fantasy-town-kit': [
    { col: 0, row: 3 },
    { col: 1, row: 3 },
    { col: 2, row: 3 },
    { col: 3, row: 3 },
  ],
};

export interface Place {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  /** Y ekseni çevresinde dönüş (derece). */
  readonly r?: number;
  readonly s?: number;
  /** Paketin takım hücreleri yerine bu hücreler boyanır ([] = boyasız). */
  readonly cells?: Cell[];
}

export type Piece = readonly [pack: string, name: string, at?: Place];

/** Paketlerin renk haritalarında hücre değişimleri: [kaynak, hedef]. */
export type Recolor = Readonly<Record<string, ReadonlyArray<readonly [Cell, Cell]>>>;

/**
 * Kasaba evlerinin tahta duvarı açık sıva rengine çevrilir: koyu kirişlerle birlikte yarı
 * ahşap (bağdadi) ev görünümü.
 */
export const PLASTER: Recolor = { 'fantasy-town-kit': [[{ col: 9, row: 3 }, { col: 12, row: 2 }]] };

/** Parçaları yerlerine koyup tek bir model yapar. */
export async function compose(pieces: readonly Piece[], colors: Recolor = {}): Promise<THREE.Group> {
  const group = new THREE.Group();
  const objs = await Promise.all(pieces.map(([pack, name]) => part(pack, name)));
  for (const [i, [pack, , at = {}]] of pieces.entries()) {
    const obj = objs[i];
    obj.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
    obj.rotation.y = THREE.MathUtils.degToRad(at.r ?? 0);
    obj.scale.setScalar(at.s ?? 1);
    const cells = at.cells ?? TEAM_CELLS[pack] ?? [];
    obj.traverse((o) => (o.userData.paintCells = cells));
    const swap = colors[pack];
    if (swap) recolor(obj, swap);
    group.add(obj);
  }
  return group;
}

const FT = 'fantasy-town-kit';
const CK = 'castle-kit';
const SK = 'survival-kit';

/** Ön (+Z), sağ (+X), arka (-Z), sol (-X) yüzler için dönüş: duvar parçaları hücrenin +X kenarındadır. */
const FACE = { front: -90, right: 0, back: 90, left: 180 } as const;
type Face = keyof typeof FACE;

/** Bir hücrenin duvarları: verilen yüzlere verilen parçalar, (cx, cz) hücre merkezi, y kat tabanı. */
function walls(cx: number, cz: number, y: number, faces: Partial<Record<Face, string>>): Piece[] {
  return (Object.entries(faces) as Array<[Face, string]>).map(([face, name]) => [FT, name, { x: cx, y, z: cz, r: FACE[face] }]);
}

/** Bina türleri ve seviye kuruluşları. */
export interface BuildingSpec {
  readonly type: 'village' | 'tower' | 'forge';
  readonly level: number;
  readonly pieces: readonly Piece[];
  /** Renk değişimleri (paket → hücreler). */
  readonly recolor?: Recolor;
  /** Sayı rozetinin yeri (yerde, ön yüzün ortası). */
  readonly label: THREE.Vector3;
  /** Okçunun yeri (kulede). */
  readonly archer?: THREE.Vector3;
  /** Baca ağzı (duman). */
  readonly smoke?: THREE.Vector3;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** İki hücrelik (x = ±0,5) bir kat: ön yüzde verilen parçalar, yanlarda ve arkada düz duvar. */
function storey2(y: number, wood: boolean, front: [string, string], side: string): Piece[] {
  const plain = wood ? 'wall-wood' : 'wall';
  return [
    ...walls(-0.5, 0, y, { front: front[0], back: plain, left: side }),
    ...walls(0.5, 0, y, { front: front[1], back: plain, right: side }),
  ];
}

const gable2 = (y: number, high = false): Piece[] => [
  [FT, high ? 'roof-high-gable' : 'roof-gable', { x: -0.5, y }],
  [FT, high ? 'roof-high-gable' : 'roof-gable', { x: 0.5, y }],
];

/** Kale kulesi parçaları, alttan üste üst üste dizilir. */
function stack(names: readonly string[], s: number, at: { x?: number; z?: number } = {}): { pieces: Piece[]; top: number } {
  const HEIGHT: Record<string, number> = {
    'tower-square-base': 1.01,
    'tower-square-base-color': 1.01,
    'tower-square-mid': 1.01,
    'tower-square-mid-windows': 1.01,
    'tower-square-mid-door': 1.01,
    'tower-square-mid-color': 0.2,
    'tower-square-top': 0.3,
    'tower-square-top-color': 0.38,
    'tower-square-top-roof': 1,
    'tower-square-top-roof-high': 1.35,
    'tower-square-top-roof-high-windows': 1.08,
    'tower-hexagon-base': 1.31,
    'tower-hexagon-mid': 0.46,
    'tower-hexagon-top': 0.13,
    'tower-hexagon-top-wood': 0.46,
    'tower-hexagon-roof': 0.83,
  };
  const pieces: Piece[] = [];
  let y = 0;
  for (const name of names) {
    pieces.push([CK, name, { x: at.x, z: at.z, y, s }]);
    y += (HEIGHT[name] ?? 1) * s;
  }
  return { pieces, top: y };
}

const T = 0.82;
const tower2 = stack(['tower-square-base', 'tower-square-mid-windows', 'tower-square-top'], T);
const tower3 = stack(['tower-square-base', 'tower-square-mid-windows', 'tower-square-mid', 'tower-square-top-roof'], T);
const tower4 = stack(['tower-square-base-color', 'tower-square-mid-windows', 'tower-square-mid', 'tower-square-top-roof-high'], T * 1.04);
const turret = stack(['tower-hexagon-base', 'tower-hexagon-roof'], 0.62, { x: 0.62, z: 0.28 });
const tower1 = stack(['tower-hexagon-base', 'tower-hexagon-mid', 'tower-hexagon-roof'], 0.86);

export const BUILDINGS: readonly BuildingSpec[] = [
  // Köy 1: tek odalı ahşap kulübe, sivri çatı.
  {
    type: 'village',
    recolor: PLASTER,
    level: 1,
    pieces: [
      ...walls(0, 0, 0, { front: 'wall-wood-door', right: 'wall-wood-window-shutters', back: 'wall-wood', left: 'wall-wood' }),
      [FT, 'roof-point', { y: 1 }],
    ],
    label: v(0, 0, 0.55),
  },
  // Köy 2: iki hücreli ev, beşik çatı.
  {
    type: 'village',
    recolor: PLASTER,
    level: 2,
    pieces: [...storey2(0, true, ['wall-wood-door', 'wall-wood-window-shutters'], 'wall-wood'), ...gable2(1)],
    label: v(0, 0, 0.55),
  },
  // Köy 3: taş temelli ev, yüksek çatı ve fıçılar.
  {
    type: 'village',
    recolor: PLASTER,
    level: 3,
    pieces: [
      ...storey2(0, true, ['wall-wood-door', 'wall-wood-window-shutters'], 'wall-wood-window-small'),
      ...gable2(1, true),
      [SK, 'barrel', { x: 1.15, z: 0.35, s: 1.4 }],
      [SK, 'barrel', { x: 1.2, z: -0.05, s: 1.4 }],
    ],
    label: v(0, 0, 0.55),
  },
  // Köy 4: iki katlı (alt kat taş), baca.
  {
    type: 'village',
    recolor: PLASTER,
    level: 4,
    pieces: [
      ...storey2(0, false, ['wall-door', 'wall-window-shutters'], 'wall'),
      ...storey2(1, true, ['wall-wood-window-shutters', 'wall-wood-window-shutters'], 'wall-wood-window-small'),
      ...gable2(2),
      [FT, 'chimney', { x: 0.15, y: 2, z: -0.25 }],
      [SK, 'barrel', { x: 1.15, z: 0.35, s: 1.4 }],
    ],
    label: v(0, 0, 0.55),
    smoke: v(0.47, 3.05, -0.25),
  },
  // Köy 5: iki katlı konak, yüksek çatı, baca, yan kule ve sancak.
  {
    type: 'village',
    recolor: PLASTER,
    level: 5,
    pieces: [
      ...storey2(0, false, ['wall-door', 'wall-window-shutters'], 'wall'),
      ...storey2(1, true, ['wall-wood-window-shutters', 'wall-wood-window-shutters'], 'wall-wood-window-small'),
      ...gable2(2, true),
      [FT, 'chimney', { x: 0.15, y: 2.3, z: -0.25 }],
      [FT, 'banner-red', { x: 0.6, y: 0.8, z: 0.1, r: FACE.front }],
      ...stack(['tower-hexagon-base', 'tower-hexagon-roof'], 0.62, { x: -1.3, z: 0.1 }).pieces,
    ],
    label: v(0, 0, 0.55),
    smoke: v(0.47, 3.35, -0.25),
  },
  // Kule 1: alçak altıgen gözcü kulesi, sivri çatı.
  { type: 'tower', level: 1, pieces: tower1.pieces, label: v(0, 0, 0.45), archer: v(0, tower1.top - 0.83 * 0.86, 0) },
  // Kule 2: kare taş kule, mazgallı.
  {
    type: 'tower',
    level: 2,
    pieces: [...tower2.pieces, [CK, 'flag', { x: 0.25, y: tower2.top, z: -0.25 }]],
    label: v(0, 0, 0.5),
    archer: v(0, tower2.top, 0),
  },
  // Kule 3: daha yüksek, çatılı, bayraklı.
  {
    type: 'tower',
    level: 3,
    pieces: [...tower3.pieces, [CK, 'flag', { y: tower3.top - 0.1 }]],
    label: v(0, 0, 0.5),
    archer: v(0, tower3.top - 0.75 * T, 0),
  },
  // Kule 4: en yüksek, yan kuleli, flamalı.
  {
    type: 'tower',
    level: 4,
    pieces: [
      ...tower4.pieces,
      ...turret.pieces,
      [CK, 'flag-banner-short', { x: 0.43, y: 0.9, z: -0.1, r: 0 }],
      [CK, 'flag', { y: tower4.top - 0.1 }],
    ],
    label: v(0, 0, 0.5),
    archer: v(0, tower4.top - 1.05 * T, 0),
  },
  // Demirhane: taş atölye, baca, örs, kömür ateşi.
  {
    type: 'forge',
    level: 1,
    pieces: [
      ...storey2(0, false, ['wall-doorway-square-wide', 'wall-window-shutters'], 'wall'),
      ...gable2(1),
      [FT, 'chimney', { x: -0.95, y: 0.6, z: -0.2 }],
      [SK, 'workbench-anvil', { x: -0.45, z: 0.8, s: 1.6, r: 20 }],
      [SK, 'campfire-pit', { x: 0.45, z: 0.85, s: 1.6 }],
      [SK, 'resource-stone', { x: 1.15, z: 0.4, s: 1.6 }],
    ],
    label: v(0, 0, 0.55),
    smoke: v(-0.63, 1.65, -0.2),
  },
];

// ---------------------------------------------------------------- Askerler

const MC = 'mini-characters';
const c = (col: number, row: number): Cell => ({ col, row });

/** Askerlerde metre başına dünya birimi ve yürüme karesi sayısı. */
export const UNIT = { m: 27, frames: 6, elevation: 24 } as const;

/** Bir aşamanın askeri: gövde, takım rengine boyanan hücreler, elindekiler, malzeme değişimi. */
export interface UnitSpec {
  readonly body: string;
  readonly paint: readonly Cell[];
  /** Sağ elde (silah) ve sol elde (kalkan) taşınan parça ve boyanan hücreleri. */
  readonly right?: { readonly pack: string; readonly name: string; readonly paint?: readonly Cell[] };
  readonly left?: { readonly pack: string; readonly name: string; readonly paint?: readonly Cell[] };
  /** Renk haritasında [kaynak, hedef] hücre değişimleri (ör. zırhı altına çevirmek). */
  readonly recolor?: ReadonlyArray<readonly [Cell, Cell]>;
  readonly scale?: number;
}

/** Yeşil gömlek hücresi: Kenney mini karakterlerinde giysinin ana rengi. */
const SHIRT = [c(8, 2), c(9, 2)];
const LAVENDER = c(5, 3);
const GOLD = c(10, 2);

export const UNITS: readonly UnitSpec[] = [
  // Köylü: kasketli, gömlekli, baltalı (kasket ve gömlek takım renginde).
  { body: 'character-male-c', paint: [c(0, 1), c(1, 1)], right: { pack: SK, name: 'tool-axe' } },
  // Mızrakçı: miğferli asker, mızrak.
  { body: 'character-soldier', paint: SHIRT, right: { pack: MC, name: 'weapon-spear' } },
  // Muhafız: miğferli asker, kılıç ve yuvarlak kalkan.
  { body: 'character-soldier', paint: SHIRT, right: { pack: MC, name: 'weapon-sword' }, left: { pack: MC, name: 'shield-round', paint: [c(3, 3)] } },
  // Şövalye: zırhlı, sorguçlu, kılıç ve büyük kalkan.
  {
    body: 'character-knight',
    paint: [c(0, 1), c(1, 1)],
    right: { pack: MC, name: 'weapon-sword' },
    left: { pack: MC, name: 'shield-rectangle', paint: [LAVENDER] },
  },
  // Paladin: altın zırh, altın kılıç.
  {
    body: 'character-knight',
    paint: [c(0, 1), c(1, 1)],
    right: { pack: MC, name: 'weapon-sword' },
    left: { pack: MC, name: 'shield-rectangle', paint: [LAVENDER] },
    recolor: [[LAVENDER, GOLD]],
    scale: 1.08,
  },
];

export interface UnitModel {
  readonly root: THREE.Object3D;
  /** Yürüyüşün `t` (0–1) anına getirir. */
  pose(t: number): void;
}

/** Bakışa göre yön: asker ekranın sağına, biraz da kameraya dönük yürür. */
const FACING = 95;

/**
 * Askeri kurar: gövdeyi yürüme hareketine sokar; silah ve kalkan kollara bağlanır ve kollar
 * onları tutar durumda kalır (bacaklar yürür).
 */
export async function unitModel(spec: UnitSpec): Promise<UnitModel> {
  const gltf = await loadGltf(MC, spec.body);
  const body = SkeletonUtils.clone(gltf.scene);
  const root = new THREE.Group();
  root.add(body);
  body.rotation.y = THREE.MathUtils.degToRad(FACING);
  body.scale.setScalar(spec.scale ?? 1);
  body.traverse((o) => (o.userData.paintCells = spec.paint));
  if (spec.recolor) recolor(body, spec.recolor);

  const hold = async (side: 'right' | 'left') => {
    const item = spec[side];
    if (!item) return;
    const obj = await part(item.pack, item.name);
    obj.traverse((o) => (o.userData.paintCells = item.paint ?? []));
    if (spec.recolor && item.pack === MC) recolor(obj, spec.recolor);
    const arm = body.getObjectByName(`arm-${side}`);
    if (!arm) throw new Error(`${spec.body}: arm-${side} yok`);
    const grip = { ...HOLD.default, ...HOLD[item.name] };
    const mirror = side === 'right' ? -1 : 1;
    const deg = THREE.MathUtils.degToRad;
    obj.position.set(mirror * grip.x, grip.y, grip.z);
    obj.rotation.set(deg(grip.rx), mirror * deg(grip.ry), mirror * deg(grip.rz));
    obj.scale.setScalar(grip.s);
    arm.add(obj);
  };
  await hold('right');
  await hold('left');

  const clip = holdingWalk(gltf.animations, !!spec.right, !!spec.left);
  const mixer = new THREE.AnimationMixer(body);
  mixer.clipAction(clip).play();
  return {
    root,
    pose(t: number) {
      mixer.setTime(t * clip.duration);
      root.updateMatrixWorld(true);
    },
  };
}

/**
 * Elde tutulan parçanın kol kemiğine göre yeri (metre), dönüşü (derece) ve büyüklüğü. Kol, kemiğin
 * dışa doğru ekseni boyunca uzanır; el ~0,25 m uçtadır. Değerler sol el içindir, sağda aynalanır.
 */
interface Grip {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
  readonly s: number;
}
const HOLD: Record<string, Partial<Grip>> & { default: Grip } = {
  default: { x: 0.25, y: 0.02, z: 0.04, rx: 0, ry: 0, rz: 0, s: 1 },
  'weapon-spear': { y: -0.22, s: 1.15 },
  'tool-axe': { y: -0.08, s: 1.5 },
  'shield-round': { x: 0.27, y: 0.03, ry: 90, s: 0.85 },
  'shield-rectangle': { x: 0.27, y: -0.12, ry: 90, s: 0.95 },
};

/** Yürüme hareketi; dolu kolların izleri "tutma" hareketinden alınır. */
function holdingWalk(clips: readonly THREE.AnimationClip[], right: boolean, left: boolean): THREE.AnimationClip {
  const find = (name: string) => {
    const clip = clips.find((a) => a.name === name);
    if (!clip) throw new Error(`hareket yok: ${name}`);
    return clip;
  };
  const walk = find('walk');
  const arms = [right ? 'arm-right' : null, left ? 'arm-left' : null].filter((a) => a !== null);
  if (!arms.length) return walk;
  const holdClip = find(right && left ? 'holding-both' : right ? 'holding-right' : 'holding-left');
  const ofArm = (t: THREE.KeyframeTrack) => arms.some((a) => t.name.startsWith(`${a}.`));
  const tracks = [...walk.tracks.filter((t) => !ofArm(t)), ...holdClip.tracks.filter(ofArm).map((t) => stretch(t, walk.duration))];
  return new THREE.AnimationClip('walk-holding', walk.duration, tracks);
}

/** Tek pozlu ya da kısa bir izi yürüyüş boyunca sabit tutar (ilk anahtar). */
function stretch(track: THREE.KeyframeTrack, duration: number): THREE.KeyframeTrack {
  const size = track.getValueSize();
  const first = Array.from(track.values.slice(0, size));
  const Type = track.constructor as new (name: string, times: number[], values: number[]) => THREE.KeyframeTrack;
  return new Type(track.name, [0, duration], [...first, ...first]);
}

/** Renk haritasında hücre değiştirir (bu model için yeni doku). */
function recolor(obj: THREE.Object3D, pairs: ReadonlyArray<readonly [Cell, Cell]>): void {
  const done = new Map<THREE.Texture, THREE.Texture>();
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
    const map = mat.map;
    if (!map) return;
    let tex = done.get(map);
    if (!tex) {
      const img = map.image as CanvasImageSource & { width: number; height: number };
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const g = cv.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const cw = cv.width / 16;
      const ch = cv.height / 4;
      for (const [from, to] of pairs) g.drawImage(cv, to.col * cw, to.row * ch, cw, ch, from.col * cw, from.row * ch, cw, ch);
      tex = new THREE.CanvasTexture(cv);
      tex.flipY = map.flipY;
      tex.colorSpace = map.colorSpace;
      tex.magFilter = map.magFilter;
      tex.minFilter = map.minFilter;
      done.set(map, tex);
    }
    mat.map = tex;
    mesh.material = mat;
  });
}
