import type * as Phaser from 'phaser';

/** Oyun 1280×720 birimlik dünyada geçer; ekran ve arayüz bu ölçüyle yerleşir. */
export const VIEW = { w: 1280, h: 720 } as const;

/** Telefonda net görünsün diye her şey 1.5 kat çözünürlükte çizilir. */
export const RENDER_SCALE = 1.5;

export const DEPTH = {
  ground: 0,
  ranges: 1,
  lines: 2,
  // Askerler binaların arkasında: kapıya (binanın ortasına) yürüyen sıra binanın çiziminin
  // arkasında kaybolur, yani içeri girer; çıkan sıra binanın arkasından belirir.
  units: 3,
  bodies: 4,
  labels: 5,
  fx: 6,
  hud: 10,
  overlay: 20,
  /** Duraklatma, kılavuz ve maç sonu panelleri: altındaki her şeyi örter. */
  modal: 30,
} as const;

/** Sahneyi 1280×720 birimlik görünüme ayarlar (çizim RENDER_SCALE katında). */
export function fitView(scene: Phaser.Scene): void {
  scene.scale.setGameSize(VIEW.w * RENDER_SCALE, VIEW.h * RENDER_SCALE);
  scene.cameras.main.setZoom(RENDER_SCALE).centerOn(VIEW.w / 2, VIEW.h / 2);
}
