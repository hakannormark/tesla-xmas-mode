import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';

// Compile the reference directly from Git so later changes cannot drift into A.
const reference = '7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0';
const root = mkdtempSync(resolve('.winter-reference-'));
try {
  const archive = execFileSync('git', ['archive', reference, 'src', 'index.html', 'klassisk.html'], {
    maxBuffer: 64 * 1024 * 1024,
  });
  execFileSync('tar', ['-xf', '-', '-C', root], { input: archive });
  const original = resolve(root, 'original.html');
  writeFileSync(original, readFileSync(resolve(root, 'index.html'), 'utf8'));
  await build({
    root, configFile: false, publicDir: false, base: './',
    build: {
      outDir: resolve('dist'), emptyOutDir: false, assetsDir: 'reference',
      rollupOptions: { input: original },
    },
  });
} finally {
  rmSync(root, { recursive: true, force: true });
}

const switcher = readFileSync('version-switch.js', 'utf8');
for (const name of ['index', 'original']) {
  const path = 'dist/' + name + '.html';
  let html = readFileSync(path, 'utf8');
  if (name === 'original') {
    html = html.replace('<body>', '<body data-original-world>')
      .replace('<head>', '<head><meta name="robots" content="noindex">');
    if (!html.includes('data-original-world')) throw new Error('Missing original world marker');
  }
  writeFileSync(path, html.replace('</body>', () => `<script>
${switcher}
</script></body>`));
}

// Optional development comparison on a dedicated preview host.
if (process.argv.includes('--preview')) {
  function installComparison(input, directory, next, label) {
    const html = readFileSync(input, 'utf8').replace(switcher, '')
      .replace('<head>', '<head><base href="/"><meta name="robots" content="noindex">')
      .replace('</body>', `<script>
        window.addEventListener('DOMContentLoaded', () => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'glass-pill';
          button.textContent = '${label}';
          button.onclick = () => {
            const url = new URL(location.href);
            url.pathname = '${next}';
            if (document.querySelector('.demo-pill:not([hidden])')) url.searchParams.set('demo', '1');
            else url.searchParams.delete('demo');
            location.assign(url);
          };
          document.querySelector('.drive-actions')?.prepend(button);
        });
      </script></body>`);
    mkdirSync(directory, { recursive: true });
    writeFileSync(directory + '/index.html', html);
  }

  installComparison('dist/index.html', 'dist/dev', '/dev/original/', 'Visa original');
  installComparison('dist/original.html', 'dist/dev/original', '/dev/', 'Visa vinter');
  writeFileSync('dist/index.html', '<meta http-equiv="refresh" content="0;url=/dev/">');
  rmSync('dist/original.html');
}
