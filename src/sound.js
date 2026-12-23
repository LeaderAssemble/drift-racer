// All sound is generated live, so there are no audio files to load.
export function createSound() {
  let ctx, out, engine, sub, engineGain, filter, skidGain, windGain, musicGain, noise, nextNote = 0, step = 0;
  const s = { on: true, music: true };
  s.start = () => {
    if (ctx) return ctx.resume();
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = s.on ? .7 : 0;
    const limiter = ctx.createDynamicsCompressor(); out.connect(limiter).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    engine = ctx.createOscillator(); engine.type = 'sawtooth'; sub = ctx.createOscillator(); sub.type = 'square'; filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
    engineGain = ctx.createGain(); engineGain.gain.value = 0; engine.connect(filter); sub.connect(filter); filter.connect(engineGain).connect(out); engine.start(); sub.start();
    const hiss = (type, f, q) => { const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noise; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; n.connect(b).connect(g).connect(out); n.start(); return g; };
    skidGain = hiss('bandpass', 1500, 3); windGain = hiss('lowpass', 700, .5); musicGain = ctx.createGain(); musicGain.gain.value = .5; musicGain.connect(out);
  };
  s.update = (c, playing, input) => {
    if (!ctx) return; const t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, .05), v = Math.abs(c.speed);
    const gears = [0, 14, 26, 38, 50, 64, 90], g = Math.max(1, gears.findIndex(x => v < x)), rpm = .35 + .65 * (v - gears[g - 1]) / (gears[g] - gears[g - 1]);
    set(engine.frequency, 48 + rpm * 105); set(sub.frequency, 24 + rpm * 52); set(filter.frequency, 350 + rpm * 900 + (input.throttle ? 500 : 0) + (c.boosting ? 1500 : 0));
    set(engineGain.gain, playing && c.wrecked <= 0 ? .13 + (input.throttle ? .05 : 0) : 0); set(skidGain.gain, playing ? Math.min(.22, Math.max(0, Math.abs(c.slip) - 4) * .02) : 0); set(windGain.gain, playing ? (v / 80) ** 2 * .25 + (c.boosting ? .25 : 0) : 0);
    if (nextNote < t) nextNote = t + .05;
    while (playing && nextNote < t + .12) { if (s.music) beat(nextNote, step); step++; nextNote += 60 / 132 / 4; }
  };
  const tone = (t, type, from, to, dur, vol, dest = out) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(dest); o.start(t); o.stop(t + dur); };
  const burst = (t, freq, dur, vol, dest = out, type = 'lowpass') => { const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); n.connect(f).connect(g).connect(dest); n.start(t, Math.random() * .3); n.stop(t + dur); };
  function beat(t, n) {
    const i = n % 16, root = [55, 55, 65.4, 49][Math.floor(n / 32) % 4];
    if (i % 4 === 0) tone(t, 'sine', 150, 42, .16, .5, musicGain); if (i === 4 || i === 12) burst(t, 1800, .12, .25, musicGain, 'highpass'); if (i % 2) burst(t, 7000, .04, .12, musicGain, 'highpass');
    if (i % 4 !== 0) tone(t, 'sawtooth', root, root * .99, .1, .14, musicGain);
    if ([0, 3, 6, 10, 13].includes(i) && Math.floor(n / 64) % 2) tone(t, 'square', root * [4, 6, 4.76, 7.13, 6][[0, 3, 6, 10, 13].indexOf(i)], root * 4, .14, .05, musicGain);
  }
  s.play = kind => { if (!ctx) return; const t = ctx.currentTime;
    ({ count: () => tone(t, 'square', 440, 440, .18, .2), go: () => tone(t, 'square', 880, 880, .5, .22), pickup: () => { tone(t, 'triangle', 660, 660, .09, .3); tone(t + .08, 'triangle', 990, 990, .15, .3); },
      rocket: () => { burst(t, 2500, .5, .5); tone(t, 'sawtooth', 300, 900, .3, .12); }, mine: () => tone(t, 'square', 300, 90, .2, .2), shield: () => tone(t, 'sine', 300, 900, .4, .3), blocked: () => tone(t, 'triangle', 1200, 500, .3, .3),
      blast: () => { burst(t, 900, .8, 1); tone(t, 'sine', 120, 30, .6, .8); }, hit: () => { burst(t, 1200, .15, .5); tone(t, 'sine', 100, 50, .12, .4); }, lap: () => { [523, 659, 784].forEach((f, i) => tone(t + i * .09, 'triangle', f, f, .16, .25)); }, win: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(t + i * .13, 'triangle', f, f, .25, .3)); } })[kind]?.(); };
  s.toggle = () => { s.on = !s.on; if (out) out.gain.value = s.on ? .7 : 0; return s.on; };
  s.pause = () => ctx?.suspend(); s.resume = () => ctx?.resume();
  return s;
}
