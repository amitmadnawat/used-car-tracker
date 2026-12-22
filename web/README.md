# Website

React + TypeScript (Vite). See the main [README](../README.md) for setup.

```bash
npm install
npm run dev     # preview mode on sample data unless .env.local sets Supabase values
npm run build   # output in dist/
```

## Pages

- `/` is the Used Car Tracker app (`src/App.tsx`).
- `/seltos` is a standalone showcase of the 2026 Kia Seltos HTX(A) and its ADAS features (`src/seltos/`). It has its own styles and light/dark switch, draws the car and every feature scene live in 3D with three.js (`carModel.ts` is the car, `world.ts` the streets, `engine.ts` the shared renderer, `paint.ts` the colours; without WebGL the scenes fall back to flat drawings), and is loaded separately so it adds nothing to the tracker's download.
