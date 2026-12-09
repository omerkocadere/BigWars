import * as Phaser from 'phaser';

/**
 * Askerleri tek oyun nesnesinde çizen Blitter. Her asker hafif bir Bob'dur.
 * Çizim sırası (arkadan öne) ve görünürlük `drawList` ile dışarıdan verilir;
 * böylece Phaser'ın görüntü listesini her karede sıralaması ve süzmesi gerekmez.
 */
export class UnitBlitter extends Phaser.GameObjects.Blitter {
  readonly drawList: Phaser.GameObjects.Bob[] = [];

  override getRenderList(): Phaser.GameObjects.Bob[] {
    return this.drawList;
  }
}
