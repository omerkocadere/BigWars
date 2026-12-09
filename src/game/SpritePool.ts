import type * as Phaser from 'phaser';
import { ATLAS } from './art.ts';

/**
 * Her karede değişen sayıda kısa ömürlü resim (çizgi, halka, nokta) için havuz.
 * Nesneler bir kez yaratılır, kareler arasında yeniden kullanılır; çöp üretmez.
 * Kullanım: `begin()`, gerektiği kadar `next()`, sonra `end()` (artanları gizler).
 */
export class SpritePool {
  private readonly scene: Phaser.Scene;
  private readonly frame: string;
  private readonly depth: number;
  private readonly items: Phaser.GameObjects.Image[] = [];
  private used = 0;

  constructor(scene: Phaser.Scene, frame: string, depth: number) {
    this.scene = scene;
    this.frame = frame;
    this.depth = depth;
  }

  begin(): void {
    this.used = 0;
  }

  next(): Phaser.GameObjects.Image {
    if (this.used === this.items.length) {
      this.items.push(this.scene.add.image(0, 0, ATLAS, this.frame).setDepth(this.depth));
    }
    return this.items[this.used++].setVisible(true).setAlpha(1);
  }

  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].setVisible(false);
  }

  /** (x1, y1)'den (x2, y2)'ye `width` kalınlığında düz çizgi (ince beyaz dokudan). */
  line(x1: number, y1: number, x2: number, y2: number, width: number, color: number, alpha: number): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    this.next()
      .setOrigin(0, 0.5)
      .setPosition(x1, y1)
      .setRotation(Math.atan2(dy, dx))
      .setDisplaySize(Math.sqrt(dx * dx + dy * dy), width)
      .setTint(color)
      .setAlpha(alpha);
  }
}
