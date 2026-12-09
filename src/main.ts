import './style.css';
import * as Phaser from 'phaser';
import { BenchScene } from './bench/BenchScene.ts';
import { buildSuite } from './bench/params.ts';
import { readGameConfig } from './game/config.ts';
import { GameScene } from './game/GameScene.ts';
import { COLOR } from './game/palette.ts';

// Varsayılan: maç. ?bench ile Faz 0 performans testi açılır.
const search = location.search;
const scene = new URLSearchParams(search).has('bench')
  ? new BenchScene(buildSuite(search))
  : new GameScene(readGameConfig(search));

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  backgroundColor: COLOR.ground,
  width: 1280,
  height: 720,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    powerPreference: 'high-performance',
  },
  scene,
});
