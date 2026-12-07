#!/usr/bin/env node
// Builds the packaged server for the OS it runs on (PLAN.md §17), after `pnpm build`:
//
//   release/server/app/       texte-distant.cjs + node(.exe) + dock/ + profiles/
//                             (content of the Windows installer and of the .deb)
//   release/server/portable/  texte-distant(.exe), a single executable, + dock/ + profiles/
//
// The server is bundled by esbuild into one CommonJS file; the single executable is a Node
// "single executable application" (SEA) made from the Node running this script.
//
//   node packaging/build-server.js
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const out = path.join(root, 'release', 'server');
const appDir = path.join(out, 'app');
const portableDir = path.join(out, 'portable');
const windows = process.platform === 'win32';
const exe = (name) => (windows ? `${name}.exe` : name);

const dockDir = path.join(root, 'packages', 'dock', 'dist', 'browser');
if (!existsSync(path.join(dockDir, 'index.html'))) {
  console.error('Dock build missing: run `pnpm build` first.');
  process.exit(1);
}
const { version } = JSON.parse(
  readFileSync(path.join(root, 'packages', 'server', 'package.json'), 'utf8'),
);

rmSync(out, { recursive: true, force: true });
mkdirSync(appDir, { recursive: true });
mkdirSync(portableDir, { recursive: true });

// 1. One CommonJS file: Node SEA only runs CommonJS. `TEXTE_DISTANT_BUNDLE` tells the server
//    its version and where its files are (src/app-files.ts); `__dirname` is the folder of the
//    executable in a SEA.
const bundle = path.join(appDir, 'texte-distant.cjs');
await build({
  entryPoints: [path.join(root, 'packages', 'server', 'src', 'index.ts')],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  conditions: ['source'],
  // Optional native speed-ups of `ws`, loaded in a try/catch.
  external: ['bufferutil', 'utf-8-validate'],
  banner: {
    js: `var TEXTE_DISTANT_BUNDLE = { version: ${JSON.stringify(version)}, dir: __dirname };`,
  },
  // `import.meta.url` is only read when run from the repository (src/app-files.ts).
  logOverride: { 'empty-import-meta': 'silent' },
  legalComments: 'external',
  logLevel: 'warning',
});

// 2. Files next to the program, in both forms, with its licence and those of what it contains.
const legal = `${bundle}.LEGAL.txt`;
const nodeLicense = [
  path.join(path.dirname(process.execPath), 'LICENSE'),
  path.join(path.dirname(process.execPath), '..', 'LICENSE'),
].find((file) => existsSync(file));
const licences = [
  '# Node.js\n',
  nodeLicense
    ? readFileSync(nodeLicense, 'utf8')
    : 'MIT — https://github.com/nodejs/node/blob/main/LICENSE\n',
  '\n# Bundled packages\n',
  existsSync(legal) ? readFileSync(legal, 'utf8') : '',
].join('');
rmSync(legal, { force: true });
for (const dir of [appDir, portableDir]) {
  writeFileSync(path.join(dir, 'THIRD-PARTY-LICENSES.txt'), licences);
  cpSync(path.join(root, 'LICENSE'), path.join(dir, 'LICENSE'));
  cpSync(dockDir, path.join(dir, 'dock'), { recursive: true });
  cpSync(path.join(root, 'profiles'), path.join(dir, 'profiles'), {
    recursive: true,
    filter: (source) => !source.endsWith('README.md'),
  });
}
const runtime = path.join(appDir, exe('node'));
cpSync(process.execPath, runtime);
chmodSync(runtime, 0o755);

// 3. Single executable: the Node binary with the bundle injected.
const work = path.join(out, 'sea');
mkdirSync(work);
const seaConfig = path.join(work, 'sea-config.json');
const blob = path.join(work, 'sea.blob');
writeFileSync(
  seaConfig,
  JSON.stringify({ main: bundle, output: blob, disableExperimentalSEAWarning: true }),
);
execFileSync(process.execPath, ['--experimental-sea-config', seaConfig], { stdio: 'inherit' });
const single = path.join(portableDir, exe('texte-distant'));
cpSync(process.execPath, single);
chmodSync(single, 0o755);
const { inject } = require('postject');
await inject(single, 'NODE_SEA_BLOB', readFileSync(blob), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
});
rmSync(work, { recursive: true });

// 4. Both forms start and tell their version.
for (const command of [
  [runtime, bundle, '--version'],
  [single, '--version'],
]) {
  const shown = execFileSync(command[0], command.slice(1), { encoding: 'utf8' }).trim();
  if (shown !== version) throw new Error(`${command.join(' ')} → "${shown}", not ${version}`);
}
console.log(`Server ${version} packaged in ${path.relative(root, out)}`);
