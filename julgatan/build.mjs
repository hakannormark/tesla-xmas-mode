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
for (const name of [
  'julbokhandeln',
  'kransvillan',
  'midnattsvardshuset',
  'mandelbageriet',
  'lotshuset',
  'tesla-semi-julkaravan',
]) {
  const folder = name.startsWith('tesla') ? 'vehicles' : 'houses';
  copyFileSync('public/models/' + folder + '/' + name + '.glb', outDir + '/models/' + name + '.glb');
}
