import * as Phaser from 'phaser';
import { PANEL, ROUND } from '../render/ui-art.ts';
import { ART_SCALE, ATLAS, HD } from './art.ts';
import { DEPTH, VIEW } from './layout.ts';
import { sound } from './sound.ts';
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

type Scalable = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform;

/** Dokunulunca kısa bir basılma: biraz küçülüp asıl ölçeğine (`base`) döner. */
function press(scene: Phaser.Scene, parts: ReadonlyArray<readonly [Scalable, number]>): void {
  sound.play('tap');
  for (const [obj, base] of parts) {
    scene.tweens.killTweensOf(obj);
    obj.setScale(base);
    scene.tweens.add({ targets: obj, scale: base * 0.92, duration: 70, yoyo: true, ease: 'Quad.Out' });
  }
}

/** Yuvarlak düğme: koyu cam (seçili altın), altında gölge, yazı. Tek atlas resmi. */
export class RoundButton {
  private readonly disc: Phaser.GameObjects.Image;
  private readonly text: Phaser.GameObjects.Text;
  private on = false;

  constructor(scene: Phaser.Scene, x: number, y: number, radius: number, label: string, size: number, depth: number, onPress: () => void) {
    const scale = (ART_SCALE * radius) / ROUND.r;
    this.disc = scene.add.image(x, y, ATLAS, 'btn').setScale(scale).setDepth(depth);
    this.text = scene.add.text(x, y, label, textStyle(size)).setOrigin(0.5).setDepth(depth);
    const f = this.disc.frame;
    this.disc
      .setInteractive({
        hitArea: new Phaser.Geom.Circle(f.width / 2, f.height / 2, ROUND.r * HD),
        hitAreaCallback: Phaser.Geom.Circle.Contains,
        useHandCursor: true,
      })
      .on('pointerdown', () => {
        // Hareket bitmeden düğme yok edilebilir (menü kapanır); ölçek hareketi yalnızca görüntü.
        press(scene, [
          [this.disc, scale],
          [this.text, 1],
        ]);
        onPress();
      });
  }

  /** Seçili düğme altın, yazısı koyu. Yazı dokusu yalnızca değişince yeniden çizilir. */
  setOn(on: boolean): this {
    if (on === this.on) return this;
    this.on = on;
    this.disc.setFrame(on ? 'btn-on' : 'btn');
    this.text.setColor(on ? CSS.outline : CSS.text).setStroke(CSS.outline, on ? 0 : 4);
    return this;
  }

  setEnabled(enabled: boolean): this {
    const a = enabled ? 1 : 0.45;
    if (this.disc.alpha !== a) [this.disc, this.text].forEach((o) => o.setAlpha(a));
    return this;
  }

  destroy(): void {
    this.disc.scene?.tweens.killTweensOf([this.disc, this.text]);
    this.disc.destroy();
    this.text.destroy();
  }
}

/**
 * Köşeli düğme: yuvarlak köşeli, gradyanlı, gölgeli (dokuz dilim, rengine boyanır); seçiliyken
 * sarı çerçeve.
 */
export class PanelButton {
  private readonly body: Phaser.GameObjects.NineSlice;
  private readonly ring: Phaser.GameObjects.NineSlice;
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
    const s = PANEL.slice * HD;
    // Dokunun kenar payı (gölge) görünen kutunun dışında kalır.
    const pad = 2 * PANEL.pad;
    const slice = (frame: string) =>
      scene.add
        .nineslice(x, y, ATLAS, frame, (w + pad) * HD, (h + pad) * HD, s, s, s, s)
        .setScale(ART_SCALE)
        .setDepth(depth);
    this.body = slice('panel').setTint(color);
    this.ring = slice('panel-ring').setTint(COLOR.sun).setVisible(false);
    this.text = scene.add.text(x, y - 1, label, textStyle(Math.round(h * 0.4))).setOrigin(0.5).setDepth(depth);
    this.body
      .setInteractive({
        hitArea: new Phaser.Geom.Rectangle(PANEL.pad * HD, PANEL.pad * HD, w * HD, h * HD),
        hitAreaCallback: Phaser.Geom.Rectangle.Contains,
        useHandCursor: true,
      })
      .on('pointerdown', () => {
        press(scene, [
          [this.body, ART_SCALE],
          [this.ring, ART_SCALE],
          [this.text, 1],
        ]);
        onPress();
      });
  }

  setLabel(label: string): this {
    this.text.setText(label);
    return this;
  }

  /** Seçili düğmenin çerçevesi sarı. */
  setOn(on: boolean): this {
    this.ring.setVisible(on);
    return this;
  }

  destroy(): void {
    this.body.scene?.tweens.killTweensOf([this.body, this.ring, this.text]);
    this.body.destroy();
    this.ring.destroy();
    this.text.destroy();
  }
}

/** Yarı saydam koyu, yuvarlak köşeli zemin (dokuz dilim); köşeleri düğmelerinkinden küçük. */
export class Backing {
  private static readonly K = 0.45;
  readonly image: Phaser.GameObjects.NineSlice;
  private readonly alpha: number;

  constructor(scene: Phaser.Scene, depth: number, color = 0x161a22, alpha = 0.62) {
    this.alpha = alpha;
    const s = PANEL.slice * HD;
    this.image = scene.add
      .nineslice(0, 0, ATLAS, 'panel', s * 2, s * 2, s, s, s, s)
      .setScale(ART_SCALE * Backing.K)
      .setTint(color)
      .setAlpha(alpha)
      .setDepth(depth);
  }

  /** Görünen kutuyu (x, y, w, h) dünya biriminde yerleştirir (sol üst köşe). */
  place(x: number, y: number, w: number, h: number): this {
    const k = ART_SCALE * Backing.K;
    const pad = PANEL.pad * HD * 2;
    this.image.setSize(w / k + pad, h / k + pad).setPosition(x + w / 2, y + h / 2);
    return this;
  }

  /** Yazının çevresine `padX`, `padY` payla oturur. */
  fit(text: Phaser.GameObjects.Text, padX = 10, padY = 4): this {
    const b = text.getBounds();
    return this.place(b.x - padX, b.y - padY, b.width + 2 * padX, b.height + 2 * padY);
  }

  setVisible(v: boolean): this {
    this.image.setVisible(v);
    return this;
  }

  /** Saydamlığı kurulurken verilenle çarpar (1 = ilk hâli). */
  setAlpha(k: number): this {
    this.image.setAlpha(this.alpha * k);
    return this;
  }

  destroy(): void {
    this.image.destroy();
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
