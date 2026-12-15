// Bundles src/ + three.js into one self-contained HTML file (dist/the-fog-shift.html)
// so the game runs by double-clicking, with no server and no network.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({
  entryPoints: [join(root, 'src/main.js')], bundle: true, format: 'iife', minify: true, write: false,
  alias: { three: join(root, 'vendor/three.module.js') }, target: 'es2020', legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(root, 'styles.css'), 'utf8');
let html = readFileSync(join(root, 'index.html'), 'utf8')
  .replace(/\s*<!-- three.js is vendored[^\n]*\n\s*<script type="importmap">[^\n]*<\/script>/, '')
  .replace('<link rel="stylesheet" href="styles.css" />', () => `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="src/main.js"></script>', () => `<script>\n${js}\n</script>`);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/the-fog-shift.html'), html);
console.log('dist/the-fog-shift.html', (html.length / 1024).toFixed(0) + ' KB');
