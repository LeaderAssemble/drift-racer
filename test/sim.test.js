import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, buildTrack, newRace, stepRace, autopilot, standings, useItem, WALL, LAPS } from '../src/sim.js';

const DT = 1 / 120;
function race(track, level, drive = autopilot, limit = 400) {
  const r = newRace(track, level); let walls = 0, bumps = 0, hits = 0;
  while (r.time < limit && r.cars.some(c => c.finish === null)) {
    if (r.player.item) useItem(r, r.player);
    stepRace(r, drive(r), DT);
    for (const e of r.events) { if (e.type === 'wall') walls++; if (e.type === 'bump') bumps++; if (e.type === 'blast') hits++; }
    r.events.length = 0;
    for (const c of r.cars) assert.ok(Number.isFinite(c.x + c.z + c.h + c.speed) && Math.abs(c.d) <= WALL, 'car left the track');
  }
  return { r, walls, bumps, hits };
}

for (const id of Object.keys(TRACKS)) {
  test(`${id}: corners are drivable and the road never overlaps itself`, t => {
    const { samples, length, ds } = buildTrack(TRACKS[id].points);
    const radius = 1 / Math.max(...samples.map(p => Math.abs(p.k)));
    let near = Infinity;
    for (let i = 0; i < samples.length; i++) for (let j = i + 1; j < samples.length; j++) {
      const along = Math.min(j - i, samples.length - (j - i)) * ds;
      if (along > 120) near = Math.min(near, Math.hypot(samples[i].x - samples[j].x, samples[i].z - samples[j].z));
    }
    t.diagnostic(`length ${length.toFixed()} m, tightest radius ${radius.toFixed(1)} m, closest sections ${near.toFixed()} m`);
    assert.ok(radius > WALL + 6); assert.ok(near > WALL * 2 + 10);
  });
  for (const level of ['easy', 'normal', 'hard']) test(`${id} ${level}: everyone finishes`, t => {
    const { r, walls, bumps, hits } = race(id, level);
    t.diagnostic(`player place ${standings(r).indexOf(r.player) + 1}, times ${standings(r).map(c => (c.isPlayer ? '*' : '') + c.finish?.toFixed(1)).join(' ')}, walls ${walls}, bumps ${bumps}, weapon hits ${hits}, wrecks ${r.cars.map(c => c.wrecks).join(' ')}`);
    assert.ok(r.cars.every(c => c.finish !== null && c.lap === LAPS + 1));
  });
}
test('driving backwards over the line does not count as a lap', () => {
  const r = newRace('coast'); 
  for (let i = 0; i < 120 * 60; i++) stepRace(r, { steer: 0, throttle: 0, brake: 1 }, DT);
  assert.equal(r.player.lap, 1); assert.ok(r.player.progress < 0);
});
test('drifting fills nitro and full steering into a wall never escapes', () => {
  const r = newRace('coast'); r.countdown = 0; const start = r.player.nitro; let peak = 0;
  for (let i = 0; i < 120 * 30; i++) {
    stepRace(r, { steer: i % 600 < 300 ? 1 : -1, throttle: 1, brake: 0, drift: true }, DT);
    peak = Math.max(peak, r.player.nitro); assert.ok(Math.abs(r.player.d) <= WALL);
  }
  assert.ok(peak > start + .1);
});

const idle = { steer: 0, throttle: 0, brake: 0 };
function duel() {   // two parked cars, rival 20 m ahead in the same lane
  const r = newRace('coast', 'normal', 1); r.countdown = 0; r.boxes = [];
  const rival = r.cars[0]; rival.progress = r.player.progress + 20; rival.d = rival.lane = r.player.d; return { r, rival };
}
test('rocket hits the car ahead, and two rockets wreck it', () => {
  const { r, rival } = duel();
  for (let n = 0; n < 2; n++) { r.player.item = 'rocket'; useItem(r, r.player); assert.equal(r.player.item, null); for (let i = 0; i < 360; i++) stepRace(r, idle, DT); if (!n) assert.equal(rival.armor, 45); }
  assert.equal(r.player.wrecks, 1);
  for (let i = 0; i < 360; i++) stepRace(r, idle, DT);
  assert.equal(rival.armor, 100); assert.equal(rival.wrecked, 0);
});
test('shield blocks a rocket completely', () => {
  const { r, rival } = duel(); rival.shield = 6; r.player.item = 'rocket'; useItem(r, r.player);
  for (let i = 0; i < 300; i++) stepRace(r, idle, DT);
  assert.equal(rival.armor, 100); assert.ok(r.events.some(e => e.type === 'blocked'));
});
test('weapons do nothing before the start', () => {
  const r = newRace('coast'); r.player.item = 'rocket'; useItem(r, r.player); assert.equal(r.rockets.length, 0);
});
