import { cp, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist/web', { recursive: true });
await Promise.all([
  build({
    entryPoints: ['src/server.mjs', 'src/collector.mjs', 'src/export-registry.mjs', 'src/backup.mjs'],
    outdir: 'dist', outExtension: { '.js': '.mjs' }, bundle: true, format: 'esm',
    platform: 'node', packages: 'external', target: 'node24', logLevel: 'info',
  }),
  build({ entryPoints: ['web/app.mjs'], outfile: 'dist/web/app.js', bundle: true, format: 'esm', minify: true }),
  ...['index.html', 'style.css'].map(name => cp('web/' + name, 'dist/web/' + name)),
  ...['logo.svg', 'icon.svg'].map(name => cp('../../branding/' + name, 'dist/web/' + name)),
]);
