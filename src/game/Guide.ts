import type * as Phaser from 'phaser';
import type { BuildingType } from '../core/types.ts';
import { TIER_NAMES } from '../render/medieval.ts';
import { ART_SCALE } from './art.ts';
import { addBuildingArt } from './ground.ts';
import { VIEW } from './layout.ts';
import { COLOR, CSS } from './palette.ts';
import { Overlay, textStyle } from './ui.ts';

/** Kısa kılavuz: binalar, moral, çarpanlar ve kontroller. Kurallar: docs/kurallar.md */
const BLOCKS: ReadonlyArray<{ art: BuildingType | 'sun'; title: string; body: string }> = [
  {
    art: 'village',
    title: 'Köy',
    body: 'Asker üretir. Yükselttikçe daha hızlı üretir ve daha çok asker alır.',
  },
  {
    art: 'tower',
    title: 'Kule',
    body: 'Asker üretmez. Menziline giren düşman askerlerini tek tek vurur ve zor düşer. Yükseltince menzili ve atış hızı artar.',
  },
  {
    art: 'forge',
    title: 'Demirhane',
    body: `Saldırını ve savunmanı artırır (en çok 4 sayılır). Her demirhanede askerlerin gelişir: ${TIER_NAMES.join(' → ')}.`,
  },
  {
    art: 'sun',
    title: 'Moral (güneşler)',
    body: 'Düşman öldürüp bina aldıkça güneş dolar. Her güneş saldırı, savunma ve hızı artırır. Asker kaybetmek ve uzun süre hiçbir şey yapmamak puan düşürür.',
  },
];

const STATS =
  'Her oyuncunun köşesinde moral güneşleri, asker aşaması ve saldırı, savunma, hız yüzdeleri yazar. ' +
  'Saldırın yüksekse binalar daha az askerle düşer; savunman yüksekse binaların zor düşer.';

const CONTROLS = [
  '• Sürükle: kendi binandan hedefe asker gönder. Yolda üstünden geçtiğin kendi binaların da katılır.',
  '• İki parmak: bir parmakla binanı tut, diğeriyle hedefe dokun. Sağdaki yüzdeler kaç asker gideceğidir.',
  '• Kendi binana iki kez dokun: hemen yükselt. Bir kez dokun: yükselt ya da dönüştür menüsü. Basılı tut: bilgi.',
].join('\n');

const COL = [70, 660] as const;
const ROW = [128, 252] as const;
const WRAP = 500;

/** Kılavuzu açar; düğmeye basınca kapanır ve `onClose` çağrılır. */
export function showGuide(scene: Phaser.Scene, buttonLabel: string, onClose: () => void): Overlay {
  const o = new Overlay(scene, 0.95);
  const body = (size: number, width: number): Phaser.Types.GameObjects.Text.TextStyle => ({
    ...textStyle(size, '#e4e6ee'),
    align: 'left',
    strokeThickness: 0,
    fontStyle: 'normal',
    lineSpacing: 4,
    wordWrap: { width },
  });

  o.text(VIEW.w / 2, 46, 'Nasıl oynanır', textStyle(40, '#ffd23f'));
  o.text(
    VIEW.w / 2,
    94,
    'Binalara asker gönderip ele geçir. Rakibin hiç binası ve yolda askeri kalmayınca kazanırsın.',
    body(19, 1100),
  ).setColor(CSS.dim);

  BLOCKS.forEach((b, i) => {
    const x = COL[i % 2];
    const y = ROW[Math.floor(i / 2)];
    if (b.art === 'sun') o.image(x + 28, y + 30, 'disc').setScale(ART_SCALE * 0.8).setTint(COLOR.sun);
    else for (const img of addBuildingArt(scene, b.art, x + 28, y + 34, COLOR.you, 0.85)) o.adopt(img);
    o.text(x + 72, y, b.title, { ...textStyle(24), align: 'left' }).setOrigin(0);
    o.text(x + 72, y + 34, b.body, body(19, WRAP)).setOrigin(0);
  });

  o.text(COL[0], 382, 'Savunma · Saldırı · Hız', { ...textStyle(24), align: 'left' }).setOrigin(0);
  o.text(COL[0], 416, STATS, body(19, 1140)).setOrigin(0);
  o.text(COL[0], 482, 'Kontroller', { ...textStyle(24), align: 'left' }).setOrigin(0);
  o.text(COL[0], 516, CONTROLS, body(19, 1140)).setOrigin(0);

  o.button(VIEW.w / 2, 664, 300, 60, buttonLabel, COLOR.you, () => {
    o.destroy();
    onClose();
  });
  return o;
}
