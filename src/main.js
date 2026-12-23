import { newRace, stepRace, autopilot, standings, resetCar, useItem, LAPS, TRACKS } from './sim.js';
import { createView, COLORS } from './scene.js';
import { createSound } from './sound.js';

const $ = id => document.getElementById(id), STEP = 1 / 120;
const NAMES = ['Vega', 'Rook', 'Juno', 'Blitz', 'Echo', 'You'], ICONS = { rocket: 'Rocket', mine: 'Mine', shield: 'Shield' };
const choice = { track: 'coast', level: 'normal', color: COLORS[0] };
const input = { steer: 0, throttle: 0, brake: 0, drift: false, nitro: false }, held = new Set();
const sound = createSound();
let view, race, state = 'menu', last = 0, spare = 0, messageTo = 0, doneAt = 0, auto = false;
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };
const clock = t => t === null ? '–' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');

function message(text, seconds = 1.4) { $('message').textContent = text; messageTo = performance.now() + seconds * 1000; }
function show(id) { for (const p of ['menu', 'paused', 'result']) $(p).hidden = p !== id; $('hud').hidden = state === 'menu' || state === 'result'; }
function prepare() { race = newRace(choice.track, choice.level); view.load(race, choice.color); drawMapBase(); }

function begin() { sound.start(); sound.resume(); held.clear(); state = 'race'; prepare(); spare = 0; messageTo = 0; $('message').textContent = ''; show(null); document.activeElement?.blur(); }
function toMenu() { state = 'menu'; prepare(); show('menu'); bestLine(); }
function pause() { if (state !== 'race') return; state = 'paused'; held.clear(); sound.pause(); show('paused'); $('resume').focus(); }
function resume() { if (state !== 'paused') return; state = 'race'; sound.resume(); show(null); document.activeElement?.blur(); }
function bestLine() { const b = store.get(`drift-racer:${choice.track}`); $('best').textContent = b ? `Best lap here: ${clock(Number(b))}` : 'No lap record here yet.'; }

function finishScreen() {
  state = 'result'; const list = standings(race), place = list.indexOf(race.player) + 1;
  $('resTitle').textContent = place === 1 ? 'You won!' : `You finished ${ordinal(place)}`;
  $('table').replaceChildren(...list.map((c, i) => { const tr = document.createElement('tr'); if (c.isPlayer) tr.className = 'me';
    for (const v of [i + 1, NAMES[c.id], c.finish ? clock(c.finish) : 'Racing', clock(c.bestLap), c.wrecks]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); } return tr; }));
  show('result'); $('again').focus();
}

function handle(events) {
  for (const e of events) { const mine = e.car?.isPlayer, near = e.car && Math.hypot(e.car.x - race.player.x, e.car.z - race.player.z) < 90;
    if (e.type === 'count') { message(e.n, 1); sound.play('count'); }
    if (e.type === 'go') { message('Go!', 1); sound.play('go'); }
    if (e.type === 'lap' && mine) { message(e.lap === LAPS ? 'Final lap' : `Lap ${e.lap}: ${clock(e.took)}`, 2); sound.play('lap'); }
    if (e.type === 'finish' && mine) { doneAt = race.time; message(`Finish: ${ordinal(standings(race).indexOf(race.player) + 1)}`, 3); sound.play('win'); const key = `drift-racer:${race.trackId}`, old = Number(store.get(key)) || Infinity; if (!auto && e.car.bestLap < old) store.set(key, e.car.bestLap); }
    if (e.type === 'pickup' && mine) sound.play('pickup');
    if (e.type === 'fire' && near) sound.play(e.kind);
    if (e.type === 'blocked' && near) { sound.play('blocked'); if (mine) message('Blocked'); }
    if (e.type === 'blast') { view.explode(e.x, e.z); if (near) sound.play('blast'); if (mine) view.shake = .9; else if (e.by?.isPlayer) message(`Hit ${NAMES[e.car.id]}`); }
    if (e.type === 'wreck') { view.explode(e.car.x, e.car.z, 2); if (near) sound.play('blast'); if (mine) { view.shake = 1.2; message('Wrecked', 2); } else if (e.by?.isPlayer) message(`Wrecked ${NAMES[e.car.id]}!`, 2); }
    if ((e.type === 'wall' || e.type === 'bump') && mine) { view.shake = Math.max(view.shake, Math.min(.6, e.force * .03)); if (e.force > 4) sound.play('hit'); }
  }
  events.length = 0;
}

/* HUD */
let mapFit; const map = $('map'), mg = map.getContext('2d'), base = document.createElement('canvas'); base.width = map.width; base.height = map.height;
function drawMapBase() {
  const p = race.track.samples, xs = p.map(a => a.x), zs = p.map(a => a.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), k = Math.min((map.width - 32) / (x1 - x0), (map.height - 32) / (z1 - z0));
  mapFit = (x, z) => [map.width / 2 - (x - (x0 + x1) / 2) * k, map.height / 2 - (z - (z0 + z1) / 2) * k];
  const g = base.getContext('2d'); g.clearRect(0, 0, base.width, base.height); g.lineJoin = 'round';
  for (const [w, c] of [[13, '#0f1419cc'], [7, '#f4efe2']]) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (const a of p) g.lineTo(...mapFit(a.x, a.z)); g.closePath(); g.stroke(); }
}
function hud() {
  const c = race.player, rows = [['place', `${standings(race).indexOf(c) + 1}/${race.cars.length}`], ['lap', `Lap ${Math.min(LAPS, c.lap)}/${LAPS}`], ['time', clock(race.time)], ['speed', Math.round(Math.abs(c.speed) * 3.6)], ['item', c.item ? ICONS[c.item] : 'Empty']];
  for (const [id, v] of rows) if ($(id).textContent !== String(v)) $(id).textContent = v;
  $('item').classList.toggle('full', !!c.item); $('nitro').style.transform = `scaleX(${c.nitro})`; $('armor').style.transform = `scaleX(${c.armor / 100})`; $('armor').classList.toggle('low', c.armor < 45);
  if (messageTo && performance.now() > messageTo) { messageTo = 0; $('message').textContent = ''; }
  const targeted = race.rockets.some(r => r.target === c); $('alert').textContent = c.wrongWay > 1 ? 'Wrong way' : targeted ? 'Rocket behind you' : c.draft ? 'Slipstream' : '';
  mg.clearRect(0, 0, map.width, map.height); mg.drawImage(base, 0, 0);
  for (const o of [...race.cars].sort((a, b) => a.isPlayer - b.isPlayer)) { mg.fillStyle = o.isPlayer ? '#ff6a3d' : '#27a3c9'; mg.strokeStyle = '#0f1419'; mg.lineWidth = 2; mg.beginPath(); mg.arc(...mapFit(o.x, o.z), o.isPlayer ? 8 : 5.5, 0, 7); mg.fill(); mg.stroke(); }
}

const KEYS = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro' };
addEventListener('keydown', e => {
  if (e.code === 'KeyM') { if (e.shiftKey) sound.toggle(); else sound.music = !sound.music; return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { state === 'paused' ? resume() : pause(); return; }
  if (state !== 'race') return;
  if (KEYS[e.code]) { held.add(KEYS[e.code]); e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyE' || e.code === 'KeyF') useItem(race, race.player);
  if (e.code === 'KeyC') view.cam.close = !view.cam.close;
  if (e.code === 'KeyR' && race.countdown <= 0 && race.player.wrecked <= 0) resetCar(race);
});
addEventListener('keyup', e => held.delete(KEYS[e.code])); addEventListener('blur', () => held.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
for (const b of document.querySelectorAll('#touch button')) { const k = b.dataset.key;
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* already released */ } k === 'item' ? useItem(race, race.player) : held.add(k); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => held.delete(k)); b.addEventListener('contextmenu', e => e.preventDefault()); }

function tick(dt) {
  const c = race.player, pilot = auto || c.finish !== null;
  Object.assign(input, { steer: held.has('right') - held.has('left'), throttle: +held.has('gas'), brake: +held.has('brake'), drift: held.has('drift'), nitro: held.has('nitro') });
  spare += dt;
  while (spare >= STEP) { spare -= STEP; if (pilot) { Object.assign(input, autopilot(race)); if (c.item) useItem(race, c); } stepRace(race, input, STEP); }
  handle(race.events);
  if (state === 'race' && c.finish !== null && (race.time > doneAt + 3)) finishScreen();
}
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
  if (state === 'race' || state === 'result') tick(dt);
  if (state === 'race') { hud(); view.pace(dt); }
  const parked = state === 'menu' || state === 'result';
  view.draw(race, state === 'paused' ? 0 : dt, parked); sound.update(race.player, state === 'race', input);
  requestAnimationFrame(frame);
}

function options(id, key, after) { $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; choice[key] = b.dataset.value; for (const x of $(id).children) x.setAttribute('aria-pressed', x === b); after?.(); }); }
for (const [i, c] of COLORS.entries()) { const b = document.createElement('button'); b.dataset.value = c; b.style.background = c; b.setAttribute('aria-label', ['Red', 'Blue', 'Yellow', 'White', 'Green', 'Pink'][i]); b.setAttribute('aria-pressed', !i); $('colors').append(b); }
for (const [id, t] of Object.entries(TRACKS)) { const b = document.createElement('button'); b.dataset.value = id; b.textContent = t.name; b.setAttribute('aria-pressed', id === choice.track); $('tracks').append(b); }
options('tracks', 'track', () => { prepare(); bestLine(); }); options('levels', 'level'); options('colors', 'color', prepare);
$('start').onclick = begin; $('again').onclick = begin; $('back').onclick = toMenu; $('quit').onclick = toMenu; $('resume').onclick = resume; $('restart').onclick = begin;
$('touch').hidden = !matchMedia('(pointer: coarse)').matches; $('version')?.remove();
auto = new URLSearchParams(location.search).has('auto');
try { view = createView($('view')); addEventListener('resize', view.resize); toMenu(); requestAnimationFrame(frame); }
catch (err) { console.error(err); $('start').disabled = true; $('best').textContent = 'This game needs WebGL. Turn on hardware acceleration in your browser and reload.'; }
if (auto) window.driftRacer = { get race() { return race; }, get state() { return state; }, view, tick, input, draw: () => { hud(); view.draw(race, 1 / 60, false); } };
