# Drift Racer

A 3D combat racing game for the browser: drift for nitro, grab weapons, and beat five AI rivals over three laps.

**[Play it live](https://leaderassemble.github.io/drift-racer/)**

## Play

Open `index.html` in a modern browser with WebGL. Nothing to install.

| Key | Action |
|---|---|
| W A S D / arrows | Drive |
| Space | Drift (fills nitro) |
| Shift | Nitro |
| E / F | Use weapon |
| C, R, M, P | Camera, reset car, music, pause |

Orange boxes give a rocket, a mine or a shield. Ramming from behind also does damage. A wrecked car is out for about two seconds.

## Code

- `src/sim.js`: tracks, driving, AI, weapons and race rules. It has no graphics code, so whole races run in the tests.
- `src/scene.js`: the 3D world, built with [three.js](https://threejs.org).
- `src/sound.js`: engine, effects and music, all generated live.
- `src/main.js`: input, HUD and menus.

## Develop

```
npm install
npm test
npm run build
```

`game.js` is the built file. Rebuild it after changing anything in `src/`. Add `?auto` to the page address to watch the game drive itself.
