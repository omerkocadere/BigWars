# BigWars

> A mobile real-time strategy game about capturing buildings and commanding armies. Built with **Phaser 4**, **TypeScript** and **Capacitor** (Android).

![Phaser 4](https://img.shields.io/badge/Phaser-4-8A2BE2)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-9-119EFF?logo=capacitor&logoColor=white)
![Tests](https://img.shields.io/badge/tests-151%20passing-brightgreen)

Each player starts with a few buildings. Send soldiers from your buildings to capture neutral and enemy ones. You win when your opponent has no buildings and no soldiers left on the road. A match takes 3 to 5 minutes and is played with one finger on a phone: drag from your building to a target to send an army.

![Main menu: match type, map and difficulty](docs/screenshots/menu.png)

![A match in progress: soldiers marching between villages, towers and barracks](docs/screenshots/match.png)

![The short, skippable tutorial](docs/screenshots/how-to-play.png)

The game interface is in Turkish. The design documents in `docs/` are also in Turkish.

## Features

- **Three building types:** villages produce soldiers, towers shoot at enemies in range, barracks raise attack and defence.
- **Upgrades and conversions** paid with soldiers, a global population cap and a morale system that gives the losing side a way back.
- **Match types:** 1v1, 3 players, 4 players and 2v2, against bots with three difficulty levels.
- **Maps as data:** 12 JSON maps for the different match sizes.
- **Touch controls:** drag to send soldiers, two-finger tap to choose the share of soldiers (25 / 50 / 75 / 100 %), double tap to upgrade.
- **Online play:** a WebSocket room server (`src/server`) and a network client.
- **Performance:** a stress test with 2,000 soldiers on screen, run on a real phone (`docs/performans-kapisi.md`).

## Engineering highlights

- **Simulation first, graphics second.** The rules live in a pure TypeScript core (`src/core`) that knows nothing about the screen. Phaser only draws the core's state.
- **Deterministic, fixed-step simulation.** 20 ticks per second, only basic arithmetic and square roots (no `sin`, `cos` or `pow`), seeded randomness. The same map and the same commands always give the same result on every device. This makes bot-vs-bot balance testing, replays and online play possible.
- **One command type for everyone.** The player, the bots and the network all send the same commands.
- **All numbers in one file.** Building tables, morale and speeds live in `src/core/balance.json`, so balancing needs no code change.
- **Balance measured, not guessed.** A tool (`npm run botmatch`) plays bots against each other thousands of times to find unfair maps.
- **Tests:** 151 tests (Vitest) for the combat rules, path finding, hashing, bots, maps, the network protocol and the online server.

## Tech stack

| Layer | Technology |
| --- | --- |
| Game engine | Phaser 4 |
| Language | TypeScript |
| Build | Vite |
| Mobile | Capacitor 9 (Android) |
| Online | Node.js WebSocket server |
| Testing | Vitest |

## Project structure

```text
src/core      deterministic game rules (no graphics)
src/ai        bots
src/content   maps (JSON) and game modes
src/game      Phaser scenes, HUD, controls, sound
src/net       network client and protocol
src/server    online room server
docs/         rules book, MVP plan, engine choice, performance gate
```

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # type check + production build
npm run server     # online room server
```

## Status

Playable prototype. The rules, bots, maps, Android build and online rooms work; more game modes and polish are planned.
