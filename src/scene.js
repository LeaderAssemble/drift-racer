// Builds everything you see. Reads the race state, never changes it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD, WALL, pointAt } from './sim.js';

const THEMES = {
  coast: { top: '#2f5f8f', mid: '#f0a868', low: '#ffd9a0', fog: '#eab487', ground: '#8a8a4a', verge: '#c9a86a', sun: '#ffcf94', sunPower: 3.2, ambient: 1.9, rock: '#94705a', leaf: '#3f6b3c', night: false, sunAt: [-120, 75, 160] },
  canyon: { top: '#070d1c', mid: '#1b2d4a', low: '#4d5a72', fog: '#1d2b43', ground: '#43333a', verge: '#5c4644', sun: '#a9c4ff', sunPower: 1.5, ambient: 1.9, rock: '#6d4a45', leaf: '#35524a', night: true, sunAt: [110, 120, -130] },
};
export const COLORS = ['#e8452c', '#1f8fd6', '#f3b61f', '#e9ecef', '#2fae72', '#d65f9e'];

function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function paint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
}

// A strip that follows the track. edge(i) gives [offset, height] for both sides.
function ribbon(track, left, right, colorAt, uvLength) {
  const pos = [], col = [], uv = [], idx = [], c = new THREE.Color();
  // Coloured strips get their own corners per segment, so stripes stay sharp.
  const add = (i, shade) => { const p = track.samples[i % track.count];
    [left, right].forEach(([d, y], k) => { pos.push(p.x - p.tz * d, y, p.z + p.tx * d); uv.push(k, i * track.ds / (uvLength || 1)); c.set(shade); col.push(c.r, c.g, c.b); }); };
  for (let i = 0; i < track.count; i++) { const shade = colorAt ? colorAt(i) : '#fff', a = i * 4; add(i, shade); add(i + 1, shade); idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

function makeCar(color) {
  const car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  const paintMat = new THREE.MeshPhysicalMaterial({ color, metalness: .25, roughness: .35, clearcoat: 1, clearcoatRoughness: .15 });
  const dark = new THREE.MeshStandardMaterial({ color: '#15181c', roughness: .6 }), glass = new THREE.MeshPhysicalMaterial({ color: '#10202b', roughness: .08, metalness: .4, clearcoat: 1 });
  const extrude = (pts, width, mat, bevel = .1) => {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
    g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat); m.castShadow = true; body.add(m); return m;
  };
  extrude([[-2.05, .35], [2.05, .3], [2.15, .55], [1.1, .82], [-1.3, .92], [-2.1, .88]], 1.86, paintMat);
  extrude([[-1.45, .9], [.95, .85], [.2, 1.24], [-.75, 1.27]], 1.42, glass, .07);
  extrude([[-.7, 1.28], [.12, 1.26], [.1, 1.31], [-.68, 1.33]], 1.3, paintMat, .04);
  const box = (w, h, l, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat); m.position.set(x, y, z); m.castShadow = true; body.add(m); return m; };
  box(1.9, .06, .42, 0, 1.3, -1.95, paintMat); box(.07, .4, .25, -.65, 1.1, -1.9, dark); box(.07, .4, .25, .65, 1.1, -1.9, dark);
  box(1.95, .1, .5, 0, .24, 2.05, dark); box(1.8, .2, .3, 0, .36, -2.12, dark);
  const lamp = new THREE.MeshBasicMaterial({ color: '#fff4d6' }), brake = new THREE.MeshBasicMaterial({ color: '#5a0f0c' });
  for (const x of [-.65, .65]) { box(.42, .12, .1, x, .58, 2.17, lamp); box(.5, .12, .08, x, .74, -2.2, brake); }
  const tyre = new THREE.CylinderGeometry(.37, .37, .32, 20).rotateZ(Math.PI / 2), rim = new THREE.CylinderGeometry(.22, .22, .34, 6).rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: .8, roughness: .3 }), wheels = [];
  for (const [x, z] of [[-.88, 1.3], [.88, 1.3], [-.88, -1.35], [.88, -1.35]]) {
    const hub = new THREE.Group(), spin = new THREE.Group(), a = new THREE.Mesh(tyre, dark); a.castShadow = true;
    spin.add(a, new THREE.Mesh(rim, rimMat)); hub.add(spin); hub.position.set(x, .37, z); car.add(hub); wheels.push({ hub, spin, front: z > 0 });
  }
  const flames = [-.4, .4].map(x => { const f = new THREE.Mesh(new THREE.ConeGeometry(.16, 1.5, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#6fd0ff', transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false })); f.position.set(x, .42, -2.95); f.visible = false; car.add(f); return f; });
  const bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(2.7, 2), new THREE.MeshBasicMaterial({ color: '#7fe3d0', transparent: true, opacity: .2, wireframe: false, depthWrite: false })); bubble.position.y = .7; car.add(bubble);
  return { car, body, wheels, flames, brake, bubble, roll: 0 };
}

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const camera = new THREE.PerspectiveCamera(62, 1, .3, 2600);
  const view = { renderer, camera, cam: { h: 0, ready: false, close: false }, shake: 0, world: null };
  view.quality = 1;
  view.resize = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * view.quality); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  view.resize();
  // Slow computer: lower the resolution step by step, then drop shadows.
  let frames = 0, spent = 0;
  view.pace = dt => {
    if (dt <= 0 || dt >= .1 || !document.hasFocus()) { frames = spent = 0; return; } frames++; spent += dt; if (spent < 1.5) return;
    const fps = frames / spent; frames = spent = 0;
    if (fps < 42 && view.quality > .6) { view.quality = Math.max(.6, view.quality - .17); view.resize(); }
    else if (fps < 38 && view.world?.sun.castShadow) view.world.sun.castShadow = false;
  };

  view.load = (race, playerColor) => {
    if (view.world) view.world.scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } });
    const theme = THEMES[race.trackId], track = race.track, scene = new THREE.Scene(), rnd = seeded(41);
    scene.fog = new THREE.Fog(theme.fog, 120, 900);
    const sunDir = new THREE.Vector3(...theme.sunAt).normalize();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(theme.top) }, mid: { value: new THREE.Color(theme.mid) }, low: { value: new THREE.Color(theme.low) }, sun: { value: sunDir }, glow: { value: new THREE.Color(theme.sun) }, night: { value: theme.night ? 1 : 0 } },
      vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 top,mid,low,sun,glow; uniform float night;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9,78.2,37.7))) * 43758.5); }
        void main(){ vec3 d = normalize(v); float y = max(d.y,0.); vec3 c = mix(low, mid, smoothstep(0.,.14,y)); c = mix(c, top, smoothstep(.1,.6,y));
          float s = max(dot(d,sun),0.); c += glow * (smoothstep(.9988,.9993,s) * 1.2 + pow(s,24.) * mix(.35,.12,night));
          c += night * step(.9975, hash(floor(d*170.))) * smoothstep(.08,.3,y) * .8; gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
        }` }));
    scene.add(sky);
    scene.add(new THREE.HemisphereLight(theme.mid, theme.ground, theme.ambient));
    const sun = new THREE.DirectionalLight(theme.sun, theme.sunPower); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 10, far: 420 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04; scene.add(sun, sun.target);

    const flat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(2000, 48).rotateX(-Math.PI / 2), flat(theme.ground)); ground.position.y = -.12; ground.receiveShadow = true; scene.add(ground);
    const asphalt = canvasTexture(512, 1024, (g, w, h) => {
      g.fillStyle = theme.night ? '#33363d' : '#45464a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
      g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(w * .25, 0, w * .08, h); g.fillRect(w * .67, 0, w * .08, h);
      g.fillStyle = '#e8e4d8'; g.fillRect(10, 0, 9, h); g.fillRect(w - 19, 0, 9, h); g.fillRect(w / 2 - 4, 0, 8, h * .45);
    });
    const strip = (l, r, mat, colorAt, uv) => { const m = new THREE.Mesh(ribbon(track, l, r, colorAt, uv), mat); m.receiveShadow = true; scene.add(m); return m; };
    strip([-ROAD, .02], [ROAD, .02], new THREE.MeshStandardMaterial({ map: asphalt, roughness: .85, side: THREE.DoubleSide }), null, 16);
    const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide });
    const curb = i => Math.floor(i / 2) % 2 ? '#d8392b' : '#f1ece0', rail = i => Math.floor(i / 10) % 2 ? '#e9e4d8' : (theme.night ? '#3aa7a0' : '#2f6f9f');
    for (const s of [-1, 1]) {
      strip([s * ROAD, .03], [s * (ROAD + .8), .07], vc, curb); strip([s * (ROAD + .8), .0], [s * (WALL + 3), .0], vc, () => theme.verge);
      strip([s * (WALL + .1), .0], [s * (WALL + .1), .95], vc, rail); strip([s * (WALL + .1), .95], [s * (WALL + .5), .95], vc, () => '#c8c4ba');
    }

    // Arrow boards on the outside of real corners.
    const arrows = canvasTexture(256, 128, (g, w, h) => { g.fillStyle = '#14181c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffc53d'; g.lineWidth = 24; for (const x of [50, 130, 210]) { g.beginPath(); g.moveTo(x - 22, 18); g.lineTo(x + 22, 64); g.lineTo(x - 22, 110); g.stroke(); } });
    const arrowsLeft = arrows.clone(); arrowsLeft.repeat.x = -1; arrowsLeft.needsUpdate = true;
    const boardGeo = new THREE.PlaneGeometry(5, 2), right = new THREE.MeshBasicMaterial({ map: arrows, side: THREE.FrontSide }), left = new THREE.MeshBasicMaterial({ map: arrowsLeft });
    for (let i = 0; i < track.count; i += 9) { const p = track.samples[i]; if (Math.abs(p.k) < 1 / 75) continue;
      const side = p.k > 0 ? 1 : -1, b = new THREE.Mesh(boardGeo, p.k > 0 ? left : right), q = pointAt(track, i * track.ds, side * (WALL + 1.2)); b.position.set(q.x, 2.1, q.z); b.rotation.y = p.h + Math.PI - side * .35; scene.add(b); }

    // Scatter scenery well clear of the road.
    const clear = (x, z, r) => track.samples.every((p, i) => i % 3 || (p.x - x) ** 2 + (p.z - z) ** 2 > r * r);
    const cx = track.samples.reduce((a, p) => a + p.x, 0) / track.count, cz = track.samples.reduce((a, p) => a + p.z, 0) / track.count;
    const scatter = (geo, count, range, size, gap, mat = vcFlat) => { const m = new THREE.InstancedMesh(geo, mat, count), o = new THREE.Object3D(); let n = 0;
      for (let tries = 0; n < count && tries < count * 8; tries++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * range, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!clear(x, z, gap)) continue;
        const k = size[0] + rnd() * (size[1] - size[0]); o.position.set(x, -.15, z); o.rotation.y = rnd() * 6.28; o.scale.set(k, k * (.8 + rnd() * .5), k); o.updateMatrix(); m.setMatrixAt(n++, o.matrix); }
      m.count = n; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); };
    const vcFlat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
    const pine = mergeGeometries([paint(new THREE.CylinderGeometry(.25, .35, 2, 6).translate(0, 1, 0), '#6b4a32'), paint(new THREE.ConeGeometry(2, 3.4, 7).translate(0, 3.4, 0), theme.leaf), paint(new THREE.ConeGeometry(1.5, 3, 7).translate(0, 5.2, 0), theme.leaf), paint(new THREE.ConeGeometry(.9, 2.2, 7).translate(0, 6.9, 0), theme.leaf)]);
    const rock = paint(new THREE.DodecahedronGeometry(1.4, 0).translate(0, .6, 0), theme.rock);
    const mesa = paint(new THREE.CylinderGeometry(9, 14, 26, 9, 3).translate(0, 12, 0), theme.rock);
    scatter(pine, theme.night ? 260 : 750, 620, [.8, 1.7], 18); scatter(rock, 220, 520, [.5, 2.2], 16); if (theme.night) scatter(mesa, 46, 600, [.6, 1.8], 48);
    const far = new THREE.InstancedMesh(paint(new THREE.ConeGeometry(120, 170, 7).translate(0, 60, 0), theme.rock), vcFlat, 26), o = new THREE.Object3D();
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + rnd() * .15, r = 900 + rnd() * 250; o.position.set(cx + Math.cos(a) * r, -10, cz + Math.sin(a) * r); o.rotation.y = rnd() * 6; o.scale.set(1 + rnd(), .5 + rnd() * .7, 1 + rnd()); o.updateMatrix(); far.setMatrixAt(i, o.matrix); } far.frustumCulled = false; scene.add(far);

    // Street lamps: glowing heads only, real lights would be too slow.
    const post = mergeGeometries([paint(new THREE.CylinderGeometry(.09, .13, 7, 6).translate(0, 3.5, 0), '#5d656c'), paint(new THREE.BoxGeometry(2.6, .12, .16).translate(-1.2, 7, 0), '#5d656c')]);
    const step = 22, lamps = Math.floor(track.count / step), posts = new THREE.InstancedMesh(post, vcFlat, lamps), heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .14, .4), new THREE.MeshBasicMaterial({ color: theme.night ? '#ffe2a6' : '#d9d2c0' }), lamps), pools = new THREE.InstancedMesh(new THREE.CircleGeometry(8, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffcf80', transparent: true, opacity: .09, depthWrite: false, blending: THREE.AdditiveBlending }), lamps);
    for (let i = 0; i < lamps; i++) { const s = i * step * track.ds, side = i % 2 ? 1 : -1, p = pointAt(track, s, side * (WALL + 1.4)), q = pointAt(track, s, side * (WALL - 1)), r = pointAt(track, s, side * 4);
      o.scale.setScalar(1); o.rotation.y = p.h + (side > 0 ? Math.PI : 0); o.position.set(p.x, 0, p.z); o.updateMatrix(); posts.setMatrixAt(i, o.matrix); o.position.set(q.x, 6.9, q.z); o.updateMatrix(); heads.setMatrixAt(i, o.matrix); o.position.set(r.x, .06, r.z); o.updateMatrix(); pools.setMatrixAt(i, o.matrix); }
    for (const m of [posts, heads, pools]) { m.frustumCulled = false; scene.add(m); } pools.visible = theme.night;

    // Start gantry and line.
    const checker = canvasTexture(256, 32, (g, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#f4f1e8' : '#14181c'; g.fillRect(x * 16, y * 16, 16, 16); } });
    const gate = new THREE.Group(), p0 = pointAt(track, 0), steel = flat('#39434b');
    for (const x of [-WALL - 1, WALL + 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.6, 8, .6), steel); m.position.set(x, 4, 0); m.castShadow = true; gate.add(m); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(WALL * 2 + 3, 1.6, .7), [steel, steel, steel, steel, new THREE.MeshBasicMaterial({ map: checker }), new THREE.MeshBasicMaterial({ map: checker })]); beam.position.y = 7.6; beam.castShadow = true;
    const lineMark = new THREE.Mesh(new THREE.PlaneGeometry(ROAD * 2, 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: checker })); lineMark.position.y = .04; gate.add(beam, lineMark); gate.position.set(p0.x, 0, p0.z); gate.rotation.y = p0.h; scene.add(gate);

    // Cars, weapons and effects.
    const cars = race.cars.map((c, i) => { const m = makeCar(c.isPlayer ? playerColor : COLORS.filter(x => x !== playerColor)[i % 5]); scene.add(m.car); return m; });
    if (theme.night) { const beamLight = new THREE.SpotLight('#ffe9c4', 260, 85, .5, .6, 1.5); beamLight.position.set(0, 1.4, 1.5); beamLight.target.position.set(0, 0, 22); cars[race.player.id].car.add(beamLight, beamLight.target); }
    const pool = (n, make) => Array.from({ length: n }, () => { const m = make(); m.visible = false; scene.add(m); return m; });
    const boxMesh = race.boxes.map(b => { const g = new THREE.Group(), p = pointAt(track, b.s, b.d); g.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), new THREE.MeshStandardMaterial({ color: '#ffb01f', emissive: '#ff8a00', emissiveIntensity: .55, transparent: true, opacity: .8 })), new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.34, 1.34, 1.34)), new THREE.LineBasicMaterial({ color: '#fff6dd' }))); g.position.set(p.x, 1.2, p.z); scene.add(g); return g; });
    const rocketGeo = mergeGeometries([paint(new THREE.CylinderGeometry(.18, .18, 1.3, 8).rotateX(Math.PI / 2), '#eef0f0'), paint(new THREE.ConeGeometry(.2, .5, 8).rotateX(Math.PI / 2).translate(0, 0, .9), '#e8452c')]);
    const rockets = pool(8, () => new THREE.Mesh(rocketGeo, vcFlat)), mineGeo = mergeGeometries([paint(new THREE.SphereGeometry(.55, 10, 8), '#23282d'), paint(new THREE.ConeGeometry(.16, .5, 6).translate(0, .7, 0), '#e8452c')]);
    const mines = pool(20, () => new THREE.Mesh(mineGeo, vcFlat));
    const puffs = pool(170, () => new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }))); puffs.forEach(p => p.userData = { life: 0 });
    const SK = 900, skPos = new Float32Array(SK * 18), skGeo = new THREE.BufferGeometry(); skGeo.setAttribute('position', new THREE.BufferAttribute(skPos, 3)); const skid = new THREE.Mesh(skGeo, new THREE.MeshBasicMaterial({ color: '#0c0c0e', transparent: true, opacity: .4, depthWrite: false, side: THREE.DoubleSide })); skid.frustumCulled = false; scene.add(skid);
    view.world = { scene, sun, sunDir, sky, cars, boxMesh, rockets, mines, puffs, nextPuff: 0, skPos, skGeo, SK, nextSkid: 0, lastSkid: null, theme };
    view.cam.ready = false; view.shake = 0; renderer.toneMappingExposure = theme.night ? 1.25 : .95;
  };

  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  view.puff = (x, y, z, size, life, color, vx = 0, vy = 1, vz = 0, additive = false) => {
    const w = view.world, p = w.puffs[w.nextPuff++ % w.puffs.length]; p.visible = true; p.position.set(x, y, z); p.material.color.set(color); p.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.userData = { life, full: life, size, vx, vy, vz };
  };
  view.explode = (x, z, big = 1) => {
    for (let i = 0; i < 26 * big; i++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 9; view.puff(x, .8, z, .5 + Math.random() * .9, .35 + Math.random() * .5, ['#fff0b0', '#ff9a2e', '#e8452c'][i % 3], Math.cos(a) * v, 2 + Math.random() * 7, Math.sin(a) * v, true); }
    for (let i = 0; i < 9 * big; i++) view.puff(x + Math.random() * 2 - 1, 1, z + Math.random() * 2 - 1, 1.3, 1.1, '#33302e', Math.random() * 4 - 2, 3 + Math.random() * 2, Math.random() * 4 - 2);
  };

  view.draw = (race, dt, finished) => {
    const w = view.world, me = race.player, t = performance.now() / 1000;
    race.cars.forEach((c, i) => {
      const m = w.cars[i], turnRoll = Math.max(-.07, Math.min(.07, c.steer * Math.abs(c.speed) * .0014)); m.roll += (turnRoll - m.roll) * Math.min(1, dt * 8);
      m.car.position.set(c.x, 0, c.z); m.car.rotation.y = c.h + (c.spin > 0 ? (c.spin / .8) * 6.283 : 0);
      m.body.rotation.z = m.roll; m.body.rotation.x = c.braking && c.speed > 5 ? .025 : c.boosting ? -.03 : 0;
      for (const q of m.wheels) { q.spin.rotation.x += c.speed / .37 * dt; if (q.front) q.hub.rotation.y = -c.steer * .4; }
      m.brake.color.set(c.braking ? '#ff3a26' : '#6b130e'); m.bubble.visible = c.shield > 0; m.bubble.material.opacity = .16 + .06 * Math.sin(t * 9);
      for (const f of m.flames) { f.visible = c.boosting; f.scale.set(1, 1, .7 + Math.random() * .7); }
      const bx = c.x - Math.sin(c.h) * 1.6, bz = c.z - Math.cos(c.h) * 1.6;
      if (dt && c.wrecked > 0 && Math.random() < dt * 25) view.puff(c.x, 1, c.z, .9, 1, Math.random() < .4 ? '#ff8a2e' : '#2b2927', 0, 3.5, 0);
      else if (dt && c.armor < 45 && Math.random() < dt * 14) view.puff(c.x, 1.2, c.z, .45, .8, '#55504c', 0, 2.5, 0);
      if (dt && c.isPlayer && (Math.abs(c.slip) > 5 || c.spin > 0) && Math.abs(c.speed) > 8) { if (Math.random() < dt * 45) view.puff(bx, .4, bz, .7, .7, w.theme.night ? '#8b93a3' : '#efe6da', 0, 1.2, 0); }
    });
    // Skid marks from the player's rear tyres.
    const sliding = me.wrecked <= 0 && Math.abs(me.slip) > 5 && Math.abs(me.speed) > 8;
    if (sliding && dt) { const now = [-.88, .88].map(x => [me.x - Math.sin(me.h) * 1.35 - Math.cos(me.h) * x, me.z - Math.cos(me.h) * 1.35 + Math.sin(me.h) * x]);
      if (w.lastSkid) { const dx = me.vx, dz = me.vz, l = Math.hypot(dx, dz) || 1, ox = -dz / l * .15, oz = dx / l * .15;
        now.forEach(([x, z], k) => { const [a, b] = w.lastSkid[k]; w.skPos.set([a - ox, .035, b - oz, a + ox, .035, b + oz, x + ox, .035, z + oz, a - ox, .035, b - oz, x + ox, .035, z + oz, x - ox, .035, z - oz], (w.nextSkid++ % w.SK) * 18); }); w.skGeo.attributes.position.needsUpdate = true; }
      w.lastSkid = now; } else if (!sliding) w.lastSkid = null;

    race.boxes.forEach((b, i) => { const g = w.boxMesh[i]; g.visible = race.time >= b.back; g.rotation.set(t * .6, t * 1.4, 0); g.position.y = 1.2 + Math.sin(t * 2.4 + i) * .15; });
    w.rockets.forEach((m, i) => { const r = race.rockets[i]; m.visible = !!r; if (!r) return; const p = pointAt(race.track, r.s, r.d); m.position.set(p.x, .9, p.z); m.rotation.y = p.h; if (dt) view.puff(p.x, .9, p.z, .35, .35, '#ffb35c', 0, .6, 0, true); });
    w.mines.forEach((m, i) => { const r = race.mines[i]; m.visible = !!r; if (!r) return; const p = pointAt(race.track, r.s, r.d); m.position.set(p.x, .45 + Math.abs(Math.sin(t * 7)) * .08, p.z); });
    for (const p of w.puffs) { const u = p.userData; if (u.life <= 0) continue; u.life -= dt; if (u.life <= 0) { p.visible = false; continue; } const k = u.life / u.full; p.position.x += u.vx * dt; p.position.y += u.vy * dt; p.position.z += u.vz * dt; u.vx *= .97; u.vz *= .97; p.scale.setScalar(u.size * (1.6 - k)); p.material.opacity = k * .6; }

    const cam = view.cam, moving = Math.hypot(me.vx, me.vz), want = moving > 8 && me.speed > 0 ? Math.atan2(me.vx * .6 + Math.sin(me.h) * moving * .4, me.vz * .6 + Math.cos(me.h) * moving * .4) : me.h;
    if (!cam.ready) { cam.h = me.h; cam.ready = true; }
    if (finished) cam.h += dt * .5; else cam.h += Math.atan2(Math.sin(want - cam.h), Math.cos(want - cam.h)) * Math.min(1, dt * 6);
    const back = cam.close ? 5.2 : 7.6, up = cam.close ? 2 : 3.1; view.shake = Math.max(0, view.shake - dt * 1.6);
    const j = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : view.shake + (me.boosting ? .05 : 0), r = () => (Math.random() - .5) * j;
    camera.position.set(me.x - Math.sin(cam.h) * back + r(), up + r(), me.z - Math.cos(cam.h) * back + r());
    camera.lookAt(me.x + Math.sin(cam.h) * 6, 1.1, me.z + Math.cos(cam.h) * 6);
    const fov = (camera.aspect < 1 ? 74 : 60) + Math.min(1, Math.abs(me.speed) / 80) * 16 + (me.boosting ? 5 : 0); camera.fov += (fov - camera.fov) * Math.min(1, dt * 5 + .001); camera.updateProjectionMatrix();
    w.sky.position.copy(camera.position); w.sun.target.position.set(me.x, 0, me.z); w.sun.position.copy(w.sun.target.position).addScaledVector(w.sunDir, 200);
    renderer.render(w.scene, camera);
  };
  return view;
}
