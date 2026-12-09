import type * as Phaser from 'phaser';
import { samplePath, type PathSample } from '../core/path.ts';
import type { GameEvent } from '../core/types.ts';
import type { Building, World } from '../core/world.ts';
import { CHIMNEY, LABEL_Y, PIP_Y, tierFor, WARRIOR } from '../render/medieval.ts';
import { UnitBlitter } from '../render/UnitBlitter.ts';
import { ART_SCALE, ATLAS, buildingFrame, buildingOrigin, DIGIT_FONT, DIGIT_SIZE, HD, SHAPE, UNIT_FRAMES } from './art.ts';
import { DEPTH } from './layout.ts';
import { COLOR, type PlayerColors } from './palette.ts';
import { SpritePool } from './SpritePool.ts';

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
const LANE = 5.5; // sıradaki askerler arası yanal mesafe
const WALK_RATE = 0.008; // yürüme karesi / ms
const SHOT_MS = 140;
const CAPTURE_MS = 550;
const MAX_PIPS = 5;
/** İlerleme halkasındaki nokta sayısı (yükseltme/dönüşüm). */
const PROGRESS_DOTS = 16;
/** Baca dumanı: her demirhanede kaç bulut, bir bulutun ömrü (ms) ve yükselişi. */
const SMOKE = { puffs: 3, ms: 1800, rise: 24 } as const;

interface Shot {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
}

interface Pulse {
  x: number;
  y: number;
  color: number;
  t: number;
}

/** Bir binanın ekrandaki parçaları. */
interface BuildingSprites {
  readonly range: Phaser.GameObjects.Image;
  readonly ring: Phaser.GameObjects.Image;
  /** Binanın kendi renkli çizimi ve üstünde sahibin rengine boyanan katman (çatı, flama). */
  readonly art: Phaser.GameObjects.Image;
  readonly paint: Phaser.GameObjects.Image;
  readonly pips: Phaser.GameObjects.Image[];
  readonly label: Phaser.GameObjects.BitmapText;
  /** Son çizilen durum; yalnızca değişince güncellenir. */
  key: string;
  units: number;
}

/**
 * Çekirdeği çizer; hiçbir kuralı değiştirmez. Binalar atlastaki iki katmanlı resimler
 * (köy kulübe, kule gözcü kulesi, demirhane atölye); askerler tek Blitter'da ayrı ayrı
 * çizilir ve sahiplerinin demirhane sayısına göre gelişir (köylüden paladine).
 * Graphics kullanılmaz: Phaser 4'te her karede yeniden üçgenlenip pahalı. Çizgiler, halkalar
 * ve noktalar havuzdaki resimlerdir.
 */
export class WorldView {
  private readonly world: World;
  private readonly colors: PlayerColors;
  private readonly lines: SpritePool;
  private readonly dots: SpritePool;
  private readonly fxLines: SpritePool;
  private readonly fxRings: SpritePool;
  private readonly smoke: SpritePool;
  private readonly sprites: BuildingSprites[];
  private readonly blitter: UnitBlitter;
  private readonly bobs: Phaser.GameObjects.Bob[] = [];
  /** Asker kareleri [aşama][yürüme karesi]. */
  private readonly frames: Phaser.Textures.Frame[][];
  /** Oyuncu başına bu karedeki asker aşaması (demirhane sayısı). */
  private readonly tiers: number[];
  /** Son çizilen sıra konumları; o adımda ölen sıraya ateşi çizmek için. */
  private readonly rowPos = new Map<number, { x: number; y: number }>();
  private readonly sample: PathSample = { x: 0, y: 0, dx: 0, dy: 0 };
  private shots: Shot[] = [];
  private pulses: Pulse[] = [];

  constructor(scene: Phaser.Scene, world: World, colors: PlayerColors) {
    this.world = world;
    this.colors = colors;
    const add = scene.add;
    this.lines = new SpritePool(scene, 'pixel', DEPTH.lines);
    this.dots = new SpritePool(scene, 'pip', DEPTH.fx);
    this.fxLines = new SpritePool(scene, 'pixel', DEPTH.fx);
    this.fxRings = new SpritePool(scene, 'ring', DEPTH.fx);
    // Askerler 2 kat çözünürlükte çizilir; Blitter ölçeklenmediği için yarım ölçekli kabın içinde.
    this.blitter = new UnitBlitter(scene, 0, 0, ATLAS);
    add.container(0, 0, [this.blitter]).setScale(ART_SCALE).setDepth(DEPTH.units);
    this.frames = UNIT_FRAMES.map((tier) => tier.map((name) => scene.textures.getFrame(ATLAS, name)));
    this.tiers = world.players.map(() => 0);
    this.sprites = world.buildings.map((b) => ({
      range: add.image(b.x, b.y, ATLAS, 'range').setDepth(DEPTH.ranges).setAlpha(0.35),
      ring: add.image(b.x, b.y, ATLAS, 'ring').setScale(ART_SCALE).setDepth(DEPTH.bodies),
      art: add.image(b.x, b.y, ATLAS, buildingFrame(b.type, 'art')).setScale(ART_SCALE).setDepth(DEPTH.bodies),
      paint: add.image(b.x, b.y, ATLAS, buildingFrame(b.type, 'paint')).setScale(ART_SCALE).setDepth(DEPTH.bodies),
      pips: Array.from({ length: MAX_PIPS }, () => add.image(b.x, b.y, ATLAS, 'pip').setScale(ART_SCALE).setDepth(DEPTH.bodies)),
      label: add
        .bitmapText(b.x, b.y, DIGIT_FONT, '', DIGIT_SIZE)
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
      if (e.kind === 'shot') {
        const t = this.world.buildings[e.tower];
        const row = this.world.rows.find((r) => r.id === e.row);
        const pos = row ? this.world.rowPosition(row) : this.rowPos.get(e.row);
        if (pos) this.shots.push({ x1: t.x, y1: t.y - 14, x2: pos.x, y2: pos.y, t: now });
      } else if (e.kind === 'capture') {
        const b = this.world.buildings[e.building];
        this.pulses.push({ x: b.x, y: b.y, color: this.colors.of(e.to), t: now });
      }
    }
  }

  /** `alpha`: son adımdan bu yana geçen adım kesri (0..1), yürüyüşü yumuşatır. */
  draw(alpha: number, now: number, sel: SelectionState): void {
    for (const b of this.world.buildings) this.updateBuilding(b, sel);
    this.drawLines(sel);
    this.drawUnits(alpha, now);
    this.drawFx(now);
  }

  private updateBuilding(b: Building, sel: SelectionState): void {
    const s = this.sprites[b.id];
    const selected = sel.sources.has(b.id);
    const hovered = sel.pointer !== null && sel.hover === b.id;
    s.ring.setVisible(selected || hovered).setTint(hovered && !selected ? COLOR.sun : COLOR.white);

    // Sahip, tür ya da seviye değişince şekli güncelle.
    const key = `${b.owner}:${b.type}:${b.level}`;
    if (key !== s.key) {
      s.key = key;
      const color = this.colors.of(b.owner);
      const o = buildingOrigin(b.type);
      s.art.setFrame(buildingFrame(b.type, 'art')).setOrigin(o.x, o.y);
      s.paint.setFrame(buildingFrame(b.type, 'paint')).setOrigin(o.x, o.y).setTint(color);
      s.label.y = b.y + LABEL_Y[b.type];
      const isTower = b.type === 'tower';
      s.range.setVisible(isTower).setTint(color);
      if (isTower) s.range.setScale(this.world.rules.tower.levels[b.level - 1].range / SHAPE.range);
      const pips = b.type === 'forge' ? 0 : b.level; // demirhanenin seviyesi yok
      const y = b.y + PIP_Y[b.type];
      s.pips.forEach((p, i) => p.setVisible(i < pips).setPosition(b.x + (i - (pips - 1) / 2) * 9, y));
    }
    const n = Math.floor(b.units); // K2.2: ekranda aşağı yuvarlanır
    if (n !== s.units) {
      s.units = n;
      s.label.setText(String(n));
    }
  }

  /** Sürükleme çizgileri ve yükseltme/dönüşüm ilerlemesi (binanın çevresinde dolan noktalar). */
  private drawLines(sel: SelectionState): void {
    this.lines.begin();
    if (sel.pointer && sel.sources.size > 0) {
      const target = sel.hover !== null ? this.world.buildings[sel.hover] : null;
      const tx = target ? target.x : sel.pointer.x;
      const ty = target ? target.y : sel.pointer.y;
      const r = this.world.rules.radius;
      for (const id of sel.sources) {
        if (id === sel.hover) continue;
        const s = this.world.buildings[id];
        // Ok: kaynağın kenarından hedefin kenarına (hedef yoksa parmağa), ucunda ok başı.
        this.arrow(s.x, s.y, tx, ty, r + 4, target ? r + 10 : 0);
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
      for (let i = 0; i < shown; i++) {
        const a = -Math.PI / 2 + (Math.PI * 2 * i) / PROGRESS_DOTS;
        this.dots
          .next()
          .setPosition(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r)
          .setScale(ART_SCALE * 0.8)
          .setTint(color);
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
    this.rowPos.clear();
    for (let p = 1; p < this.tiers.length; p++) this.tiers[p] = tierFor(this.world.forgeCount(p));
    let used = 0;
    for (const row of this.world.rows) {
      const { path } = row;
      const d = Math.min(path.length, row.dist + this.world.speedPerTick(row.owner) * alpha);
      const p = this.sample;
      samplePath(path, d, row.seg, p);
      const cx = p.x;
      const cy = p.y;
      this.rowPos.set(row.id, { x: cx, y: cy });
      const px = -p.dy;
      const py = p.dx;
      const tint = this.colors.of(row.owner);
      const frames = this.frames[this.tiers[row.owner]];
      const flip = p.dx < 0;
      // Çevrilen karede ayaklar öbür yana düşer; ayak hep yolun üstünde kalsın.
      const footX = (flip ? WARRIOR.w - WARRIOR.footX : WARRIOR.footX) * HD;
      // Bölünmüş sıranın parçası, bütün sıradaki yerinde durur: binadan önce ve sonra iki
      // parça yan yana tek sıra gibi görünür (K5.5).
      const first = row.slots > 0 ? row.slot - (row.slots - 1) / 2 : -(row.size - 1) / 2;
      for (let k = 0; k < row.size; k++) {
        const off = (first + k) * LANE;
        if (used === this.bobs.length) this.bobs.push(this.blitter.create(0, 0, frames[0]));
        const bob = this.bobs[used++];
        bob.x = (cx + px * off) * HD - footX;
        bob.y = (cy + py * off + 1 - WARRIOR.footY) * HD;
        bob.tint = tint;
        bob.flipX = flip;
        bob.setFrame(frames[Math.trunc(now * WALK_RATE + k * 0.37 + row.id * 0.61) & 3]);
        list.push(bob);
      }
    }
    list.sort((a, b) => a.y - b.y);
  }

  private drawFx(now: number): void {
    this.fxLines.begin();
    this.shots = this.shots.filter((s) => now - s.t < SHOT_MS);
    for (const s of this.shots) {
      this.fxLines.line(s.x1, s.y1, s.x2, s.y2, 3, COLOR.sun, 1 - (now - s.t) / SHOT_MS);
    }
    this.fxLines.end();

    this.fxRings.begin();
    this.pulses = this.pulses.filter((p) => now - p.t < CAPTURE_MS);
    for (const p of this.pulses) {
      const k = (now - p.t) / CAPTURE_MS;
      const radius = this.world.rules.radius + 6 + 40 * k;
      this.fxRings
        .next()
        .setPosition(p.x, p.y)
        .setScale((ART_SCALE * radius) / SHAPE.ring)
        .setTint(p.color)
        .setAlpha(1 - k);
    }
    this.fxRings.end();

    // Sahipli demirhanelerin bacası tüter.
    this.smoke.begin();
    for (const b of this.world.buildings) {
      if (b.type !== 'forge' || b.owner === 0) continue;
      for (let i = 0; i < SMOKE.puffs; i++) {
        const k = (now / SMOKE.ms + i / SMOKE.puffs + b.id * 0.37) % 1;
        this.smoke
          .next()
          .setPosition(b.x + CHIMNEY.x + Math.sin(k * 5 + b.id) * 2.5 + k * 6, b.y + CHIMNEY.y - k * SMOKE.rise)
          .setScale(ART_SCALE * (0.55 + k * 0.9))
          .setAlpha(0.75 * (1 - k) * Math.min(1, k * 6));
      }
    }
    this.smoke.end();
  }
}
