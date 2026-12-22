# Website

React + TypeScript (Vite). See the main [README](../README.md) for setup.

```bash
npm install
npm run dev     # preview mode on sample data unless .env.local sets Supabase values
npm run build   # output in dist/
```

## Pages

- `/` is the Used Car Tracker app (`src/App.tsx`).
- `/seltos` is a standalone showcase of the 2026 Kia Seltos HTX(A) and its ADAS features (`src/seltos/`). It has its own styles and light/dark switch, draws the car and every feature scene live in 3D with three.js, and is loaded separately so it adds nothing to the tracker's download. Without WebGL the scenes fall back to flat drawings.

### Showcase files (`src/seltos/`)

- `carModel.ts` is the car, `world.ts` the streets, `paint.ts` the colours, `light.ts` the lighting and reflections.
- `engine.ts` draws all feature scenes with one shared renderer; `stage.ts` draws the opening and sensor sections; `crisp.ts` is their anti-aliasing: it draws larger than the screen and scales down. `pace.ts` lowers that extra resolution when a device can't keep up, but never below the screen's own on ordinary displays.
- `clock.ts` and `playback.ts` decide how a feature scene plays: looping by itself ("Auto-play") or following the scroll position ("On scroll"). `/seltos?play=auto` and `/seltos?play=scroll` open the page in either mode.
- `scroll.ts` runs everything that moves with the page.
- `photos/` holds the surroundings reflected in the paint. They are CC0 panoramas from [Poly Haven](https://polyhaven.com), via the `@pmndrs/assets` package.
