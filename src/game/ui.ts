import * as Phaser from 'phaser';
import { ART_SCALE, ATLAS, SHAPE } from './art.ts';
import { DEPTH, VIEW } from './layout.ts';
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
      .image(x, y, ATLAS, 'disc')
      .setScale((ART_SCALE * radius) / SHAPE.disc)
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

/** Dikdörtgen düğme: beyaz çerçeve, renkli zemin, yazı. Atlastaki tek pikselden yapılır. */
export class PanelButton {
  private readonly frame: Phaser.GameObjects.Image;
  private readonly fill: Phaser.GameObjects.Image;
  private readonly text: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    color: number,
    depth: number,
    onPress: () => void,
  ) {
    this.frame = scene.add.image(x, y, ATLAS, 'pixel').setDisplaySize(w + 8, h + 8).setDepth(depth);
    this.fill = scene.add.image(x, y, ATLAS, 'pixel').setDisplaySize(w, h).setTint(color).setDepth(depth);
    this.text = scene.add.text(x, y, label, textStyle(Math.round(h * 0.4))).setOrigin(0.5).setDepth(depth);
    this.frame.setInteractive({ useHandCursor: true }).on('pointerdown', onPress);
  }

  /** Seçili düğmenin çerçevesi sarı. */
  setOn(on: boolean): this {
    this.frame.setTint(on ? COLOR.sun : COLOR.white);
    return this;
  }

  destroy(): void {
    this.frame.destroy();
    this.fill.destroy();
    this.text.destroy();
  }
}

/**
 * Ekranı karartıp altındaki her şeye dokunmayı kesen panel. Üstüne yazı, resim ve düğme
 * eklenir; `destroy()` hepsini kaldırır.
 */
export class Overlay {
  private readonly scene: Phaser.Scene;
  private readonly parts: Array<{ destroy(): void }> = [];

  constructor(scene: Phaser.Scene, shade = 0.65) {
    this.scene = scene;
    const shadeImage = scene.add
      .image(0, 0, ATLAS, 'pixel')
      .setOrigin(0)
      .setDisplaySize(VIEW.w, VIEW.h)
      .setTint(0x000000)
      .setAlpha(shade)
      .setDepth(DEPTH.modal)
      .setInteractive();
    this.parts.push(shadeImage);
  }

  text(x: number, y: number, s: string, style: Phaser.Types.GameObjects.Text.TextStyle): Phaser.GameObjects.Text {
    const t = this.scene.add.text(x, y, s, style).setOrigin(0.5).setDepth(DEPTH.modal + 1);
    this.parts.push(t);
    return t;
  }

  image(x: number, y: number, frame: string): Phaser.GameObjects.Image {
    const img = this.scene.add.image(x, y, ATLAS, frame).setDepth(DEPTH.modal + 1);
    this.parts.push(img);
    return img;
  }

  /** Başka yerde yaratılmış nesneyi panele katar: panelle birlikte görünür ve yok olur. */
  adopt<T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth>(obj: T): T {
    obj.setDepth(DEPTH.modal + 1);
    this.parts.push(obj);
    return obj;
  }

  button(x: number, y: number, w: number, h: number, label: string, color: number, onPress: () => void): PanelButton {
    const b = new PanelButton(this.scene, x, y, w, h, label, color, DEPTH.modal + 1, onPress);
    this.parts.push(b);
    return b;
  }

  destroy(): void {
    for (const p of this.parts) p.destroy();
    this.parts.length = 0;
  }
}
