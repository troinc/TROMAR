import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const outDir = resolve(root, 'node_modules/.cache/tromar-tests');
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, 'engine.test.mjs');

await build({
  entryPoints: [resolve(root, 'tests/engine.test.mjs')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: outFile,
  external: ['@dimforge/rapier3d-compat', 'three'],
});

execFileSync(process.execPath, ['--test', outFile], { cwd: root, stdio: 'inherit' });
