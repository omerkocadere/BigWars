/**
 * Pişirme sahnesi: 3B modeli oyunun bakış açısından (dik izdüşüm, hafif yukarıdan, ön ve sağ yan
 * yüz görünür, ışık sol üstten) çizer ve üç katman çıkarır:
 * - `art`: modelin kendisi (kendi renginde), altında koyu kontur ve yere düşen gölge.
 * - `paint`: takım renginin geleceği parçalar, gri tonlu ışıkla; oyunda sahibin rengiyle çarpılır.
 * - katmanların ortak kökeni: dünyadaki (0,0,0) noktası resimde nereye düşüyor.
 * Model 4 kat büyük çizilip küçültülür (kenarlar yumuşak olsun).
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/** Bakış: kamera, önden sağa `azimuth`, yerden `elevation` derece. */
export const VIEW = { azimuth: 32, elevation: 38 } as const;
/** Kenar yumuşatma için çizim büyütmesi. */
const SS = 4;
/** Kontur rengi (oyundaki çizimlerle aynı). */
const OUTLINE = 'rgba(26,26,34,0.9)';

const loader = new GLTFLoader();
const gltfs = new Map<string, Promise<GLTF>>();

/** Kenney paketinden model yükler (aynı dosya bir kez). */
export function loadGltf(pack: string, name: string): Promise<GLTF> {
  const key = `${pack}/${name}`;
  let p = gltfs.get(key);
  if (!p) {
    p = loader.loadAsync(`/art-src/kenney/${pack}/${name}.glb`);
    gltfs.set(key, p);
  }
  return p;
}

/** Şimdiye dek yüklenen modeller (`paket/ad`); art-src'de hangilerinin gerektiğini gösterir. */
export const loadedModels = (): string[] => [...gltfs.keys()].sort();

/** Modelin bağımsız bir kopyası (iskeletli modeller dahil). */
export async function part(pack: string, name: string): Promise<THREE.Object3D> {
  const gltf = await loadGltf(pack, name);
  const obj = SkeletonUtils.clone(gltf.scene);
  obj.name = name;
  return obj;
}

/** Bir parçayı (ve altındakileri) tümüyle takım rengine boyanacak diye işaretler. */
export function painted<T extends THREE.Object3D>(obj: T): T {
  obj.traverse((o) => (o.userData.paint = true));
  return obj;
}

/** Doku hücresi (Kenney renk haritası 16×4: 32×128 piksel) ya da piksel dikdörtgeni. */
export interface Cell {
  readonly col: number;
  readonly row: number;
}

export interface Layers {
  /** Gölge + kontur + model. */
  readonly art: HTMLCanvasElement;
  /** Takım rengi parçaları (gri tonlu). */
  readonly paint: HTMLCanvasElement;
  /** Dünya (0,0,0) noktasının resimdeki yeri (piksel). */
  readonly origin: { x: number; y: number };
  /** Bir 3B noktanın resimdeki yeri (piksel). */
  project(p: THREE.Vector3): { x: number; y: number };
}

export interface ShotOptions {
  /** Son resimde metre başına piksel. */
  readonly pxPerM: number;
  /** Resim boyutu (piksel, son hali). */
  readonly w: number;
  readonly h: number;
  /** Dünya (0,0,0) noktasının resimdeki yeri (piksel, son hali). */
  readonly originX: number;
  readonly originY: number;
  /** Kontur kalınlığı (son piksel); 0 = yok. */
  readonly outline?: number;
  /** Gölge koyuluğu. */
  readonly shadow?: number;
  /** Kamera yüksekliği (derece); verilmezse `VIEW.elevation`. */
  readonly elevation?: number;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera();
  private readonly sun: THREE.DirectionalLight;
  private readonly ground: THREE.Mesh;
  private readonly depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  private readonly white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  private readonly cellPaint = new Map<THREE.Texture, Map<string, THREE.Material>>();

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.add(new THREE.HemisphereLight(0xfff6e8, 0x6c7060, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    // Işık sol üst önden: ekranda sol üst, gölge sağ alta düşer.
    sun.position.set(-4, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -5;
    sun.shadow.camera.right = 5;
    sun.shadow.camera.top = 5;
    sun.shadow.camera.bottom = -5;
    sun.shadow.camera.near = 0.1;
    sun.shadow.camera.far = 30;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.01;
    sun.shadow.radius = 3;
    this.sun = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.3 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
  }

  /** Modeli kamerayla çizip katmanlarına ayırır. Model sahneye eklenir ve sonunda çıkarılır. */
  shoot(model: THREE.Object3D, o: ShotOptions): Layers {
    const W = o.w * SS;
    const H = o.h * SS;
    this.renderer.setSize(W, H, false);
    const ppm = o.pxPerM * SS;
    const cam = this.camera;
    // (0,0,0) noktası resimde (originX, originY)'ye düşsün: hedef o noktadır, pencere kaydırılır.
    cam.left = -(o.originX * SS) / ppm;
    cam.right = (W - o.originX * SS) / ppm;
    cam.top = (o.originY * SS) / ppm;
    cam.bottom = -(H - o.originY * SS) / ppm;
    cam.near = 0.1;
    cam.far = 100;
    const az = THREE.MathUtils.degToRad(VIEW.azimuth);
    const el = THREE.MathUtils.degToRad(o.elevation ?? VIEW.elevation);
    cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(30);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    this.scene.add(model);
    model.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        meshes.push(mesh);
      }
    });
    const originals = meshes.map((m) => m.material);

    const r = this.renderer;
    const grab = () => {
      const c = canvas(W, H);
      c.getContext('2d')!.drawImage(r.domElement, 0, 0);
      return c;
    };

    // 1) Model.
    this.ground.visible = false;
    r.clear();
    r.render(this.scene, cam);
    const art = grab();

    // 2) Takım rengi: önce bütün model yalnızca derinlik yazar (arkadaki boyalı yer görünmesin),
    //    sonra boyalı parçalar beyaz ışıkla çizilir.
    r.clear();
    meshes.forEach((m) => (m.material = this.depthOnly));
    r.render(this.scene, cam);
    let anyPaint = false;
    meshes.forEach((m, i) => {
      const mat = this.paintMaterial(m, originals[i]);
      m.visible = mat !== null;
      if (mat) {
        m.material = mat;
        anyPaint = true;
      }
    });
    if (anyPaint) r.render(this.scene, cam);
    const paint = grab();
    meshes.forEach((m) => (m.visible = true));

    // 3) Gölge: model görünmez ama gölge düşürür.
    r.clear();
    meshes.forEach((m) => (m.material = this.depthOnly));
    this.ground.visible = true;
    (this.ground.material as THREE.ShadowMaterial).opacity = o.shadow ?? 0.3;
    r.render(this.scene, cam);
    const shadow = grab();
    meshes.forEach((m, i) => (m.material = originals[i]));
    this.scene.remove(model);

    const artSmall = shrink(art, SS);
    const out = canvas(o.w, o.h);
    const g = out.getContext('2d')!;
    g.drawImage(shrink(shadow, SS), 0, 0);
    if (o.outline) drawOutline(g, artSmall, o.outline);
    g.drawImage(artSmall, 0, 0);

    const project = (p: THREE.Vector3) => {
      const v = p.clone().project(cam);
      return { x: ((v.x + 1) / 2) * o.w, y: ((1 - v.y) / 2) * o.h };
    };
    return { art: out, paint: shrink(paint, SS), origin: { x: o.originX, y: o.originY }, project };
  }

  /**
   * Bir parçanın boya malzemesi: işaretli parça tümüyle beyaz; `paintCells` verilmişse dokunun
   * yalnızca o hücreleri (geri kalanı atılır). Boyasız parçada null.
   */
  private paintMaterial(mesh: THREE.Mesh, original: THREE.Material | THREE.Material[]): THREE.Material | null {
    if (mesh.userData.paint) return this.white;
    const cells = mesh.userData.paintCells as Cell[] | undefined;
    const src = (Array.isArray(original) ? original[0] : original) as THREE.MeshStandardMaterial;
    if (!cells?.length || !src.map) return null;
    const key = cells.map((c) => `${c.col},${c.row}`).join(';');
    let byKey = this.cellPaint.get(src.map);
    if (!byKey) this.cellPaint.set(src.map, (byKey = new Map()));
    let mat = byKey.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ map: cellMask(src.map, cells), roughness: 0.9, metalness: 0, alphaTest: 0.5 });
      byKey.set(key, mat);
    }
    return mat;
  }

  /** Işığı modelin boyuna göre ayarlar (gölge kutusu). */
  lightSpan(m: number): void {
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -m;
    c.right = c.top = m;
    c.updateProjectionMatrix();
  }
}

/**
 * Renk haritasından boya dokusu: seçili hücreler gri tonlu (hücrenin en açığına göre, yani
 * hücredeki renk geçişi korunur), geri kalanı saydam.
 */
function cellMask(map: THREE.Texture, cells: readonly Cell[]): THREE.Texture {
  const img = map.image as HTMLImageElement | ImageBitmap;
  const w = img.width;
  const h = img.height;
  const c = canvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img as CanvasImageSource, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const out = new ImageData(w, h);
  const cw = w / 16;
  const ch = h / 4;
  for (const cell of cells) {
    let max = 1;
    for (let y = cell.row * ch; y < (cell.row + 1) * ch; y++)
      for (let x = cell.col * cw; x < (cell.col + 1) * cw; x++) max = Math.max(max, lum(data.data, (y * w + x) * 4));
    for (let y = cell.row * ch; y < (cell.row + 1) * ch; y++)
      for (let x = cell.col * cw; x < (cell.col + 1) * cw; x++) {
        const i = (y * w + x) * 4;
        const v = Math.round(255 * Math.min(1, 0.55 + (0.45 * lum(data.data, i)) / max));
        out.data[i] = out.data[i + 1] = out.data[i + 2] = v;
        out.data[i + 3] = 255;
      }
  }
  g.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = map.flipY;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

const lum = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

export function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Yarıya yarıya küçültür (kutu süzgeci gibi; tek seferde küçültmek kenarları tırtıklar). */
function shrink(src: HTMLCanvasElement, k: number): HTMLCanvasElement {
  let cur = src;
  while (k > 1) {
    const next = canvas(cur.width / 2, cur.height / 2);
    const g = next.getContext('2d')!;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, next.width, next.height);
    cur = next;
    k /= 2;
  }
  return cur;
}

/** Resmin çevresine koyu kontur (resmin altına, sekiz yöne kaydırılmış siluet). */
function drawOutline(g: CanvasRenderingContext2D, img: HTMLCanvasElement, width: number): void {
  const sil = canvas(img.width, img.height);
  const s = sil.getContext('2d')!;
  s.drawImage(img, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = OUTLINE;
  s.fillRect(0, 0, sil.width, sil.height);
  for (let a = 0; a < 16; a++) {
    const t = (a / 16) * Math.PI * 2;
    g.drawImage(sil, Math.cos(t) * width, Math.sin(t) * width);
  }
}
