import { build } from 'vite';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const outDir = resolve('dist-julgatan/dev');
await build({
  root: 'julgatan',
  configFile: false,
  publicDir: false,
  base: './',
  build: { outDir, emptyOutDir: true },
});
mkdirSync(outDir + '/models', { recursive: true });
copyFileSync(
  'public/models/vehicles/tesla-semi-julkaravan.glb',
  outDir + '/models/tesla-semi-julkaravan.glb',
);
