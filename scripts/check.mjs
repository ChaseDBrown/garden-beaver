import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nodeBin = process.execPath;
const localBin = (name) => resolve(root, 'node_modules', '.bin', name);

const steps = [
  [localBin('tsc'), ['--noEmit']],
  [localBin('tsc'), ['-p', 'tsconfig.e2e.json', '--noEmit']],
  [localBin('eslint'), ['.', '--max-warnings=0']],
  [nodeBin, ['scripts/check-glossary.mjs']],
  [nodeBin, ['scripts/check-css-duplicates.mjs']],
  ['python3', ['-B', 'scripts/gen-zone7-catalog.py', '--check']],
  ['python3', ['-B', 'scripts/gen-ornamental-cultivars.py', '--check']],
  [
    localBin('vitest'),
    ['run', '--reporter=dot'],
    { NODE_OPTIONS: '--no-warnings=ExperimentalWarning' },
  ],
];

for (const [cmd, args, extraEnv] of steps) {
  execFileSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
  });
}
