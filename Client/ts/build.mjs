import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'urlist',
  target: 'es2022',
  outfile: '../wwwroot/js/app/urlist.js',
  logLevel: 'info',
});
