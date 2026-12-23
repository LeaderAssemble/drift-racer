// Race rules and physics. No graphics here, so a whole race can run in a test.
// Directions: heading h points along (sin h, cos h). Positive offset d is to the right of the track.

export const ROAD = 7, WALL = 10.5, LAPS = 3, CAR_LENGTH = 4.4, CAR_WIDTH = 2;
const STEP = 2;                       // metres between track samples
const TOP = 62, NITRO_TOP = 80;       // metres per second

export const TRACKS = {
  coast: { name: 'Sunset Coast', points: [[0,-120],[0,40],[0,200],[55,320],[190,360],[300,290],[290,165],[350,50],[450,-60],[415,-215],[280,-265],[185,-175],[95,-250],[20,-220]] },
  canyon: { name: 'Midnight Canyon', points: [[0,-140],[0,30],[0,190],[-65,305],[-200,320],[-275,220],[-190,115],[-215,0],[-345,-30],[-425,-150],[-340,-280],[-200,-255],[-115,-330],[-20,-270]] },
};
export const DIFFICULTY = { easy: .84, normal: .93, hard: 1.0 };

export const ITEMS = ['rocket', 'mine', 'shield'];
const DAMAGE = { rocket: 55, mine: 45 }, SHIELD_TIME = 6, WRECK_TIME = 2.2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

export function buildTrack(points) {
  const dense = [], n = points.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(k => points[(i + k + n) % n]);
    for (let j = 0; j < 200; j++) {
      const t = j / 200, at = k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      dense.push([at(0), at(1)]);
    }
  }
  dense.push(dense[0]);
  const run = [0];
  for (let i = 1; i < dense.length; i++) run.push(run[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const length = run[run.length - 1], count = Math.round(length / STEP), ds = length / count, samples = [];
  for (let i = 0, k = 0; i < count; i++) {
    while (run[k + 1] < i * ds) k++;
    const u = (i * ds - run[k]) / (run[k + 1] - run[k]);
    samples.push({ x: dense[k][0] + (dense[k + 1][0] - dense[k][0]) * u, z: dense[k][1] + (dense[k + 1][1] - dense[k][1]) * u });
  }
  samples.forEach((p, i) => {
    const a = samples[(i - 1 + count) % count], b = samples[(i + 1) % count];
    p.h = Math.atan2(b.x - a.x, b.z - a.z); p.tx = Math.sin(p.h); p.tz = Math.cos(p.h);
  });
  samples.forEach((p, i) => { p.k = wrapAngle(samples[(i + 4) % count].h - samples[(i - 4 + count) % count].h) / (8 * ds); });
  return { samples, count, ds, length };
}

export function pointAt(track, s, d = 0) {
  const f = ((s / track.ds) % track.count + track.count) % track.count, i = Math.floor(f), u = f - i;
  const a = track.samples[i], b = track.samples[(i + 1) % track.count];
  const h = a.h + wrapAngle(b.h - a.h) * u;
  return { x: a.x + (b.x - a.x) * u - Math.cos(h) * d, z: a.z + (b.z - a.z) * u + Math.sin(h) * d, h, k: a.k };
}

// Where is this point relative to the track? Searches near the last known sample only.
export function locate(track, x, z, hint) {
  let best = hint, bestD = Infinity;
  for (let o = -15; o <= 15; o++) {
    const i = (hint + o + track.count) % track.count, p = track.samples[i], q = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (q < bestD) { bestD = q; best = i; }
  }
  const p = track.samples[best], rx = x - p.x, rz = z - p.z;
  return { i: best, s: best * track.ds + rx * p.tx + rz * p.tz, d: -rx * p.tz + rz * p.tx, p };
}

// Fastest speed now that still lets a car slow down for every corner ahead.
function safeSpeed(track, s, grip, brake) {
  let v = 200;
  const from = Math.floor(s / track.ds);
  for (let a = 0; a < 75; a += 3) {
    const k = Math.abs(track.samples[(from + a + track.count * 9) % track.count].k);
    if (k > .001) v = Math.min(v, Math.sqrt(grip / k + 2 * brake * a * track.ds));
  }
  return v;
}

export function newRace(trackId, difficulty = 'normal', rivals = 5) {
  const track = buildTrack(TRACKS[trackId].points), cars = [];
  for (let n = 0; n <= rivals; n++) {
    const isPlayer = n === rivals, progress = -(12 + n * 8), d = n % 2 ? 3 : -3, p = pointAt(track, progress, d);
    cars.push({ id: n, isPlayer, progress, d, x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, speed: 0, steer: 0, slip: 0,
      drifting: false, boosting: false, nitro: isPlayer ? .4 : 1, lane: d, skill: DIFFICULTY[difficulty] * (1.015 - n * .012), finish: null,
      i: Math.floor(((progress % track.length) + track.length) / track.ds) % track.count, bestLap: null, lapStart: 0, lap: 1, braking: false, draft: false, wrongWay: 0,
      armor: 100, item: null, itemAt: 0, shield: 0, spin: 0, wrecked: 0, wrecks: 0 });
  }
  const boxes = [];
  for (let row = 1; row <= 7; row++) for (const d of [-4, 0, 4]) boxes.push({ s: track.length * row / 7.5, d, back: 0 });
  return { track, cars, boxes, rockets: [], mines: [], seed: 7, player: cars[rivals], time: 0, countdown: 3.6, events: [], trackId, difficulty };
}

export function resetCar(race, c = race.player) {
  const p = pointAt(race.track, c.progress);
  Object.assign(c, { x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, d: 0, speed: 0, slip: 0, drifting: false, wrongWay: 0 });
}

// Repeatable random numbers, so every test race plays out the same way.
function random(race) { race.seed = (race.seed * 16807) % 2147483647; return race.seed / 2147483647; }

// Signed distance along the track from a to b, taking the short way round.
function gapTo(track, a, b) {
  const g = (((b - a) % track.length) + track.length) % track.length;
  return g > track.length / 2 ? g - track.length : g;
}

export function useItem(race, c) {
  if (!c.item || c.wrecked > 0 || c.finish !== null || race.countdown > 0) return;
  const kind = c.item; c.item = null;
  if (kind === 'shield') c.shield = SHIELD_TIME;
  if (kind === 'mine') race.mines.push({ s: c.progress - 5, d: c.d, owner: c, age: 0 });
  if (kind === 'rocket') race.rockets.push({ s: c.progress + 4, d: c.d, owner: c, age: 0, speed: Math.max(95, c.speed + 35) });
  race.events.push({ type: 'fire', kind, car: c });
}

export function hurt(race, c, amount, by) {
  if (c.wrecked > 0 || c.finish !== null) return;
  if (c.shield > 0) { race.events.push({ type: 'blocked', car: c }); return; }
  c.armor -= amount;
  if (c.armor > 0) return;
  c.armor = 0; c.wrecked = WRECK_TIME; c.item = null; c.boosting = c.drifting = false; c.speed = c.vx = c.vz = 0;
  if (by && by !== c) by.wrecks++;
  race.events.push({ type: 'wreck', car: c, by });
}
function blast(race, c, kind, by) {
  race.events.push({ type: 'blast', kind, car: c, by, x: c.x, z: c.z });
  if (c.shield <= 0 && c.wrecked <= 0) { c.speed *= .45; c.vx *= .45; c.vz *= .45; c.spin = .8; }
  hurt(race, c, DAMAGE[kind], by);
}

function stepCombat(race, dt) {
  const { track, cars } = race;
  for (const c of cars) {
    c.shield = Math.max(0, c.shield - dt); c.spin = Math.max(0, c.spin - dt);
    if (c.wrecked > 0 && (c.wrecked -= dt) <= 0) { c.wrecked = 0; c.armor = 100; c.shield = 2; if (c.isPlayer) resetCar(race, c); }
    if (c.item || c.wrecked > 0 || c.finish !== null) continue;
    for (const b of race.boxes) if (race.time >= b.back && Math.abs(gapTo(track, c.progress, b.s)) < 2.6 && Math.abs(c.d - b.d) < 1.9) {
      b.back = race.time + 5; c.item = ITEMS[Math.floor(random(race) * 3)]; c.itemAt = race.time + 1 + random(race) * 2.5;
      race.events.push({ type: 'pickup', car: c }); break;
    }
  }
  for (const m of race.rockets) {
    m.age += dt; m.s += m.speed * dt;
    let target = null, near = 160;
    for (const c of cars) {
      const g = gapTo(track, m.s, c.progress);
      if (c !== m.owner && c.finish === null && c.wrecked <= 0 && g > -2 && g < near) { near = g; target = c; }
    }
    m.target = target;
    m.d += clamp((target ? target.d : 0) - m.d, -9 * dt, 9 * dt);
    if (target && near < 2.6 && Math.abs(target.d - m.d) < 1.7) { m.age = 99; blast(race, target, 'rocket', m.owner); }
  }
  race.rockets = race.rockets.filter(m => m.age < 4);
  for (const m of race.mines) {
    m.age += dt;
    const c = m.age > .5 && cars.find(o => o.wrecked <= 0 && o.finish === null && Math.abs(gapTo(track, m.s, o.progress)) < 2.6 && Math.abs(o.d - m.d) < 1.7);
    if (c) { m.age = 99; blast(race, c, 'mine', m.owner); }
  }
  race.mines = race.mines.filter(m => m.age < 25);

  for (const c of cars) if (!c.isPlayer && c.item && race.time > c.itemAt) {
    const near = (from, to) => cars.some(o => { const g = gapTo(track, c.progress, o.progress); return o !== c && o.wrecked <= 0 && g > from && g < to; });
    if (c.item === 'rocket' ? near(8, 90) : c.item === 'mine' ? near(-30, -6) : race.rockets.some(m => m.target === c) || race.time > c.itemAt + 8) useItem(race, c);
  }
}

function stepPlayer(race, c, input, dt) {
  if (c.wrecked > 0) return;
  if (c.spin > 0) input = { steer: 0, throttle: 0, brake: 0 };
  const { track } = race;
  c.steer += clamp(input.steer - c.steer, -7 * dt, 7 * dt);
  let fx = Math.sin(c.h), fz = Math.cos(c.h), vf = c.vx * fx + c.vz * fz;
  c.drifting = !!input.drift && vf > 12 && (c.drifting || Math.abs(c.steer) > .2);
  const turn = 1.9 * clamp(vf / 12, -1, 1) / (1 + Math.abs(vf) / 55) * (c.drifting ? 1.4 : 1);
  c.h = wrapAngle(c.h - c.steer * turn * dt);
  fx = Math.sin(c.h); fz = Math.cos(c.h);
  vf = c.vx * fx + c.vz * fz;
  let vr = -c.vx * fz + c.vz * fx;

  // Tyres remove sideways speed. Most of it is given back as forward speed, so sliding stays fun.
  const before = Math.hypot(vf, vr);
  vr *= Math.exp(-(c.drifting ? 2.3 : 9) * dt);
  const after = Math.hypot(vf, vr) || 1, keep = (after + (before - after) * .75) / after;
  vf *= keep; vr *= keep;

  c.boosting = !!input.nitro && c.nitro > 0 && vf > 3;
  c.draft = race.cars.some(o => { const gap = o.progress - c.progress; return o !== c && gap > 4 && gap < 20 && Math.abs(o.d - c.d) < 1.8; }) && vf > 30;
  const top = c.boosting ? NITRO_TOP : c.draft ? TOP + 6 : TOP, power = c.boosting ? 38 : c.draft ? 28 : 22;
  c.braking = input.brake > 0;
  if (c.braking) vf -= (vf > 0 ? 36 : 10 * (1 + vf / 12)) * dt;
  else if (input.throttle > 0 || c.boosting) vf += clamp(power * (1 - (vf / top) ** 2), -14, power) * dt;
  else vf -= vf * .25 * dt;
  if (Math.abs(c.d) > ROAD) vf -= vf * .5 * dt;

  c.slip = vr;
  if (c.drifting && Math.abs(vr) > 4) c.nitro += Math.min(1, Math.abs(vr) / 20) * .3 * dt;
  c.nitro = clamp(c.nitro + (c.boosting ? -.3 : .012) * dt, 0, 1);
  c.vx = fx * vf - fz * vr; c.vz = fz * vf + fx * vr;
  c.x += c.vx * dt; c.z += c.vz * dt;
  settle(race, c, dt);
  c.speed = vf;
  const along = c.vx * Math.sin(track.samples[c.i].h) + c.vz * Math.cos(track.samples[c.i].h);
  c.wrongWay = along < -3 && !c.braking ? c.wrongWay + dt : 0;
}

// Update track position and keep the car inside the walls.
function settle(race, c, dt) {
  const at = locate(race.track, c.x, c.z, c.i), old = ((c.progress % race.track.length) + race.track.length) % race.track.length;
  let move = at.s - old;
  if (move > race.track.length / 2) move -= race.track.length;
  if (move < -race.track.length / 2) move += race.track.length;
  c.progress += move; c.i = at.i; c.d = at.d;
  const limit = WALL - CAR_WIDTH / 2;
  if (Math.abs(at.d) > limit) {
    const side = Math.sign(at.d), rx = -at.p.tz, rz = at.p.tx, push = at.d - side * limit;
    c.x -= rx * push; c.z -= rz * push; c.d = side * limit;
    const out = (c.vx * rx + c.vz * rz) * side;
    if (out > 0) {
      c.vx -= rx * side * out * 1.2; c.vz -= rz * side * out * 1.2;
      const loss = 1 - Math.min(.35, out * .018); c.vx *= loss; c.vz *= loss;
      if (out > 3) race.events.push({ type: 'wall', car: c, force: out });
    }
    if (c.vx * at.p.tx + c.vz * at.p.tz > 0) c.h += wrapAngle(at.p.h - c.h) * Math.min(1, 3 * dt);
  }
}

function stepRival(race, c, dt) {
  if (c.wrecked > 0) return;
  const { track, player } = race, p = pointAt(track, c.progress, c.d);
  const gap = player.progress - c.progress, help = 1 + clamp(gap / 1500, -.06, .06);
  const straight = safeSpeed(track, c.progress, 30, 14) > 85;
  if (straight && c.nitro >= 1) c.boosting = true;
  if (!straight || c.nitro <= 0) c.boosting = false;
  c.nitro = clamp(c.nitro + (c.boosting ? -.35 : .06) * dt, 0, 1);
  const top = (c.spin > 0 ? .4 : 1) * (c.boosting ? 70 : 60) * c.skill * help, want = Math.min(top, safeSpeed(track, c.progress, 34 * c.skill * help, 22));
  c.braking = c.speed > want + 1;
  c.speed += clamp(want - c.speed, -30 * dt, (c.boosting ? 26 : 20) * c.skill * (1 - (c.speed / 85) ** 2) * dt);

  // Cut towards the inside of corners, and move over to pass.
  let target = c.lane - clamp(p.k * 260, -3.5, 3.5);
  for (const o of race.cars) {
    const ahead = o.progress - c.progress;
    if (o !== c && ahead > 0 && ahead < 16 && Math.abs(o.d - c.d) < 2.6 && o.speed < c.speed + 2) target = o.d > 0 ? o.d - 3.4 : o.d + 3.4;
  }
  for (const m of race.mines) { const g = gapTo(track, c.progress, m.s); if (g > 0 && g < 28 && Math.abs(m.d - c.d) < 2.2 && c.id % 2) target = m.d > 0 ? m.d - 3.5 : m.d + 3.5; }
  target = clamp(target, -5.6, 5.6);
  const side = clamp((target - c.d) * 1.6, -5, 5) * Math.min(1, c.speed / 15);
  c.d += side * dt; c.progress += c.speed * dt;
  const q = pointAt(track, c.progress, c.d);
  c.x = q.x; c.z = q.z; c.h = q.h - Math.atan2(side, Math.max(8, c.speed)); c.steer = clamp(-q.k * 40 + side * .15, -1, 1);
  c.i = Math.floor((((c.progress % track.length) + track.length) % track.length) / track.ds) % track.count;
  c.slip = 0;
}

function collide(race) {
  const { cars, track } = race;
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b];
    if (A.wrecked > 0 || B.wrecked > 0) continue;
    let ds = (B.progress - A.progress) % track.length;
    if (ds > track.length / 2) ds -= track.length; if (ds < -track.length / 2) ds += track.length;
    const dd = B.d - A.d, overS = CAR_LENGTH - Math.abs(ds), overD = CAR_WIDTH - Math.abs(dd);
    if (overS <= 0 || overD <= 0) continue;
    if (overD / CAR_WIDTH < overS / CAR_LENGTH) {
      const sg = dd >= 0 ? 1 : -1; shift(race, A, 0, -sg * overD / 2, 0); shift(race, B, 0, sg * overD / 2, 0);
    } else {
      const sg = ds >= 0 ? 1 : -1, closing = (A.speed - B.speed) * sg;
      shift(race, A, -sg * overS / 2, 0, closing > 0 ? -sg * closing * .6 : 0); shift(race, B, sg * overS / 2, 0, closing > 0 ? sg * closing * .6 : 0);
      if (closing > 6) {   // ramming hurts the car in front more
        const front = sg > 0 ? B : A, back = sg > 0 ? A : B;
        hurt(race, front, closing * 1.6, back); hurt(race, back, closing * .5, front);
      }
      if (closing > 3 && (A.isPlayer || B.isPlayer)) race.events.push({ type: 'bump', car: A.isPlayer ? A : B, force: closing });
    }
  }
}
function shift(race, c, along, side, dv) {
  if (!c.isPlayer) { c.progress += along; c.d = clamp(c.d + side, -8, 8); c.speed = Math.max(0, c.speed + dv); return; }
  const p = race.track.samples[c.i];
  c.x += p.tx * along - p.tz * side; c.z += p.tz * along + p.tx * side; c.vx += p.tx * dv; c.vz += p.tz * dv;
  settle(race, c, 0);
}

// Simple driver used after the finish line and in tests.
export function autopilot(race) {
  const c = race.player, p = pointAt(race.track, c.progress + 10 + c.speed * .35), want = safeSpeed(race.track, c.progress, 38, 24);
  const turn = wrapAngle(Math.atan2(p.x - c.x, p.z - c.z) - c.h);
  return { steer: clamp(-turn * 4, -1, 1), throttle: c.speed < want ? 1 : 0, brake: c.speed > want + 3 ? 1 : 0, drift: false, nitro: want > 75 && c.nitro > .3 };
}

export function stepRace(race, input, dt) {
  if (race.countdown > 0) {
    const was = Math.ceil(race.countdown); race.countdown -= dt;
    if (race.countdown <= 0) race.events.push({ type: 'go' });
    else if (Math.ceil(race.countdown) !== was) race.events.push({ type: 'count', n: Math.ceil(race.countdown) });
    return;
  }
  race.time += dt;
  for (const c of race.cars) c.isPlayer ? stepPlayer(race, c, input, dt) : stepRival(race, c, dt);
  collide(race);
  stepCombat(race, dt);
  for (const c of race.cars) {
    const lap = Math.floor(c.progress / race.track.length) + 1;
    if (lap <= c.lap || c.finish !== null) continue;
    const took = race.time - c.lapStart; c.lap = lap; c.lapStart = race.time;
    if (c.bestLap === null || took < c.bestLap) c.bestLap = took;
    if (lap > LAPS) { c.finish = race.time; race.events.push({ type: 'finish', car: c }); }
    else race.events.push({ type: 'lap', car: c, took, lap });
  }
}

export const standings = race => [...race.cars].sort((a, b) =>
  a.finish !== null && b.finish !== null ? a.finish - b.finish : a.finish !== null ? -1 : b.finish !== null ? 1 : b.progress - a.progress);
