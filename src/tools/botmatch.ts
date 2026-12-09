/// <reference types="node" />
/**
 * Bot-bot maç aracı. Ekransız maçlar oynatır ve sonuçları yazar.
 *
 *   npm run botmatch -- --matches 1000
 *   npm run botmatch -- --matches 1000 --same      (belirlenimcilik denetimi)
 *
 * Seçenekler için: npm run botmatch -- --help
 */
import { parseArgs } from 'node:util';
import { runMatch, type MatchResult } from '../ai/match.ts';
import { isPresetName, PRESETS, simpleBot, type PresetName } from '../ai/SimpleBot.ts';
import { MAPS } from '../content/maps/index.ts';

const HELP = `Kullanım: npm run botmatch -- [seçenekler]

  --matches <n>      maç sayısı (100)
  --map <ad>         harita: ${Object.keys(MAPS).join(', ')} (duel-01)
  --bots <a,b>       botlar: ${Object.keys(PRESETS).join(', ')} (saldirgan,ekonomist)
  --seed <n>         ilk tohum; her maç bir artırır (1)
  --max-seconds <n>  oyun süresi sınırı, sn (600)
  --think <n>        botların kaç adımda bir düşündüğü (10)
  --same             her maç aynı tohum ve aynı taraflarla: sonuçların hepsi aynı olmalı
  -h, --help         bu yardım`;

const { values } = parseArgs({
  options: {
    matches: { type: 'string', default: '100' },
    map: { type: 'string', default: 'duel-01' },
    bots: { type: 'string', default: 'saldirgan,ekonomist' },
    seed: { type: 'string', default: '1' },
    'max-seconds': { type: 'string', default: '600' },
    think: { type: 'string', default: '10' },
    same: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

function fail(message: string): never {
  console.error(`Hata: ${message}\n\n${HELP}`);
  process.exit(1);
}

function int(name: string, value: string, min: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) fail(`--${name} en az ${min} olan bir tam sayı olmalı`);
  return n;
}

if (values.help) {
  console.log(HELP);
  process.exit(0);
}

const matches = int('matches', values.matches, 1);
const seed = int('seed', values.seed, 0);
const maxSeconds = int('max-seconds', values['max-seconds'], 1);
const thinkEvery = int('think', values.think, 1);
const map = MAPS[values.map] ?? fail(`bilinmeyen harita "${values.map}"`);
const names = values.bots.split(',').map((s) => s.trim());
if (names.length !== map.players) fail(`"${map.name}" ${map.players} oyunculu; ${names.length} bot verildi`);
const presets: PresetName[] = names.map((n) => (isPresetName(n) ? n : fail(`bilinmeyen bot "${n}"`)));

// ---------------------------------------------------------------- maçlar

interface Played {
  /** Oyuncu sırasıyla bot indeksleri (indeks 0 → 1. oyuncu). */
  readonly seats: number[];
  readonly result: MatchResult;
}

const played: Played[] = [];
const started = performance.now();
for (let i = 0; i < matches; i++) {
  // Taraflar her maçta döner; --same'de hep aynı.
  const shift = values.same ? 0 : i % presets.length;
  const seats = presets.map((_, k) => (k + shift) % presets.length);
  const result = runMatch({
    map,
    bots: seats.map((b) => simpleBot(PRESETS[presets[b]])),
    seed: values.same ? seed : seed + i,
    maxSeconds,
    thinkEvery,
  });
  played.push({ seats, result });
}
const elapsedMs = performance.now() - started;

// ---------------------------------------------------------------- rapor

const pct = (n: number) => `%${((100 * n) / matches).toFixed(1)}`;
const clock = (ticks: number) => {
  const s = Math.round(ticks / 20);
  return `${Math.floor(s / 60)} dk ${String(s % 60).padStart(2, '0')} sn`;
};
const totalTicks = played.reduce((s, p) => s + p.result.ticks, 0);
const rejected = played.reduce((s, p) => s + p.result.rejected, 0);

console.log(`BigWars bot maçı: ${map.name}, ${matches} maç, tohum ${seed}${values.same ? ' (hepsi aynı)' : ''}`);
console.log('');
presets.forEach((name, b) => {
  const won = played.filter((p) => p.result.winner !== null && p.seats[p.result.winner - 1] === b);
  const bySeat = presets.map((_, seat) => won.filter((p) => p.seats[seat] === b && p.result.winner === seat + 1).length);
  const seatText = bySeat.map((n, seat) => `${seat + 1}. oyuncuyken ${n}`).join(', ');
  console.log(`  ${name.padEnd(10)} ${String(won.length).padStart(5)} galibiyet (${pct(won.length)}); ${seatText}`);
});
const draws = played.filter((p) => p.result.winner === null).length;
const timeouts = played.filter((p) => p.result.reason === 'time').length;
console.log(`  ${'berabere'.padEnd(10)} ${String(draws).padStart(5)}`);
console.log('');
console.log(`  Süresi dolan maç:     ${timeouts} (${pct(timeouts)}); sınır ${clock(maxSeconds * 20)}`);
console.log(`  Ortalama maç süresi:  ${clock(totalTicks / matches)} (${Math.round(totalTicks / matches)} adım)`);
console.log(`  Reddedilen komut:     ${rejected}`);
console.log(
  `  Hesaplama:            ${(elapsedMs / 1000).toFixed(2)} sn; maç başına ${(elapsedMs / matches).toFixed(1)} ms;` +
    ` saniyede ${Math.round(totalTicks / (elapsedMs / 1000)).toLocaleString('tr-TR')} adım`,
);

if (values.same) {
  const distinct = new Set(played.map((p) => `${p.result.hash}:${p.result.winner}:${p.result.ticks}`));
  const ok = distinct.size === 1;
  console.log('');
  console.log(`  Belirlenimcilik:      ${matches} maçta ${distinct.size} farklı sonuç ${ok ? '✓' : '✗ HATA'}`);
  if (!ok) process.exitCode = 1;
}
if (rejected > 0) process.exitCode = 1;
