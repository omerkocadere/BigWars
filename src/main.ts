import './style.css';
import * as Phaser from 'phaser';
import { BenchScene } from './bench/BenchScene.ts';
import { buildSuite } from './bench/params.ts';

// Faz 0: şimdilik yalnızca performans testi açılır. Oyun sahneleri Faz 1-2'de eklenecek.
const suite = buildSuite(location.search);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  backgroundColor: '#2f4a33',
  width: 1280,
  height: 720,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    powerPreference: 'high-performance',
  },
  scene: new BenchScene(suite),
});
