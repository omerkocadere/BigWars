import './style.css';
import * as Phaser from 'phaser';
import { BenchScene } from './bench/BenchScene.ts';
import { buildSuite } from './bench/params.ts';
import { initAudio } from './game/audio.ts';
import { loadBaked } from './game/baked.ts';
import { readGameConfig } from './game/config.ts';
import { GameScene } from './game/GameScene.ts';
import { MenuScene } from './game/MenuScene.ts';
import { OnlineScene } from './game/OnlineScene.ts';
import { COLOR } from './game/palette.ts';

// Varsayılan: ana menü. ?play ya da ?demo maçı hemen açar; ?bench Faz 0 performans testidir.
const search = location.search;
const config = readGameConfig(search);
const menu = new MenuScene(config);
const game = new GameScene(config);
const online = new OnlineScene();
const scene = new URLSearchParams(search).has('bench')
  ? new BenchScene(buildSuite(search))
  : config.skipMenu
    ? [game, menu, online]
    : new URLSearchParams(search).has('online')
      ? [online, menu, game]
      : [menu, game, online];

initAudio();

// Pişirilmiş bina ve asker resimleri atlas kurulmadan önce yüklenmiş olmalı.
await loadBaked();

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
  // Ses Phaser'dan değil, kendi Web Audio motorumuzdan (game/sound.ts): ikinci bir bağlam açılmasın.
  audio: { noAudio: true },
  // İki parmak (tut + hedefe dokun) ve aynı anda yüzde düğmesi için en az üç dokunuş.
  input: {
    activePointers: 3,
  },
  scene,
});
