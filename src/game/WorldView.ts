import type * as Phaser from 'phaser';
import { samplePath, type PathSample } from '../core/path.ts';
import type { GameEvent } from '../core/types.ts';
import type { Building, Row, World } from '../core/world.ts';
import { archerY, labelAt, smokeAt } from '../render/buildings.ts';
import { tierFor, WARRIOR } from '../render/medieval.ts';
import { PILL } from '../render/ui-art.ts';
import { UnitBlitter } from '../render/UnitBlitter.ts';
import { ART_SCALE, ATLAS, buildingFrame, buildingOrigin, DIGIT_FONT, DIGIT_SIZE, SHAPE, UNIT_HD, UNIT_SCALE, unitFrames } from './art.ts';
import { DEPTH } from './layout.ts';
import { COLOR, type PlayerColors } from './palette.ts';
import { SpritePool } from './SpritePool.ts';
import { sound } from './sound.ts';

/** Ekranın oyuncu girdisinden okuduğu seçim durumu. */
export interface SelectionState {
  readonly sources: ReadonlySet<number>;
  /** Sürüklerken parmağın altındaki bina. */
  readonly hover: number | null;
  /** Sürüklerken parmağın konumu. */
  readonly pointer: { readonly x: number; readonly y: number } | null;
}

/** Gönderme oku: çizgi kalınlığı, saydamlık, ok başının boyu ve açısı (radyan). */
const ARROW = { width: 6, alpha: 0.6, head: 20, angle: 0.55 } as const;
/** Seçili binanın yanıp sönmesi: bir tam dönüş (ms), binanın en sönük saydamlığı, halkanın büyümesi. */
const BLINK = { ms: 700, dim: 0.55, grow: 0.12 } as const;
const LANE = 5.5; // sıradaki askerler arası yanal mesafe
const WALK_RATE = 0.008; // yürüme karesi / ms
/** Kule oku: uçuş süresi = taban + mesafe × katsayı (ms); en yüksek kavis. */
const SHOT = { baseMs: 120, msPerUnit: 1.1, arc: 22 } as const;
/**
 * Binaya giriş ve çıkış: kapıya bu kadar kala sıra yanal olarak daralır (giriş, çıkış), askerler
 * tek sıra olur (aralık), kapıda bu mesafede yumuşakça sönerek içeri girer (yolun ucundan
 * `inset` kadar içeride tamamen kaybolur). Uzun mesafeler geçişi yavaş ve akıcı yapar.
 */
/**
 * Kapı: sıra yan yana kalır (MW2 gibi), kapıya yaklaşırken `narrow` oranına daralır ve kapıya
 * değince hep birlikte `fade` birimde içeri girip kaybolur; sayı da o anda değişir. Eskiden sıra
 * kapıda tek sıraya dizilip arkadan süzülüyordu: ordu hep yılan gibi görünüyor, sayı ise sıranın
 * hepsini bir anda alıyordu.
 */
const DOOR = { squeezeIn: 40, squeezeOut: 30, narrow: 0.55, fade: 9, inset: 5 } as const;
/** Vurulan askerin düştüğü yerde kalkan toz (ms). */
const HIT_MS = 320;
/** Binaya giren ya da vurulup oku beklenen sıra en çok bu kadar çizilir (ms). */
const TRAIL_MAX_MS = 3000;
const CAPTURE_MS = 550;
/** Ele geçirmede saçılan kıvılcımlar: sayı, yol. */
const BURST = { sparks: 10, reach: 34 } as const;
/** Yükseltme/dönüşüm bitince yükselen parıltılar: sayı, süre (ms), yükseliş. */
const GLITTER = { sparks: 9, ms: 900, rise: 34 } as const;
/** Sayı rozetindeki rakam boyu ve yazının iki yanındaki boşluk. */
const BADGE = { size: DIGIT_SIZE * 0.72, pad: 4.5 } as const;
/** İlerleme halkasındaki nokta sayısı (yükseltme/dönüşüm). */
const PROGRESS_DOTS = 16;
/** Baca dumanı: her bacada kaç bulut, bir bulutun ömrü (ms) ve yükselişi. */
const SMOKE = { puffs: 3, ms: 1800, rise: 24 } as const;
/** Menzil halkasının dönüş hızı (radyan / ms) ve saydamlığı. */
const RANGE = { spin: 0.00012, alpha: 0.85 } as const;

/** Kuleden çıkan ok. Askeri, ok varınca öldürür (çekirdekte atış anında ölmüştür, K7.2). */
interface Shot {
  readonly x1: number;
  readonly y1: number;
  readonly row: Row;
  readonly t: number;
  readonly ms: number;
  /** Okun hedefi: vurulacak askerin son çizilen yeri. */
  x2: number;
  y2: number;
}

/** Yoldan çıkmış ama hâlâ çizilen sıra: binaya giren askerler ya da okunu bekleyen vurulmuşlar. */
interface Trail {
  readonly row: Row;
  /** Binaya giren (canlı) asker sayısı; yalnızca vurulmuşlar kaldıysa 0. */
  readonly size: number;
  readonly dist: number;
  readonly t: number;
}

interface Pulse {
  x: number;
  y: number;
  color: number;
  t: number;
}

interface Glitter {
  x: number;
  y: number;
  t: number;
  /** Parıltıların yatay saçılımı ve gecikmesi, her biri için. */
  seeds: number[];
}

/** Bir binanın ekrandaki parçaları. */
interface BuildingSprites {
  readonly range: Phaser.GameObjects.Image;
  readonly ring: Phaser.GameObjects.Image;
  /** Binanın kendi renkli çizimi ve üstünde sahibin rengine boyanan katman (çatı, flama). */
  readonly art: Phaser.GameObjects.Image;
  readonly paint: Phaser.GameObjects.Image;
  /** Sayı rozeti: sol uç, uzayan orta, sağ uç; üstünde sayı. */
  readonly badge: readonly [Phaser.GameObjects.Image, Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  readonly label: Phaser.GameObjects.BitmapText;
  /** Son çizilen durum; yalnızca değişince güncellenir. */
  key: string;
  units: number;
}

/** 0..1 arası yumuşak geçiş. */
const smooth = (v: number) => {
  const x = v <= 0 ? 0 : v >= 1 ? 1 : v;
  return x * x * (3 - 2 * x);
};
const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

/**
 * Çekirdeği çizer; hiçbir kuralı değiştirmez. Binalar atlastaki iki katmanlı resimler, her
 * seviyenin kendi çizimi var (bina geliştikçe büyür). Askerler tek Blitter'da ayrı ayrı çizilir
 * ve sahiplerinin demirhane sayısına göre gelişir (köylüden paladine).
 * - Kule okunun vurduğu asker, ok varana kadar yürür; ok varınca düşer.
 * - Askerler binadan tek sıra çıkar ve yana açılır; varınca kapıda daralıp tek sıra girer.
 * Graphics kullanılmaz: Phaser 4'te her karede yeniden üçgenlenip pahalı. Çizgiler, halkalar
 * ve noktalar havuzdaki resimlerdir.
 */
export class WorldView {
  private readonly world: World;
  private readonly colors: PlayerColors;
  private readonly tickMs: number;
  private readonly lines: SpritePool;
  private readonly dots: SpritePool;
  private readonly arrows: SpritePool;
  private readonly fxRings: SpritePool;
  private readonly sparks: SpritePool;
  private readonly smoke: SpritePool;
  private readonly dust: SpritePool;
  private readonly sprites: BuildingSprites[];
  private readonly blitter: UnitBlitter;
  private readonly bobs: Phaser.GameObjects.Bob[] = [];
  /** Asker kareleri [aşama][yürüme karesi]. */
  /** [oyuncu][aşama][kare] */
  private readonly frames: Phaser.Textures.Frame[][][];
  /** Oyuncu başına bu karedeki asker aşaması (demirhane sayısı). */
  private readonly tiers: number[];
  private readonly sample: PathSample = { x: 0, y: 0, dx: 0, dy: 0 };
  /** Son karede yolda olan sıralar (kimlikle): yoldan çıkan sırayı olaylardan bulmak için. */
  private readonly seen = new Map<number, Row>();
  /** Sıra başına, vurulmuş ama oku henüz varmamış asker sayısı. */
  private readonly doomed = new Map<number, number>();
  /** Bu karede çizilen vurulmuş askerlerin yerleri (sıra kimliğiyle); oklar buraya uçar. */
  private readonly targets = new Map<number, Array<{ x: number; y: number }>>();
  private trails: Trail[] = [];
  private shots: Shot[] = [];
  private hits: Array<{ x: number; y: number; t: number }> = [];
  private pulses: Pulse[] = [];
  private glitters: Glitter[] = [];

  constructor(scene: Phaser.Scene, world: World, colors: PlayerColors) {
    this.world = world;
    this.colors = colors;
    this.tickMs = 1000 / world.rules.ticksPerSecond;
    const add = scene.add;
    this.lines = new SpritePool(scene, 'pixel', DEPTH.lines);
    this.dots = new SpritePool(scene, 'bead', DEPTH.fx);
    this.arrows = new SpritePool(scene, 'arrow', DEPTH.fx);
    this.fxRings = new SpritePool(scene, 'ring', DEPTH.fx);
    this.sparks = new SpritePool(scene, 'spark', DEPTH.fx);
    this.dust = new SpritePool(scene, 'puff', DEPTH.fx);
    // Askerler 2 kat çözünürlükte çizilir; Blitter ölçeklenmediği için yarım ölçekli kabın içinde.
    this.blitter = new UnitBlitter(scene, 0, 0, ATLAS);
    add.container(0, 0, [this.blitter]).setScale(UNIT_SCALE).setDepth(DEPTH.units);
    this.frames = world.players.map((_, id) =>
      id === 0 ? [] : unitFrames(colors.of(id)).map((tier) => tier.map((name) => scene.textures.getFrame(ATLAS, name))),
    );
    this.tiers = world.players.map(() => 0);
    this.sprites = world.buildings.map((b) => ({
      range: add.image(b.x, b.y, ATLAS, 'range').setDepth(DEPTH.ranges).setAlpha(RANGE.alpha),
      ring: add.image(b.x, b.y, ATLAS, 'ring').setScale(ART_SCALE).setDepth(DEPTH.lines),
      art: add.image(b.x, b.y, ATLAS, buildingFrame(b.type, 'art', b.level)).setScale(ART_SCALE).setDepth(DEPTH.bodies),
      paint: add.image(b.x, b.y, ATLAS, buildingFrame(b.type, 'paint', b.level)).setScale(ART_SCALE).setDepth(DEPTH.bodies),
      badge: [
        add.image(b.x, b.y, ATLAS, 'pill-l').setOrigin(1, 0.5).setScale(ART_SCALE).setDepth(DEPTH.labels),
        add.image(b.x, b.y, ATLAS, 'pill-m').setDepth(DEPTH.labels),
        add.image(b.x, b.y, ATLAS, 'pill-r').setOrigin(0, 0.5).setScale(ART_SCALE).setDepth(DEPTH.labels),
      ],
      label: add
        .bitmapText(b.x, b.y, DIGIT_FONT, '', BADGE.size)
        .setLetterSpacing(-6) // rakam hücreleri geniş; sayılar sıkı dursun (2x çizim ölçüsünde)
        .setOrigin(0.5)
        .setDepth(DEPTH.labels),
      key: '',
      units: -1,
    }));
    this.smoke = new SpritePool(scene, 'puff', DEPTH.bodies);
  }

  /** Son adımların olaylarından efekt üretir. */
  handleEvents(events: readonly GameEvent[], now: number): void {
    for (const e of events) {
      if (e.kind === 'shot') this.onShot(e.tower, e.row, now);
      else if (e.kind === 'arrive') {
        const row = this.findRow(e.row);
        // Varan sıra kapıdan birlikte girer; vurulmuşları da yanında yürür.
        if (row) this.trails.push({ row, size: e.size, dist: row.path.length, t: now });
      } else if (e.kind === 'capture') {
        const b = this.world.buildings[e.building];
        this.pulses.push({ x: b.x, y: b.y, color: this.colors.of(e.to), t: now });
      } else if (e.kind === 'taskDone') {
        const b = this.world.buildings[e.building];
        // Görüntü rastgeleliği; çekirdeğin tohumlu rastgeleliğine dokunmaz.
        this.glitters.push({ x: b.x, y: b.y, t: now, seeds: Array.from({ length: GLITTER.sparks }, () => Math.random()) });
      }
    }
  }

  /** Kule atışı: asker çekirdekte öldü; ekranda ok varana kadar sırasında yürür. */
  private onShot(towerId: number, rowId: number, now: number): void {
    const row = this.findRow(rowId);
    if (!row) return;
    const t = this.world.buildings[towerId];
    this.doomed.set(row.id, (this.doomed.get(row.id) ?? 0) + 1);
    // Sıranın son askeri vurulduysa sıra yoldan kalktı: okunu bekleyen asker yine çizilsin.
    if (row.size === 0 && !this.trails.some((tr) => tr.row === row)) this.trails.push({ row, size: 0, dist: row.dist, t: now });
    const y1 = t.y + archerY(t.level);
    const dist = Math.hypot(row.x - t.x, row.y - y1);
    this.shots.push({ x1: t.x, y1, row, t: now, ms: SHOT.baseMs + dist * SHOT.msPerUnit, x2: row.x, y2: row.y });
  }

  private findRow(id: number): Row | undefined {
    return this.seen.get(id) ?? this.world.rows.find((r) => r.id === id);
  }

  /** `alpha`: son adımdan bu yana geçen adım kesri (0..1), yürüyüşü yumuşatır. */
  draw(alpha: number, now: number, sel: SelectionState): void {
    for (const b of this.world.buildings) this.updateBuilding(b, sel, now);
    this.drawLines(sel);
    this.drawUnits(alpha, now);
    this.drawFx(now);
  }

  private updateBuilding(b: Building, sel: SelectionState, now: number): void {
    const s = this.sprites[b.id];
    const selected = sel.sources.has(b.id);
    const hovered = sel.pointer !== null && sel.hover === b.id;
    s.ring.setVisible(selected || hovered).setTint(hovered && !selected ? COLOR.sun : COLOR.white);
    // Seçili bina yanıp söner (ok yerine; birden çok seçimde ok çizilmez).
    const blink = selected ? 0.5 - 0.5 * Math.cos((now / BLINK.ms) * Math.PI * 2) : 0;
    const alpha = 1 - (1 - BLINK.dim) * blink;
    s.art.setAlpha(alpha);
    s.paint.setAlpha(alpha);
    s.ring.setScale(ART_SCALE * (1 + BLINK.grow * blink)).setAlpha(1 - 0.5 * blink);
    if (b.type === 'tower') s.range.setRotation(now * RANGE.spin);

    // Sahip, tür ya da seviye değişince çizimi güncelle (her seviyenin kendi resmi var).
    const key = `${b.owner}:${b.type}:${b.level}`;
    if (key !== s.key) {
      s.key = key;
      const color = this.colors.of(b.owner);
      const o = buildingOrigin(b.type, b.level);
      s.art.setFrame(buildingFrame(b.type, 'art', b.level)).setOrigin(o.x, o.y);
      s.paint.setFrame(buildingFrame(b.type, 'paint', b.level)).setOrigin(o.x, o.y).setTint(color);
      for (const part of s.badge) part.setTint(color);
      s.units = -1; // rozet yeni yerinde yeniden boyutlansın
      const isTower = b.type === 'tower';
      s.range.setVisible(isTower).setTint(color);
      if (isTower) s.range.setScale(this.world.rules.tower.levels[b.level - 1].range / SHAPE.range);
    }
    const n = Math.floor(b.units); // K2.2: ekranda aşağı yuvarlanır
    if (n !== s.units) {
      s.units = n;
      s.label.setText(String(n));
      const at = labelAt(b.type, b.level);
      this.placeBadge(s, b.x + at.x, b.y + at.y);
    }
  }

  /** Rozeti sayının genişliğine göre (x, y) merkezine yerleştirir. */
  private placeBadge(s: BuildingSprites, x: number, y: number): void {
    const [left, mid, right] = s.badge;
    const inner = Math.max(0, s.label.width + 2 * BADGE.pad - PILL.h);
    // Orta parça uçların altına biraz taşar: alt piksel yuvarlamasında arada çizgi kalmasın.
    left.setPosition(x - inner / 2 + 0.25, y);
    mid.setPosition(x, y).setDisplaySize(inner + 1, PILL.h);
    right.setPosition(x + inner / 2 - 0.25, y);
    s.label.setPosition(x, y + 0.5);
  }

  /**
   * Sürükleme oku ve yükseltme/dönüşüm ilerlemesi (binanın çevresinde dolan noktalar). Ok yalnızca
   * tek bina seçiliyken çizilir; birden çok seçimde seçili binalar yanıp söner, hedefi halka gösterir.
   */
  private drawLines(sel: SelectionState): void {
    this.lines.begin();
    if (sel.pointer && sel.sources.size === 1) {
      const [id] = sel.sources;
      const target = sel.hover !== null ? this.world.buildings[sel.hover] : null;
      if (id !== sel.hover) {
        const s = this.world.buildings[id];
        const r = this.world.rules.radius;
        // Ok: kaynağın kenarından hedefin kenarına (hedef yoksa parmağa), ucunda ok başı.
        this.arrow(s.x, s.y, target ? target.x : sel.pointer.x, target ? target.y : sel.pointer.y, r + 4, target ? r + 10 : 0);
      }
    }
    this.lines.end();

    this.dots.begin();
    const { rules, tick } = this.world;
    for (const b of this.world.buildings) {
      if (!b.task) continue;
      const total =
        b.task.kind === 'convert'
          ? rules.conversionTicks
          : (b.type === 'village' ? rules.village : rules.tower).levels[b.level].upgradeTicks;
      const done = Math.min(1, Math.max(0, 1 - (b.task.endTick - tick) / total));
      const shown = Math.ceil(done * PROGRESS_DOTS);
      const r = rules.radius + 9;
      const color = b.task.kind === 'convert' ? COLOR.sun : COLOR.white;
      // Boş iz soluk ve koyu, dolan kısım parlak.
      for (let i = 0; i < PROGRESS_DOTS; i++) {
        const a = -Math.PI / 2 + (Math.PI * 2 * i) / PROGRESS_DOTS;
        const lit = i < shown;
        this.dots
          .next()
          .setPosition(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r * 0.9)
          .setScale(ART_SCALE * (lit ? 1 : 0.75))
          .setTint(lit ? color : 0x2a2f3a)
          .setAlpha(lit ? 1 : 0.55);
      }
    }
    this.dots.end();
  }

  /** (x1,y1)'den (x2,y2)'ye ok; uçlar `cutStart` ve `cutEnd` kadar kısaltılır. */
  private arrow(x1: number, y1: number, x2: number, y2: number, cutStart: number, cutEnd: number): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len <= cutStart + cutEnd + ARROW.head) return;
    const ux = dx / len;
    const uy = dy / len;
    const sx = x1 + ux * cutStart;
    const sy = y1 + uy * cutStart;
    const ex = x2 - ux * cutEnd;
    const ey = y2 - uy * cutEnd;
    this.lines.line(sx, sy, ex, ey, ARROW.width, COLOR.white, ARROW.alpha);
    for (const side of [-1, 1]) {
      const c = Math.cos(ARROW.angle);
      const sn = Math.sin(ARROW.angle) * side;
      // Yönü geriye çevirip ±açı kadar döndür.
      const hx = -(ux * c - uy * sn);
      const hy = -(uy * c + ux * sn);
      this.lines.line(ex, ey, ex + hx * ARROW.head, ey + hy * ARROW.head, ARROW.width, COLOR.white, ARROW.alpha);
    }
  }

  private drawUnits(alpha: number, now: number): void {
    const list = this.blitter.drawList;
    list.length = 0;
    this.seen.clear();
    for (const pos of this.targets.values()) pos.length = 0;
    for (let p = 1; p < this.tiers.length; p++) this.tiers[p] = tierFor(this.world.forgeCount(p));
    let used = 0;
    for (const row of this.world.rows) {
      this.seen.set(row.id, row);
      const d = Math.min(row.path.length, row.dist + this.world.speedPerTick(row.owner) * alpha);
      used = this.drawRow(row, d, row.size, now, used);
    }
    // Yoldan çıkmış sıralar: kapıdan girenler ve okunu bekleyen vurulmuşlar.
    this.trails = this.trails.filter((tr) => {
      const doomed = this.doomed.get(tr.row.id) ?? 0;
      const age = now - tr.t;
      const d = tr.dist + (this.world.speedPerTick(tr.row.owner) * age) / this.tickMs;
      const inside = d > tr.row.path.length + DOOR.inset;
      if (age > TRAIL_MAX_MS || (doomed === 0 && (tr.size === 0 || inside))) return false;
      used = this.drawRow(tr.row, d, tr.size, now, used);
      return true;
    });
    list.sort((a, b) => a.y - b.y);
  }

  /**
   * Bir sıranın askerleri; `d` sıranın yoldaki yeri (yolun sonunu aşabilir: kapıdan giriyor).
   * `live` canlı asker sayısı; arkasından vurulmuş (oku beklenen) askerler gelir.
   */
  private drawRow(row: Row, d: number, live: number, now: number, used: number): number {
    const doomed = this.doomed.get(row.id) ?? 0;
    const n = live + doomed;
    if (n === 0) return used;
    const { path } = row;
    const len = path.length;
    const p = this.sample;
    samplePath(path, Math.min(Math.max(d, 0), len), row.seg, p);
    // Yolun ucundan öteye (kapıdan içeri) son yönde uzanır.
    const over = d > len ? d - len : 0;
    const cx = p.x + p.dx * over;
    const cy = p.y + p.dy * over;
    const px = -p.dy;
    const py = p.dx;
    // Kapıdan çıkarken ve kapıya yaklaşırken sıra biraz daralır ama yan yana kalır.
    const near = Math.min(smooth(clamp01(d / DOOR.squeezeOut)), smooth(clamp01((len - d) / DOOR.squeezeIn)));
    const spread = DOOR.narrow + (1 - DOOR.narrow) * near;
    const frames = this.frames[row.owner][this.tiers[row.owner]];
    const flip = p.dx < 0;
    // Çevrilen karede ayaklar öbür yana düşer; ayak hep yolun üstünde kalsın.
    const footX = (flip ? WARRIOR.w - WARRIOR.footX : WARRIOR.footX) * UNIT_HD;
    // Bölünmüş sıranın parçası, bütün sıradaki yerinde durur: binadan önce ve sonra iki
    // parça yan yana tek sıra gibi görünür (K5.5).
    const first = row.slots > 0 ? row.slot - (row.slots - 1) / 2 : -(n - 1) / 2;
    let targets: Array<{ x: number; y: number }> | undefined;
    if (doomed > 0) {
      targets = this.targets.get(row.id);
      if (!targets) this.targets.set(row.id, (targets = []));
    }
    const list = this.blitter.drawList;
    for (let k = 0; k < n; k++) {
      const pos = first + k;
      const fade = smooth(clamp01(d / DOOR.fade)) * smooth(clamp01((len + DOOR.inset - d) / DOOR.fade));
      const off = pos * LANE * spread;
      const x = cx + px * off;
      const y = cy + py * off;
      if (k >= live) targets?.push({ x, y });
      if (fade <= 0.02) continue; // binanın içinde
      if (used === this.bobs.length) this.bobs.push(this.blitter.create(0, 0, frames[0]));
      const bob = this.bobs[used++];
      // Tam ekran pikseline yuvarlanır: kayan noktalı yer, dokuyu her karede başka örnekletip
      // askerleri titretiyordu.
      bob.x = Math.round(x * UNIT_HD - footX);
      bob.y = Math.round((y + 1 - WARRIOR.footY) * UNIT_HD);
      bob.flipX = flip;
      bob.alpha = fade;
      bob.setFrame(frames[Math.trunc(now * WALK_RATE + k * 0.37 + row.id * 0.61) & 3]);
      list.push(bob);
    }
    return used;
  }

  private drawFx(now: number): void {
    // Kule okları: kuleden vurulacak askere kavisle uçar, uçuş yönüne döner. Ok varınca asker düşer.
    this.arrows.begin();
    const taken = new Map<number, number>();
    this.shots = this.shots.filter((s) => {
      const i = taken.get(s.row.id) ?? 0;
      taken.set(s.row.id, i + 1);
      const target = this.targets.get(s.row.id)?.[i];
      if (target) {
        s.x2 = target.x;
        s.y2 = target.y;
      }
      const k = (now - s.t) / s.ms;
      if (k >= 1) {
        const left = (this.doomed.get(s.row.id) ?? 1) - 1;
        if (left > 0) this.doomed.set(s.row.id, left);
        else this.doomed.delete(s.row.id);
        this.hits.push({ x: s.x2, y: s.y2, t: now });
        sound.play('hit', 0.7);
        return false;
      }
      const ex = s.x2;
      const ey = s.y2 - 4; // askerin gövdesi
      const dx = ex - s.x1;
      const dy = ey - s.y1;
      const h = Math.min(SHOT.arc, Math.hypot(dx, dy) * 0.3);
      this.arrows
        .next()
        .setPosition(s.x1 + dx * k, s.y1 + dy * k - 4 * h * k * (1 - k))
        .setRotation(Math.atan2(dy - 4 * h * (1 - 2 * k), dx))
        .setScale(ART_SCALE * 1.4)
        .setAlpha(1);
      return true;
    });
    this.arrows.end();
    // Oku beklenen sıra kalmadıysa sayaç da kalmasın.
    for (const id of this.doomed.keys()) if (!taken.has(id)) this.doomed.delete(id);

    // Vurulan askerin düştüğü yerde toz.
    this.dust.begin();
    this.hits = this.hits.filter((h) => now - h.t < HIT_MS);
    for (const h of this.hits) {
      const k = (now - h.t) / HIT_MS;
      this.dust
        .next()
        .setPosition(h.x, h.y - 2 - 4 * k)
        .setScale(ART_SCALE * (0.5 + 0.9 * k))
        .setTint(0xe6d6b8)
        .setAlpha(0.85 * (1 - k));
    }
    this.dust.end();

    this.fxRings.begin();
    this.sparks.begin();
    this.pulses = this.pulses.filter((p) => now - p.t < CAPTURE_MS);
    const r0 = this.world.rules.radius;
    for (const p of this.pulses) {
      const k = (now - p.t) / CAPTURE_MS;
      const ease = 1 - (1 - k) * (1 - k);
      const radius = r0 + 6 + 40 * ease;
      this.fxRings
        .next()
        .setPosition(p.x, p.y)
        .setScale((ART_SCALE * radius) / SHAPE.ring)
        .setTint(p.color)
        .setAlpha(1 - k);
      // Sahibin renginde, dışa saçılan kıvılcımlar.
      for (let i = 0; i < BURST.sparks; i++) {
        const a = (Math.PI * 2 * i) / BURST.sparks + p.x * 0.01;
        const d = r0 * 0.6 + BURST.reach * ease;
        this.sparks
          .next()
          .setPosition(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.8)
          .setScale(ART_SCALE * (1.1 - 0.7 * k))
          .setTint(i % 2 ? p.color : COLOR.white)
          .setAlpha(1 - k * k);
      }
    }
    this.fxRings.end();

    // Yükseltme/dönüşüm bitti: binadan altın parıltılar yükselir.
    this.glitters = this.glitters.filter((g) => now - g.t < GLITTER.ms);
    for (const g of this.glitters) {
      g.seeds.forEach((seed, i) => {
        // Binanın çevresinde bir elips üstünden, sırayla yükselir.
        const k = ((now - g.t) / GLITTER.ms - seed * 0.35) / 0.65;
        if (k <= 0 || k >= 1) return;
        const a = (Math.PI * 2 * i) / g.seeds.length + seed;
        const x = g.x + Math.cos(a) * 20 + Math.sin(k * 7 + i) * 2;
        const y = g.y + 6 + Math.sin(a) * 9 - GLITTER.rise * k;
        this.sparks
          .next()
          .setPosition(x, y)
          .setScale(ART_SCALE * (0.6 + 0.8 * Math.sin(k * Math.PI)))
          .setTint(i % 3 ? COLOR.sun : COLOR.white)
          .setAlpha(Math.sin(k * Math.PI));
      });
    }
    this.sparks.end();

    // Sahipli demirhanelerin ve büyük köylerin bacası tüter.
    this.smoke.begin();
    for (const b of this.world.buildings) {
      if (b.owner === 0) continue;
      const at = smokeAt(b.type, b.level);
      if (!at) continue;
      for (let i = 0; i < SMOKE.puffs; i++) {
        const k = (now / SMOKE.ms + i / SMOKE.puffs + b.id * 0.37) % 1;
        this.smoke
          .next()
          .setPosition(b.x + at.x + Math.sin(k * 5 + b.id) * 2.5 + k * 6, b.y + at.y - k * SMOKE.rise)
          .setScale(ART_SCALE * (0.55 + k * 0.9))
          .setAlpha(0.75 * (1 - k) * Math.min(1, k * 6));
      }
    }
    this.smoke.end();
  }
}
