/**
 * Ses efektleri ve arka plan müziği, Web Audio ile.
 * - Efektlerin çoğu kayıt: public/sfx (Kenney, CC0). Kayıt yüklenemezse (eski tarayıcı, OGG
 *   çözülemezse) aynı efektin burada üretilen sentez sürümü çalar.
 * - Müzik ve ok sesi çalışma anında üretilir (dosya yok).
 *
 * Kullanım:
 * - İlk dokunuşta (pointerdown) `sound.unlock()`: tarayıcı sesi ancak kullanıcı hareketiyle açar.
 *   Ondan önce gelen efektler düşer; müzik isteği saklanır ve açılınca başlar.
 * - Uygulama gizlenince `sound.suspend()`, görününce `sound.resume()` (pil için).
 *
 * Ses yolu: efekt ve müzik kanalları → ana kazanç → yumuşak sıkıştırıcı → hoparlör.
 */

export type SfxName =
  | 'tap' // arayüz düğmesi: kısa, yumuşak tık
  | 'select' // kendi binanı seçme: hafif tahta vuruşu
  | 'send' // asker gönderme: kısa boru ve hışırtı, kısık
  | 'shot' // kule ok atar: çok kısa yay tınısı (sık çalar)
  | 'hit' // ok askere değer: minik tok ses (sık çalar)
  | 'capture' // sen bina aldın: parlak, sevindirici çan
  | 'lost' // bina kaybettin: pes bir gümleme ve iki minör nota
  | 'enemyCapture' // başkası bina aldı: belli belirsiz, 'capture'dan kısık
  | 'upgradeStart' // yükseltme başladı: balta/çekiç vuruşu
  | 'upgrade' // yükseltme/dönüşüm bitti: yükselen parıltılı arpej
  | 'tier' // askerlerin gelişti (demirhane): kısa kahramanca boru (~1 sn)
  | 'win' // maç kazanıldı: zafer borusu (~2 sn)
  | 'lose' // maç kaybedildi: inen hüzünlü ezgi (~2 sn)
  | 'error'; // komut olmaz: kısa, pes vızıltı

type MusicKind = 'menu' | 'battle';

// ---------------------------------------------------------------------------
// Karışım ve sınırlar

/** Efekt kanalı düzeyi. */
const SFX_LEVEL = 0.8;
/** Müzik kanalı düzeyi: arka planda kalır. */
const MUSIC_LEVEL = 0.22;
const MASTER_LEVEL = 0.9;
/** Aynı anda en çok bu kadar efekt çalar; fazlası düşer, çalan kesilmez. */
const MAX_VOICES = 10;
/** Ok ve vuruş sesleri ancak bundan az efekt çalıyorken başlar: önemli seslere yer kalır. */
const TEXTURE_VOICES = 7;
/** Müzik açılış/kapanış süresi (sn). */
const FADE = 0.5;
/** Müzik zamanlayıcısı bu aralıkla uyanır (ms) ve bu kadar ileriyi planlar (sn). */
const SCHED_MS = 100;
const LOOKAHEAD = 0.3;
/** Efektler bu kadar sonra başlar (sn): ilk örnek kırpılıp çıtlamasın. */
const START_DELAY = 0.01;
/** Üstel sönümün hedefi (üstel geçiş sıfıra inemez). */
const SILENT = 0.0001;
/** Bağlam sürdürülürken (resume bekleniyor) gelen efektler bu süre kabul edilir (ms); sonra düşer. */
const RESUME_GRACE_MS = 500;

// ---------------------------------------------------------------------------
// Küçük yardımcılar

const noop = (): void => {};

/** MIDI nota numarasını frekansa çevirir (69 = La4 = 440 Hz). */
const mtof = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** 1 ± spread arası rastgele çarpan: aynı ses hep birebir aynı çıkmasın. */
const jitter = (spread: number): number => 1 + (Math.random() * 2 - 1) * spread;

/** Tohumlu sözde rastgele üreteç (mulberry32): müzik değişir ama tutarlı kalır. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tarayıcının ses bağlamı sınıfı; yoksa (ya da tarayıcı dışıysa) undefined. */
function audioCtor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

function makeGain(ctx: BaseAudioContext, value: number, dest: AudioNode): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  g.connect(dest);
  return g;
}

/** Değeri bulunduğu yerden hedefe doğrusal kaydırır (çıtlamasız açma/kapama). */
function fadeTo(p: AudioParam, t: number, target: number, dur: number): void {
  p.cancelScheduledValues(t);
  p.setValueAtTime(p.value, t);
  p.linearRampToValueAtTime(target, t + dur);
}

/** Zarf: hızlı yükseliş → bekleme → üstel sönüm. */
function envelope(p: AudioParam, t: number, attack: number, hold: number, decay: number, level: number): void {
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(level, t + attack);
  if (hold > 0) p.setValueAtTime(level, t + attack + hold);
  p.exponentialRampToValueAtTime(SILENT, t + attack + hold + decay);
}

/** Bütün gürültülü sesler için tek, 1 saniyelik beyaz gürültü. */
function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const len = ctx.sampleRate;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

// ---------------------------------------------------------------------------
// Ses yapı taşları

/** Zarflı tek osilatör. Süreler saniye. */
interface ToneSpec {
  /** Başlangıç: efektte sesin başından gecikme, müzikte bağlam saati. */
  at?: number;
  type: OscillatorType;
  freq: number;
  /** Perde kayması: hedef frekans ve süresi (verilmezse notanın tamamı). */
  to?: number;
  glide?: number;
  /** İnce ayar (cent): ikinci osilatörle koro etkisi için. */
  detune?: number;
  attack: number;
  hold?: number;
  decay: number;
  level: number;
  /** Alçak geçiren süzgeç: [başlangıç, bitiş] Hz ve kayma süresi (verilmezse notanın tamamı). */
  lp?: readonly [number, number];
  lpTime?: number;
}

/** Süzgeçten geçen zarflı gürültü. */
interface NoiseSpec {
  at?: number;
  filter: BiquadFilterType;
  /** Süzgeç frekansı; `to` verilirse oraya kayar (hışırtı). */
  freq: number;
  to?: number;
  q?: number;
  attack: number;
  hold?: number;
  decay: number;
  level: number;
}

/** Sesin çalındığı yer: efekt çalımı ya da müzik. */
interface Sink {
  tone(s: ToneSpec): void;
  noise(s: NoiseSpec): void;
}

/** Osilatör → (süzgeç) → zarf → hedef. Bitince düğümler sökülür. */
function playTone(ctx: BaseAudioContext, dest: AudioNode, t: number, s: ToneSpec, onEnd?: () => void): void {
  const hold = s.hold ?? 0;
  const end = t + s.attack + hold + s.decay;
  const osc = ctx.createOscillator();
  osc.type = s.type;
  osc.frequency.setValueAtTime(s.freq, t);
  if (s.to !== undefined) osc.frequency.exponentialRampToValueAtTime(s.to, t + (s.glide ?? end - t));
  if (s.detune !== undefined) osc.detune.value = s.detune;
  const env = ctx.createGain();
  env.gain.value = 0;
  envelope(env.gain, t, s.attack, hold, s.decay, s.level);
  let filter: BiquadFilterNode | null = null;
  if (s.lp) {
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(s.lp[0], t);
    filter.frequency.exponentialRampToValueAtTime(s.lp[1], t + (s.lpTime ?? end - t));
    osc.connect(filter);
    filter.connect(env);
  } else {
    osc.connect(env);
  }
  env.connect(dest);
  osc.onended = () => {
    osc.disconnect();
    filter?.disconnect();
    env.disconnect();
    onEnd?.();
  };
  osc.start(t);
  osc.stop(end + 0.02);
}

/** Ortak gürültü tamponu → süzgeç → zarf → hedef. Her seferinde tamponun başka yerinden başlar. */
function playNoise(
  ctx: BaseAudioContext,
  buf: AudioBuffer,
  dest: AudioNode,
  t: number,
  s: NoiseSpec,
  onEnd?: () => void,
): void {
  const hold = s.hold ?? 0;
  const end = t + s.attack + hold + s.decay;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = s.filter;
  filter.frequency.setValueAtTime(s.freq, t);
  if (s.to !== undefined) filter.frequency.exponentialRampToValueAtTime(s.to, end);
  if (s.q !== undefined) filter.Q.value = s.q;
  const env = ctx.createGain();
  env.gain.value = 0;
  envelope(env.gain, t, s.attack, hold, s.decay, s.level);
  src.connect(filter);
  filter.connect(env);
  env.connect(dest);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    env.disconnect();
    onEnd?.();
  };
  src.start(t, Math.random() * buf.duration * 0.5);
  src.stop(end + 0.02);
}

/** Ud/lavta benzeri koparma: testere dişi dalga, hızla kararan süzgeç, hızlı sönüm. */
function pluck(o: Sink, at: number, freq: number, level: number, decay: number, bright: number): void {
  o.tone({
    at,
    type: 'sawtooth',
    freq,
    attack: 0.004,
    decay,
    level,
    lp: [Math.min(freq * bright, 9000), Math.max(freq * 1.2, 200)],
    lpTime: Math.min(decay, 0.3),
  });
}

/** Çerçeve davul: derin "düm" ya da kenardan kuru "tek". */
function frameDrum(o: Sink, at: number, level: number, rim: boolean): void {
  if (rim) {
    o.noise({ at, filter: 'bandpass', freq: 2300, q: 1.5, attack: 0.001, decay: 0.045, level: level * 0.5 });
    return;
  }
  o.tone({ at, type: 'triangle', freq: 120, to: 58, glide: 0.12, attack: 0.003, decay: 0.3, level });
  o.noise({ at, filter: 'lowpass', freq: 650, attack: 0.002, decay: 0.05, level: level * 0.45 });
}

/** Çan: üçgen dalga ve sekizli üstünde kısa parıltı. */
function chime(o: Sink, at: number, freq: number, decay: number, level = 1): void {
  o.tone({ at, type: 'triangle', freq, attack: 0.003, decay, level: 0.55 * level });
  o.tone({ at, type: 'sine', freq: freq * 2, attack: 0.002, decay: decay * 0.45, level: 0.2 * level });
}

/** Boru: iki hafif akortsuz testere dişi, parlak başlayıp kararan süzgeç. */
function brass(o: Sink, at: number, freq: number, hold: number, decay: number, level = 1): void {
  const base = { at, type: 'sawtooth', freq, attack: 0.025, hold, decay, lp: [2600, 900] } as const;
  o.tone({ ...base, level: 0.42 * level });
  o.tone({ ...base, detune: 9, level: 0.28 * level });
}

/** Yumuşak, kısık nefesli/boru tınısı (hüzünlü sesler için). */
function mellow(o: Sink, at: number, freq: number, hold: number, decay: number): void {
  o.tone({ at, type: 'triangle', freq, attack: 0.03, hold, decay, level: 0.5 });
  o.tone({ at, type: 'sawtooth', freq, attack: 0.03, hold, decay, level: 0.13, lp: [1300, 400] });
}

// ---------------------------------------------------------------------------
// Efektler

interface SfxDef {
  /** İki çalım arası en az süre (ms); daha sık gelen istek düşer. */
  gap: number;
  /** Efektin kendi düzeyi. */
  gain: number;
  /** Ok/vuruş gibi sık arka plan dokusu: ses sınırına daha erken takılır. */
  texture?: boolean;
  build(o: Sink): void;
}

const SFX: Record<SfxName, SfxDef> = {
  upgradeStart: {
    gap: 80,
    gain: 0.4,
    build(o) {
      const k = jitter(0.03);
      o.tone({ type: 'sine', freq: 300 * k, to: 210 * k, glide: 0.04, attack: 0.001, decay: 0.12, level: 0.9 });
      o.noise({ filter: 'bandpass', freq: 1800, q: 1.2, attack: 0.001, decay: 0.03, level: 0.5 });
    },
  },
  tap: {
    gap: 40,
    gain: 0.32,
    build(o) {
      o.tone({ type: 'triangle', freq: 1050 * jitter(0.02), to: 720, glide: 0.05, attack: 0.002, decay: 0.07, level: 0.7 });
      o.noise({ filter: 'bandpass', freq: 3600, q: 1.4, attack: 0.001, decay: 0.018, level: 0.35 });
    },
  },
  select: {
    gap: 60,
    gain: 0.32,
    build(o) {
      // Tahta: kısa, perdesi düşen iki uyumsuz kısmi ve kuru bir tık.
      const k = jitter(0.03);
      o.tone({ type: 'sine', freq: 540 * k, to: 400 * k, glide: 0.03, attack: 0.001, decay: 0.09, level: 0.8 });
      o.tone({ type: 'sine', freq: 1260 * k, to: 1080 * k, glide: 0.02, attack: 0.001, decay: 0.035, level: 0.3 });
      o.noise({ filter: 'bandpass', freq: 1900, q: 3, attack: 0.001, decay: 0.022, level: 0.45 });
    },
  },
  send: {
    gap: 120,
    gain: 0.3,
    build(o) {
      o.noise({ filter: 'bandpass', freq: 450, to: 2200, q: 1.1, attack: 0.05, decay: 0.2, level: 0.6 });
      // Kısa boru: kök ve beşli.
      o.tone({ type: 'sawtooth', freq: mtof(55), attack: 0.035, hold: 0.07, decay: 0.16, level: 0.32, lp: [1500, 600] });
      o.tone({ type: 'triangle', freq: mtof(62), attack: 0.035, hold: 0.07, decay: 0.16, level: 0.22 });
    },
  },
  shot: {
    gap: 70,
    gain: 0.09,
    texture: true,
    build(o) {
      const k = jitter(0.1);
      o.tone({
        type: 'sawtooth',
        freq: 380 * k,
        to: 230 * k,
        glide: 0.07,
        attack: 0.002,
        decay: 0.11,
        level: 0.7,
        lp: [2400, 500],
      });
      o.noise({ filter: 'bandpass', freq: 3200 * k, to: 1400, q: 2, attack: 0.002, decay: 0.035, level: 0.6 });
    },
  },
  hit: {
    gap: 60,
    gain: 0.08,
    texture: true,
    build(o) {
      const k = jitter(0.1);
      o.tone({ type: 'sine', freq: 230 * k, to: 80, glide: 0.06, attack: 0.002, decay: 0.08, level: 0.9 });
      o.noise({ filter: 'lowpass', freq: 1100 * k, attack: 0.001, decay: 0.03, level: 0.5 });
    },
  },
  capture: {
    gap: 150,
    gain: 0.5,
    build(o) {
      // Sol majör (Re Dorian'ın parlak IV. akoru), yukarı.
      [79, 83, 86].forEach((m, i) => chime(o, i * 0.08, mtof(m), 0.55 + i * 0.1));
    },
  },
  lost: {
    gap: 200,
    gain: 0.5,
    build(o) {
      o.tone({ type: 'sine', freq: 120, to: 48, glide: 0.25, attack: 0.004, decay: 0.38, level: 0.9 });
      o.noise({ filter: 'lowpass', freq: 380, attack: 0.002, decay: 0.12, level: 0.5 });
      // Do → La: inen küçük üçlü.
      mellow(o, 0.06, mtof(60), 0.06, 0.32);
      mellow(o, 0.3, mtof(57), 0.1, 0.5);
    },
  },
  enemyCapture: {
    gap: 250,
    gain: 0.2,
    build(o) {
      o.tone({ type: 'triangle', freq: mtof(76), attack: 0.004, decay: 0.25, level: 0.6 });
      o.tone({ at: 0.09, type: 'triangle', freq: mtof(71), attack: 0.004, decay: 0.35, level: 0.6 });
    },
  },
  upgrade: {
    gap: 200,
    gain: 0.4,
    build(o) {
      [74, 79, 83, 86, 91].forEach((m, i) => {
        const f = mtof(m);
        const at = i * 0.055;
        o.tone({ at, type: 'triangle', freq: f, attack: 0.003, decay: 0.4, level: 0.5 });
        o.tone({ at, type: 'sine', freq: f * 4, attack: 0.002, decay: 0.12, level: 0.08 });
      });
      o.noise({ at: 0.18, filter: 'highpass', freq: 6000, attack: 0.08, decay: 0.3, level: 0.12 });
    },
  },
  tier: {
    gap: 500,
    gain: 0.38,
    build(o) {
      // Re - La - Re: "ta-ta-taaa", son notada üçlü ses.
      frameDrum(o, 0, 0.8, false);
      brass(o, 0, mtof(62), 0.08, 0.1);
      brass(o, 0.15, mtof(69), 0.08, 0.1);
      frameDrum(o, 0.3, 0.9, false);
      brass(o, 0.3, mtof(74), 0.42, 0.35);
      brass(o, 0.3, mtof(78), 0.42, 0.35, 0.5);
    },
  },
  win: {
    gap: 1500,
    gain: 0.4,
    build(o) {
      // Re majör zafer borusu: "ta-ta-ta-taaa, ta-ta-TAAA" ve son akor.
      const seq: ReadonlyArray<readonly [number, number, number]> = [
        [62, 0, 0.07],
        [62, 0.14, 0.07],
        [62, 0.28, 0.07],
        [69, 0.42, 0.3],
        [66, 0.86, 0.07],
        [69, 1.0, 0.07],
        [74, 1.14, 0.55],
      ];
      for (const [m, at, hold] of seq) brass(o, at, mtof(m), hold, hold > 0.2 ? 0.4 : 0.1);
      for (const m of [62, 66, 69]) brass(o, 1.14, mtof(m), 0.55, 0.45, 0.4);
      frameDrum(o, 0, 1, false);
      frameDrum(o, 0.42, 0.8, false);
      frameDrum(o, 0.86, 0.6, true);
      frameDrum(o, 1.0, 0.6, true);
      frameDrum(o, 1.14, 1, false);
      o.noise({ at: 1.14, filter: 'highpass', freq: 5000, attack: 0.1, decay: 0.6, level: 0.1 });
    },
  },
  lose: {
    gap: 1500,
    gain: 0.42,
    build(o) {
      // La - Fa - Mi - Re (Re minör), altta pes Re.
      mellow(o, 0, mtof(69), 0.22, 0.25);
      mellow(o, 0.42, mtof(65), 0.22, 0.25);
      mellow(o, 0.84, mtof(64), 0.22, 0.25);
      mellow(o, 1.26, mtof(62), 0.45, 0.7);
      o.tone({ at: 1.26, type: 'sine', freq: mtof(38), attack: 0.08, hold: 0.35, decay: 0.7, level: 0.5 });
      o.tone({ at: 1.26, type: 'triangle', freq: mtof(50), attack: 0.08, hold: 0.35, decay: 0.7, level: 0.25 });
    },
  },
  error: {
    gap: 150,
    gain: 0.3,
    build(o) {
      for (const at of [0, 0.1]) {
        o.tone({
          at,
          type: 'square',
          freq: 150,
          to: 125,
          glide: 0.08,
          attack: 0.004,
          hold: 0.04,
          decay: 0.05,
          level: 0.6,
          lp: [1100, 500],
        });
      }
    },
  },
};

/**
 * Kayıtlı efektler (public/sfx). Birden çok dosya varsa rastgele biri çalar; `rate` çalma hızına
 * küçük oynama katar (aynı ses hep aynı çıkmasın), `pitch` sabit perde çarpanı.
 */
interface SampleDef {
  readonly files: readonly string[];
  readonly gain: number;
  readonly rate?: number;
  readonly pitch?: number;
}

const SAMPLES: Partial<Record<SfxName, SampleDef>> = {
  tap: { files: ['click1', 'click2', 'click3'], gain: 0.55, rate: 0.04 },
  select: { files: ['wood1', 'wood2', 'wood3'], gain: 0.7, rate: 0.05 },
  send: { files: ['cloth1', 'cloth2', 'cloth3'], gain: 1, rate: 0.08 },
  hit: { files: ['hit1', 'hit2', 'hit3'], gain: 0.28, rate: 0.12 },
  capture: { files: ['bell1', 'bell2'], gain: 0.55, rate: 0.03 },
  lost: { files: ['lost'], gain: 0.6 },
  enemyCapture: { files: ['bell1', 'bell2'], gain: 0.18, pitch: 0.8, rate: 0.03 },
  upgradeStart: { files: ['chop', 'hammer1', 'hammer2', 'hammer3'], gain: 0.45, rate: 0.05 },
  upgrade: { files: ['upgrade'], gain: 0.55 },
  tier: { files: ['tier'], gain: 0.7 },
  win: { files: ['win'], gain: 0.85 },
  lose: { files: ['lose'], gain: 0.8 },
  error: { files: ['error'], gain: 0.5 },
};

/** Kayıtları indirip çözer; çözülemeyen dosya atlanır (o efekt sentezle çalar). */
async function loadSamples(ctx: AudioContext, into: Map<string, AudioBuffer>): Promise<void> {
  const files = new Set(Object.values(SAMPLES).flatMap((d) => d.files));
  const base = `${import.meta.env.BASE_URL}sfx/`;
  await Promise.all(
    [...files].map(async (name) => {
      try {
        const res = await fetch(`${base}${name}.ogg`);
        if (!res.ok) return;
        into.set(name, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch {
        // Bu dosya yok ya da çözülemedi: sentez yedeği çalar.
      }
    }),
  );
}

/** Bir efekt çalımı: kaynaklarının hepsi bitince çıkışını söker ve ses sayacını bırakır. */
class Voice implements Sink {
  private readonly ctx: AudioContext;
  private readonly noiseBuf: AudioBuffer;
  private readonly out: GainNode;
  private readonly t0: number;
  private readonly release: () => void;
  private live = 0;
  private done = false;

  constructor(ctx: AudioContext, dest: AudioNode, noiseBuf: AudioBuffer, level: number, release: () => void) {
    this.ctx = ctx;
    this.noiseBuf = noiseBuf;
    this.release = release;
    this.out = makeGain(ctx, level, dest);
    this.t0 = ctx.currentTime + START_DELAY;
  }

  tone(s: ToneSpec): void {
    playTone(this.ctx, this.out, this.t0 + (s.at ?? 0), s, this.ended);
    this.live++;
  }

  noise(s: NoiseSpec): void {
    playNoise(this.ctx, this.noiseBuf, this.out, this.t0 + (s.at ?? 0), s, this.ended);
    this.live++;
  }

  /** Kayıt çalar; `rate` çalma hızı (perde ile birlikte). */
  sample(buffer: AudioBuffer, rate: number, level: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = makeGain(this.ctx, level, this.out);
    src.connect(g);
    src.onended = () => {
      g.disconnect();
      this.ended();
    };
    src.start(this.t0);
    this.live++;
  }

  /** Kurulum bitti: hiç kaynak başlamadıysa hemen bırak. */
  seal(): void {
    if (this.live === 0) this.finish();
  }

  private readonly ended = (): void => {
    this.live--;
    if (this.live === 0) this.finish();
  };

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.out.disconnect();
    this.release();
  }
}

// ---------------------------------------------------------------------------
// Müzik: Re Dorian, ud benzeri koparmalar, kök + beşli dem, savaşta çerçeve davul

/** Re Dorian dizisi (yarım ses): re mi fa sol la si do. */
const DORIAN: readonly number[] = [0, 2, 3, 5, 7, 9, 10];

/** Dizi derecesini MIDI notaya çevirir; 0 = taban notası, 7 = bir oktav üstü. */
function degMidi(deg: number, base: number): number {
  const oct = Math.floor(deg / 7);
  return base + oct * 12 + DORIAN[deg - oct * 7];
}

/** Sekizlik adım/ölçü ve tur başına ölçü. */
const STEPS = 8;
const BARS = 8;
/** Taban notaları (MIDI): ezgi Re5, eşlik Re4, bas Re3. */
const MELODY_BASE = 74;
const ACC_BASE = 62;
const BASS_BASE = 50;
const MELODY_LEVEL = 0.42;
const ACC_LEVEL = 0.2;
const BASS_LEVEL = 0.42;
const DRONE_LEVEL = 0.1;
const DRUM_LEVEL = 0.5;

/** 8 ölçülük akor yürüyüşleri (akor kökü dizi derecesi: 0 = Re). */
const PROGRESSIONS: ReadonlyArray<readonly number[]> = [
  [0, 6, 3, 0, 2, 6, 3, 4], // Rem Do Sol Rem | Fa Do Sol Lam
  [0, 0, 6, 6, 3, 3, 4, 0], // Rem Rem Do Do | Sol Sol Lam Rem
  [0, 6, 2, 6, 0, 6, 3, 4], // Rem Do Fa Do | Rem Do Sol Lam
];

/** Ezgi kalıbı: ölçünün 8 sekizliği; sayı = akor köküne göre dizi derecesi, `_` = sus (önceki nota tınlar). */
type Motif = ReadonlyArray<number | null>;
const _ = null;

const MOTIFS: readonly Motif[] = [
  [0, _, 2, _, 4, _, 2, _],
  [4, _, 2, _, 0, _, _, _],
  [0, _, 1, 2, 4, _, 2, _],
  [2, 1, 0, _, 4, _, _, _],
  [4, _, 5, 4, 2, _, 0, _],
  [7, _, 4, _, 5, 4, 2, _],
  [0, _, _, 2, 4, _, 7, _],
  [2, _, 4, _, 2, 1, 0, _],
  [4, 3, 2, _, 1, _, 0, _],
];

/** Tur sonu kalıpları: ezgi köke iner ve uzun tınlar. */
const CADENCES: readonly Motif[] = [
  [0, _, _, _, _, _, _, _],
  [2, _, 1, _, 0, _, _, _],
  [4, _, _, _, 2, _, 0, _],
  [1, _, 0, _, _, _, _, _],
];

interface MusicStyle {
  bpm: number;
  /** Koparma parlaklığı: süzgeç notanın kaç katında açılır. */
  bright: number;
  melodyDecay: number;
  accDecay: number;
  bassDecay: number;
  /** Bir turda (8 ölçü) ezginin çalma olasılığı; çalmazsa yalnız eşlik kalır. */
  melodyChance: number;
  /** [adım, akor köküne göre derece] */
  bass: ReadonlyArray<readonly [number, number]>;
  acc: ReadonlyArray<readonly [number, number]>;
  /** [adım, güç, kenar vuruşu mu] */
  drums: ReadonlyArray<readonly [number, number, boolean]>;
}

const STYLES: Record<MusicKind, MusicStyle> = {
  menu: {
    bpm: 84,
    bright: 4,
    melodyDecay: 1.1,
    accDecay: 0.9,
    bassDecay: 1.6,
    melodyChance: 0.7,
    bass: [[0, 0]],
    acc: [
      [2, 4],
      [4, 2],
      [6, 4],
    ],
    drums: [],
  },
  battle: {
    bpm: 108,
    bright: 6,
    melodyDecay: 0.7,
    accDecay: 0.45,
    bassDecay: 0.6,
    melodyChance: 0.85,
    bass: [
      [0, 0],
      [3, 0],
      [6, 4],
    ],
    acc: [
      [2, 4],
      [4, 2],
      [7, 4],
    ],
    // 3+3+2 düzeni (düm . . düm . . düm .), aralarda kenar vuruşu.
    drums: [
      [0, 1, false],
      [2, 0.4, true],
      [3, 0.7, false],
      [4, 0.8, true],
      [6, 0.8, false],
      [7, 0.35, true],
    ],
  },
};

function pick<T>(rand: () => number, list: ReadonlyArray<T>): T {
  return list[Math.floor(rand() * list.length)];
}

/** Bir müzik çalımı: ileriye bakan zamanlayıcıyla notaları bağlam saatine dizer. */
class MusicPlayer {
  readonly kind: MusicKind;
  private readonly ctx: AudioContext;
  private readonly style: MusicStyle;
  private readonly rand: () => number;
  private readonly out: GainNode;
  private readonly sink: Sink;
  private readonly drone: OscillatorNode[] = [];
  private readonly droneNodes: AudioNode[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private nextTime = 0;
  private step = 0;
  private cycle = 0;
  private prog: readonly number[] = PROGRESSIONS[0];
  private phrase: readonly Motif[] = [];
  private melody = true;

  constructor(ctx: AudioContext, dest: AudioNode, noiseBuf: AudioBuffer, kind: MusicKind) {
    this.ctx = ctx;
    this.kind = kind;
    this.style = STYLES[kind];
    this.rand = mulberry32((Math.random() * 4294967296) >>> 0);
    const out = makeGain(ctx, 0, dest);
    this.out = out;
    this.sink = {
      tone: (s) => playTone(ctx, out, s.at ?? 0, s),
      noise: (s) => playNoise(ctx, noiseBuf, out, s.at ?? 0, s),
    };
  }

  /** Yavaşça açılır; `running` değilse zamanlayıcı `run()` ile sonra başlar. */
  start(running: boolean): void {
    const t = this.ctx.currentTime + 0.05;
    fadeTo(this.out.gain, t, 1, FADE);
    this.startDrone(t);
    this.nextTime = t;
    if (running) this.run();
  }

  /** Yavaşça susar; dem durunca bütün düğümler sökülür. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.pause();
    const t = this.ctx.currentTime;
    fadeTo(this.out.gain, t, 0, FADE);
    const nodes: AudioNode[] = [...this.drone, ...this.droneNodes, this.out];
    const first = this.drone[0];
    if (!first) {
      for (const n of nodes) n.disconnect();
      return;
    }
    first.onended = () => {
      for (const n of nodes) n.disconnect();
    };
    for (const o of this.drone) o.stop(t + FADE + 0.05);
  }

  /** Zamanlayıcıyı durdurur (uygulama gizli). */
  pause(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  /** Zamanlayıcıyı başlatır ya da sürdürür. */
  run(): void {
    if (this.stopped || this.timer !== null) return;
    this.timer = setInterval(this.tick, SCHED_MS);
    this.tick();
  }

  private readonly tick = (): void => {
    try {
      const now = this.ctx.currentTime;
      // Zamanlayıcı geciktiyse (arka plan, takılma) kaçan notaları yığma: buradan devam et.
      if (this.nextTime < now) this.nextTime = now + 0.02;
      const stepDur = 30 / this.style.bpm;
      while (this.nextTime < now + LOOKAHEAD) {
        this.playStep(this.step, this.nextTime);
        this.nextTime += stepDur;
        this.step++;
      }
    } catch {
      this.pause();
    }
  };

  /** Kök + beşli dem: süzgeçli testere dişi, çok yavaş nefes alır. */
  private startDrone(t: number): void {
    const c = this.ctx;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 480;
    lp.Q.value = 0.4;
    const g = makeGain(c, DRONE_LEVEL, this.out);
    lp.connect(g);
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = c.createGain();
    depth.gain.value = DRONE_LEVEL * 0.4;
    lfo.connect(depth);
    depth.connect(g.gain);
    this.drone.push(lfo);
    for (const m of [BASS_BASE, BASS_BASE + 7]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(m);
      o.connect(lp);
      this.drone.push(o);
    }
    this.droneNodes.push(lp, g, depth);
    for (const o of this.drone) o.start(t);
  }

  /** Yeni 8 ölçülük tur: akor yürüyüşü ve A B A C A B D kapanış düzeninde kalıplar. */
  private newCycle(): void {
    const r = this.rand;
    this.prog = pick(r, PROGRESSIONS);
    // Yarı yarıya önceki turun ana kalıbı kalır: değişir ama tanıdık gelir.
    const a = this.phrase.length > 0 && r() < 0.5 ? this.phrase[0] : pick(r, MOTIFS);
    const b = pick(r, MOTIFS);
    const c = pick(r, MOTIFS);
    const d = pick(r, MOTIFS);
    this.phrase = [a, b, a, c, a, b, d, pick(r, CADENCES)];
    // İlk tur ezgili başlar; ezgi iki tur üst üste susmaz.
    this.melody = this.cycle === 0 || !this.melody || r() < this.style.melodyChance;
    this.cycle++;
  }

  private playStep(step: number, t: number): void {
    const st = this.style;
    const r = this.rand;
    const s = step % STEPS;
    const bar = Math.floor(step / STEPS) % BARS;
    if (s === 0 && bar === 0) this.newCycle();
    const root = this.prog[bar];
    // Kök ortaya yakın oktavda: Sol ve üstü bir oktav aşağı iner.
    const rb = root <= 2 ? root : root - 7;
    // İnsan eli: ufak zaman kayması.
    const at = t + (r() - 0.5) * 0.01;

    for (const [k, deg] of st.bass) {
      if (k === s) pluck(this.sink, at, mtof(degMidi(rb + deg, BASS_BASE)), BASS_LEVEL, st.bassDecay, 4);
    }
    for (const [k, deg] of st.acc) {
      if (k !== s) continue;
      const level = ACC_LEVEL * (0.8 + r() * 0.3);
      pluck(this.sink, at + 0.012, mtof(degMidi(rb + deg, ACC_BASE)), level, st.accDecay, st.bright * 0.7);
    }
    for (const [k, power, rim] of st.drums) {
      if (k === s) frameDrum(this.sink, t, power * DRUM_LEVEL, rim);
    }

    if (!this.melody) return;
    const note = this.phrase[bar][s];
    if (note === null) return;
    // Arada bir zayıf vuruştaki notayı atla.
    if (s % 2 === 1 && r() < 0.12) return;
    if (s % 2 === 0 && r() < 0.1) {
      // Süsleme: bir üst dereceden hızlı geçiş notası.
      const grace = mtof(degMidi(rb + note + 1, MELODY_BASE));
      pluck(this.sink, at - 0.07, grace, MELODY_LEVEL * 0.45, 0.15, st.bright);
    }
    const level = MELODY_LEVEL * (0.85 + r() * 0.3);
    pluck(this.sink, at, mtof(degMidi(rb + note, MELODY_BASE)), level, st.melodyDecay, st.bright);
  }
}

// ---------------------------------------------------------------------------
// Ses motoru

interface Graph {
  ctx: AudioContext;
  sfx: GainNode;
  music: GainNode;
  noise: AudioBuffer;
}

class SoundEngine {
  private graph: Graph | null = null;
  private unsupported = false;
  private sfxOn = true;
  private musicOn = true;
  private hidden = false;
  private voices = 0;
  private resumeAt = 0;
  private readonly lastAt = new Map<SfxName, number>();
  /** Çözülmüş kayıtlar (dosya adıyla). */
  private readonly buffers = new Map<string, AudioBuffer>();
  /** İstenen müzik (kapalıyken de hatırlanır). */
  private musicKind: MusicKind | null = null;
  private player: MusicPlayer | null = null;

  unlock(): void {
    if (this.unsupported) return;
    // Kullanıcı hareketi geldiyse uygulama görünürdür.
    this.hidden = false;
    if (!this.graph && !this.create()) return;
    this.wake();
    this.syncMusic();
  }

  play(name: SfxName, volume: number): void {
    const g = this.graph;
    if (!g || !this.sfxOn || this.hidden) return;
    const def = SFX[name];
    if (!def) return;
    const vol = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1;
    if (vol <= 0) return;
    // Bağlam duruyorsa bekleyen sesler sonra topluca patlamasın; yalnız açılırken kabul et.
    if (g.ctx.state !== 'running' && performance.now() - this.resumeAt > RESUME_GRACE_MS) return;
    if (this.voices >= (def.texture ? TEXTURE_VOICES : MAX_VOICES)) return;
    const now = performance.now();
    const last = this.lastAt.get(name);
    if (last !== undefined && now - last < def.gap) return;
    this.lastAt.set(name, now);
    const sample = SAMPLES[name];
    const loaded = sample ? sample.files.filter((f) => this.buffers.has(f)) : [];
    const v = new Voice(g.ctx, g.sfx, g.noise, loaded.length > 0 ? vol : def.gain * vol, this.release);
    this.voices++;
    try {
      if (sample && loaded.length > 0) {
        const file = loaded[Math.floor(Math.random() * loaded.length)];
        const rate = (sample.pitch ?? 1) * jitter(sample.rate ?? 0);
        v.sample(this.buffers.get(file)!, rate, sample.gain);
      } else {
        def.build(v);
      }
    } finally {
      v.seal();
    }
  }

  setSfxEnabled(on: boolean): void {
    this.sfxOn = on;
    const g = this.graph;
    if (!g) return;
    const p = g.sfx.gain;
    p.cancelScheduledValues(g.ctx.currentTime);
    p.setTargetAtTime(on ? SFX_LEVEL : 0, g.ctx.currentTime, 0.03);
  }

  setMusicEnabled(on: boolean): void {
    this.musicOn = on;
    this.syncMusic();
  }

  startMusic(kind: MusicKind): void {
    this.musicKind = kind;
    this.syncMusic();
  }

  stopMusic(): void {
    this.musicKind = null;
    this.syncMusic();
  }

  suspend(): void {
    this.hidden = true;
    this.player?.pause();
    const g = this.graph;
    // Açılış sürüyor olsa da (resume bekliyor) askıya al: sırayla işlenir.
    if (g && g.ctx.state !== 'closed') g.ctx.suspend().catch(noop);
  }

  resume(): void {
    this.hidden = false;
    if (!this.graph) return;
    this.wake();
    this.player?.run();
  }

  private readonly release = (): void => {
    this.voices = Math.max(0, this.voices - 1);
  };

  /** Bağlamı ve ses yolunu kurar. Web Audio yoksa ya da kurulamazsa her şey sessiz kalır. */
  private create(): boolean {
    const Ctor = audioCtor();
    if (!Ctor) {
      this.unsupported = true;
      return false;
    }
    try {
      const ctx = new Ctor();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 3;
      comp.attack.value = 0.004;
      comp.release.value = 0.25;
      comp.connect(ctx.destination);
      const master = makeGain(ctx, MASTER_LEVEL, comp);
      this.graph = {
        ctx,
        sfx: makeGain(ctx, this.sfxOn ? SFX_LEVEL : 0, master),
        music: makeGain(ctx, MUSIC_LEVEL, master),
        noise: makeNoise(ctx),
      };
      void loadSamples(ctx, this.buffers);
      return true;
    } catch {
      this.unsupported = true;
      return false;
    }
  }

  /** Duran bağlamı sürdürür (gizliyken değil). */
  private wake(): void {
    const g = this.graph;
    if (!g || this.hidden || g.ctx.state === 'running') return;
    this.resumeAt = performance.now();
    g.ctx.resume().catch(noop);
  }

  /** Çalan müziği istenen duruma getirir: eskisi yavaşça susar, yenisi yavaşça açılır. */
  private syncMusic(): void {
    const g = this.graph;
    if (!g) return;
    const want = this.musicOn ? this.musicKind : null;
    if (this.player?.kind === want) return;
    this.player?.stop();
    this.player = null;
    if (!want) return;
    this.player = new MusicPlayer(g.ctx, g.music, g.noise, want);
    this.player.start(!this.hidden);
  }
}

// ---------------------------------------------------------------------------
// Dışa açık arayüz

interface SoundApi {
  /** İlk kullanıcı hareketinde (pointerdown) çağır: ses bağlamını kurar ya da sürdürür. Tekrar çağrılabilir. */
  unlock(): void;
  /** Bir efekt çalar. `volume` 0..1 efektin kendi düzeyiyle çarpılır (varsayılan 1). Hata fırlatmaz. */
  play(name: SfxName, volume?: number): void;
  /** Efektleri açar/kapatır. */
  setSfxEnabled(on: boolean): void;
  /** Müziği yumuşak geçişle açar/kapatır; istenen müzik türü hatırlanır. */
  setMusicEnabled(on: boolean): void;
  /** Müzik açıksa çalmaya başlar (aynı tür çalıyorsa bir şey yapmaz). 'menu' sakin, 'battle' daha canlı. */
  startMusic(kind: 'menu' | 'battle'): void;
  /** Müziği yavaşça susturur. */
  stopMusic(): void;
  /** Uygulama gizlendi (Phaser HIDDEN): bağlamı askıya alır, pil harcamaz. */
  suspend(): void;
  /** Uygulama göründü (Phaser VISIBLE): bağlamı sürdürür. */
  resume(): void;
}

/** Ses hiçbir zaman oyunu durdurmaz: hatalar yutulur. */
function guard(fn: () => void): void {
  try {
    fn();
  } catch {
    // Ses olmadan devam.
  }
}

const engine = new SoundEngine();

/** Oyunun tek ses nesnesi. Yöntemler bağımsız da çağrılabilir (ör. `input.on('pointerdown', sound.unlock)`). */
export const sound: SoundApi = {
  unlock: () => guard(() => engine.unlock()),
  play: (name, volume = 1) => guard(() => engine.play(name, volume)),
  setSfxEnabled: (on) => guard(() => engine.setSfxEnabled(on)),
  setMusicEnabled: (on) => guard(() => engine.setMusicEnabled(on)),
  startMusic: (kind) => guard(() => engine.startMusic(kind)),
  stopMusic: () => guard(() => engine.stopMusic()),
  suspend: () => guard(() => engine.suspend()),
  resume: () => guard(() => engine.resume()),
};
