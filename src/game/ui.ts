import * as Phaser from 'phaser';
import { ART_SCALE, ATLAS, SHAPE } from './art.ts';
import { COLOR, CSS } from './palette.ts';

export function textStyle(size: number, color: string = CSS.text): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: 'system-ui, sans-serif',
    fontSize: `${size}px`,
    fontStyle: 'bold',
    color,
    stroke: CSS.outline,
    strokeThickness: Math.max(3, Math.round(size / 5)),
    align: 'center',
    resolution: 2,
  };
}

/** Atlastaki daireden yapılmış yuvarlak düğme: koyu zemin, beyaz halka, yazı. */
export class RoundButton {
  private readonly disc: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Image;
  private readonly text: Phaser.GameObjects.Text;
  private on = false;

  constructor(scene: Phaser.Scene, x: number, y: number, radius: number, label: string, size: number, depth: number, onPress: () => void) {
    this.disc = scene.add
      .image(x, y, ATLAS, 'village')
      .setScale((ART_SCALE * radius) / SHAPE.village)
      .setTint(COLOR.panel)
      .setDepth(depth);
    this.ring = scene.add
      .image(x, y, ATLAS, 'ring')
      .setScale((ART_SCALE * radius) / SHAPE.ring)
      .setDepth(depth);
    this.text = scene.add.text(x, y, label, textStyle(size)).setOrigin(0.5).setDepth(depth);
    const f = this.disc.frame;
    this.disc
      .setInteractive({ hitArea: new Phaser.Geom.Circle(f.width / 2, f.height / 2, f.width / 2), hitAreaCallback: Phaser.Geom.Circle.Contains, useHandCursor: true })
      .on('pointerdown', onPress);
  }

  /** Seçili düğme beyaz zemin, koyu yazı. Yazı dokusu yalnızca değişince yeniden çizilir. */
  setOn(on: boolean): this {
    if (on === this.on) return this;
    this.on = on;
    this.disc.setTint(on ? COLOR.white : COLOR.panel);
    this.text.setColor(on ? CSS.outline : CSS.text).setStroke(CSS.outline, on ? 0 : 4);
    return this;
  }

  setEnabled(enabled: boolean): this {
    const a = enabled ? 1 : 0.45;
    if (this.disc.alpha !== a) [this.disc, this.ring, this.text].forEach((o) => o.setAlpha(a));
    return this;
  }

  destroy(): void {
    this.disc.destroy();
    this.ring.destroy();
    this.text.destroy();
  }
}
