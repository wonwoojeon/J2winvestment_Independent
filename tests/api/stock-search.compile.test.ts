import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

test('stock search handler compiles with Vercel NodeNext module resolution', () => {
  const result = spawnSync(
    'npx',
    [
      'tsc',
      'api/stock-search.ts',
      '--noEmit',
      '--module',
      'NodeNext',
      '--target',
      'ES2022',
      '--moduleResolution',
      'nodenext',
      '--esModuleInterop',
      '--skipLibCheck',
      '--pretty',
      'false',
    ],
    { cwd: repoRoot, encoding: 'utf8' },
  );

  assert.equal(result.status, 0, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
});
