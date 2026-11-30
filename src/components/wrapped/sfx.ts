// Synthesised sound effects + background music (Web Audio, no files needed).
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let muted = false;
let musicWanted = false;
const ducks = new Set<string>();

function ac() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(master);
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  return ctx;
}

// Browsers (especially iPhone) only allow sound after a real tap, and iPhones
// mute Web Audio on silent mode unless an <audio> element has played. Unlock both
// on the very first gesture anywhere on the page.
let unlocked = false;
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
function unlock() {
  const c = ac();
  if (!c) return;
  try {
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b;
    s.connect(c.destination);
    s.start(0);
  } catch { /* ignore */ }
  if (!unlocked) {
    unlocked = true;
    try { const a = new Audio(SILENT); a.setAttribute("playsinline", ""); void a.play().catch(() => {}); } catch { /* ignore */ }
  }
  if (c.state === "running") {
    ["pointerdown", "touchstart", "touchend", "keydown", "click"].forEach((e) => window.removeEventListener(e, unlock, true));
  }
}
if (typeof window !== "undefined") {
  ["pointerdown", "touchstart", "touchend", "keydown", "click"].forEach((e) => window.addEventListener(e, unlock, true));
}

function whenRunning(fn: () => void) {
  const c = ac();
  if (!c) return;
  if (c.state === "running") fn();
  else c.resume().then(fn).catch(() => {});
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; at?: number; slideTo?: number; dest?: AudioNode } = {}) {
  const c = ac();
  if (!c || !master || muted) return;
  if (c.state !== "running") return void (unlocked && whenRunning(() => tone(freq, dur, opts)));
  const t = c.currentTime + (opts.at ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, t);
  if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.2, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(opts.dest ?? master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur: number, vol: number, filterFreq: number, at = 0, sweepTo?: number) {
  const c = ac();
  if (!c || !master || muted) return;
  if (c.state !== "running") return void (unlocked && whenRunning(() => noise(dur, vol, filterFreq, at, sweepTo)));
  const t = c.currentTime + at;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(filterFreq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  click: () => { tone(900, 0.06, { type: "square", vol: 0.08 }); tone(1400, 0.05, { vol: 0.06, at: 0.02 }); },
  hover: () => tone(1800, 0.04, { vol: 0.03 }),
  whoosh: () => noise(0.35, 0.25, 400, 0, 3000),
  tick: (p = 0) => tone(500 + p * 900, 0.04, { type: "triangle", vol: 0.07 }),
  drumroll: (seconds: number) => {
    const n = Math.floor(seconds / 0.05);
    for (let i = 0; i < n; i++) noise(0.06, 0.05 + (i / n) * 0.15, 180, i * 0.05);
  },
  tada: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, { type: "triangle", vol: 0.15, at: i * 0.07 })); noise(0.4, 0.2, 6000); },
  right: () => { tone(660, 0.12, { type: "triangle", vol: 0.15 }); tone(990, 0.25, { type: "triangle", vol: 0.15, at: 0.1 }); },
  wrong: () => tone(300, 0.4, { type: "sawtooth", vol: 0.08, slideTo: 140 }),
  isMuted: () => muted,
  setMuted(m: boolean) {
    muted = m;
    if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.05);
  },
  /** Ask for background music (starts on first user gesture). */
  startMusic() {
    musicWanted = true;
    const c = ac();
    if (!c || musicTimer) { applyMusicLevel(); return; }
    const chords = [[220, 277, 330], [196, 247, 294], [175, 220, 262], [196, 247, 294]];
    let bar = 0;
    const playBar = () => {
      const ch = chords[bar % chords.length]!;
      ch.forEach((f) => tone(f, 1.9, { type: "sine", vol: 0.05, dest: musicGain! }));
      [0, 0.5, 1, 1.5].forEach((at, i) => tone(ch[i % 3]! * 2, 0.3, { type: "triangle", vol: 0.04, at, dest: musicGain! }));
      tone(ch[0]! / 2, 0.4, { type: "sine", vol: 0.12, dest: musicGain! });
      tone(ch[0]! / 2, 0.4, { type: "sine", vol: 0.1, at: 1, dest: musicGain! });
      bar++;
    };
    playBar();
    musicTimer = setInterval(playBar, 2000);
    applyMusicLevel();
  },
  stopMusic() {
    musicWanted = false;
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
    applyMusicLevel();
  },
  /** Temporarily quiet the music (e.g. during count-ups or the song). */
  duck(key: string, on: boolean) {
    if (on) ducks.add(key); else ducks.delete(key);
    applyMusicLevel();
  },
};

function applyMusicLevel() {
  if (!ctx || !musicGain) return;
  const level = musicWanted && ducks.size === 0 ? 1 : 0;
  musicGain.gain.setTargetAtTime(level, ctx.currentTime, 0.3);
}
