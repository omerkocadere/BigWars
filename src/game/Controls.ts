import type * as Phaser from 'phaser';
import type { PlayerId } from '../core/types.ts';
import type { Building, World } from '../core/world.ts';
import type { SelectionState } from './WorldView.ts';

/** Kontrollerin oyuna ilettiği istekler. */
export interface ControlHandlers {
  /** Sürükleyip bırakma: kaynaklardan hedefe gönder. */
  send(from: number[], to: number): void;
  /** Kendi binana kısa dokunuş: bina menüsü. */
  tapOwn(building: number): void;
  /** Basılı tutma ya da başkasının binasına dokunuş: bilgi; null kapatır. */
  inspect(building: number | null): void;
  /** Boş yere dokunuş: açık menüleri kapat. */
  tapEmpty(): void;
}

/** Bina dokunma yarıçapı (oyun birimi). Bina 25 birim; parmak için geniş tutulur. */
const HIT_RADIUS = 48;
/** Sürüklerken üstünden geçilen kendi binan bu yakınlıkta seçilir. */
const PASS_RADIUS = 38;
/** Bu kadar kayan dokunuş artık sürüklemedir. */
const DRAG_SLOP = 14;
const HOLD_MS = 450;

/**
 * Tek parmak kontrolleri (MVP planı §2.3):
 * - Kendi binandan sürükle, hedefte bırak: seçili yüzde yola çıkar.
 * - Sürüklerken üstünden geçtiğin kendi binaların da kaynak olur (çoklu seçim).
 * - Kısa dokunuş: kendi binanda menü; başka binada bilgi.
 * - Basılı tut: bilgi.
 */
export class Controls implements SelectionState {
  readonly sources = new Set<number>();
  hover: number | null = null;
  pointer: { x: number; y: number } | null = null;

  private readonly world: World;
  private readonly you: PlayerId;
  private readonly handlers: ControlHandlers;
  private readonly scene: Phaser.Scene;
  private active = false;
  private start: Building | null = null;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private moved = false;
  private held = false;
  private holdTimer: Phaser.Time.TimerEvent | null = null;

  constructor(scene: Phaser.Scene, world: World, you: PlayerId, handlers: ControlHandlers) {
    this.scene = scene;
    this.world = world;
    this.you = you;
    this.handlers = handlers;
    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('gameout', this.cancel, this);
  }

  /** Maç bitince ya da sahne kapanınca yarım kalan hareketi bırakır. */
  cancel(): void {
    if (this.held) this.handlers.inspect(null);
    this.reset();
  }

  private onDown(p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    if (over.length > 0 || this.world.over) return; // arayüz düğmesine basıldı
    this.reset();
    this.active = true;
    this.start = this.buildingAt(p.worldX, p.worldY);
    this.startX = this.lastX = p.worldX;
    this.startY = this.lastY = p.worldY;
    if (this.start && this.start.owner === this.you) this.sources.add(this.start.id);
    if (this.start) {
      const id = this.start.id;
      this.holdTimer = this.scene.time.delayedCall(HOLD_MS, () => {
        if (!this.active || this.moved) return;
        this.held = true;
        this.sources.clear();
        this.handlers.inspect(id);
      });
    }
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (!this.active || this.held) return;
    const x = p.worldX;
    const y = p.worldY;
    if (!this.moved && (x - this.startX) ** 2 + (y - this.startY) ** 2 > DRAG_SLOP * DRAG_SLOP) {
      this.moved = true;
      this.holdTimer?.remove();
    }
    if (this.moved && this.sources.size > 0) {
      this.pointer = { x, y };
      // Hızlı kaydırmada ara noktalar kaçmasın diye son konumdan bu konuma kadar bakılır.
      for (const b of this.world.buildings) {
        if (b.owner === this.you && !this.sources.has(b.id) && segmentDist2(b, this.lastX, this.lastY, x, y) <= PASS_RADIUS ** 2) {
          this.sources.add(b.id);
        }
      }
      this.hover = this.buildingAt(x, y)?.id ?? null;
    }
    this.lastX = x;
    this.lastY = y;
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (!this.active) return;
    const { held, moved, start } = this;
    const sources = [...this.sources];
    this.holdTimer?.remove();
    if (held) {
      this.handlers.inspect(null);
    } else if (moved) {
      const target = this.buildingAt(p.worldX, p.worldY);
      const from = target ? sources.filter((id) => id !== target.id) : [];
      if (target && from.length > 0) this.handlers.send(from, target.id);
    } else if (start && start.owner === this.you) {
      this.handlers.tapOwn(start.id);
    } else if (start) {
      this.handlers.inspect(start.id);
    } else {
      this.handlers.tapEmpty();
    }
    this.reset();
  }

  private reset(): void {
    this.holdTimer?.remove();
    this.holdTimer = null;
    this.active = false;
    this.moved = false;
    this.held = false;
    this.start = null;
    this.sources.clear();
    this.hover = null;
    this.pointer = null;
  }

  private buildingAt(x: number, y: number): Building | null {
    let best: Building | null = null;
    let bestD2 = HIT_RADIUS * HIT_RADIUS;
    for (const b of this.world.buildings) {
      const d2 = (b.x - x) ** 2 + (b.y - y) ** 2;
      if (d2 <= bestD2) {
        bestD2 = d2;
        best = b;
      }
    }
    return best;
  }
}

/** Binanın merkezinin (x1,y1)–(x2,y2) doğru parçasına uzaklığının karesi. */
function segmentDist2(b: Building, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / len2)) : 0;
  return (b.x - (x1 + t * dx)) ** 2 + (b.y - (y1 + t * dy)) ** 2;
}
