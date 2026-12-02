// Bundles the TypeScript rewrite into plain scripts that the C# app loads.
//   src/client/index.ts -> Client/wwwroot/ts/urlist.js     (window.urlist, loaded by Client/wwwroot/index.html)
//   src/api/index.ts    -> Api/ts/urlist-api.js            (globalThis.urlistApi, loaded by the Api in-process)
import { build } from 'esbuild';

const common = { bundle: true, format: 'iife', target: 'es2020', sourcemap: true, logLevel: 'info' };

await Promise.all([
  build({ ...common, entryPoints: ['src/client/index.ts'], outfile: '../Client/wwwroot/ts/urlist.js', globalName: 'urlist', platform: 'browser' }),
  build({ ...common, entryPoints: ['src/api/index.ts'], outfile: '../Api/ts/urlist-api.js', globalName: 'urlistApi', platform: 'neutral' }),
]);
