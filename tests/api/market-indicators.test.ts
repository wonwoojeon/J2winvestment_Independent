import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

import { calculateWilderRsi } from '../../src/lib/marketIndicators.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const outputPath = path.join(repoRoot, 'src/lib/.tmp-market-indicators-api-test.mjs');
let api: typeof import('../../src/lib/api.ts');

before(async () => {
  const source = readFileSync(path.join(repoRoot, 'src/lib/api.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  });
  writeFileSync(outputPath, compiled.outputText);
  api = await import(pathToFileURL(outputPath).href);
});

after(() => {
  rmSync(outputPath, { force: true });
});

test('Wilder RSI handles known rising, falling, and flat series', () => {
  const rising = Array.from({ length: 15 }, (_, index) => index + 1);
  assert.equal(calculateWilderRsi(rising), 100);
  assert.equal(calculateWilderRsi([...rising].reverse()), 0);
  assert.equal(calculateWilderRsi(Array(15).fill(100)), 50);
  assert.equal(calculateWilderRsi(rising.slice(0, 14)), null);
});

test('Wilder RSI smooths averages after the first 14 changes', () => {
  const values = [...Array.from({ length: 15 }, (_, index) => index + 1), 14, 15];
  const rsi = calculateWilderRsi(values);
  assert.ok(rsi !== null);
  assert.ok(Math.abs(rsi - (18_300 / 196)) < 1e-10);
});

test('market indicators contain no random estimates or substitute symbols', () => {
  const source = readFileSync(path.join(repoRoot, 'src/lib/api.ts'), 'utf8');
  assert.doesNotMatch(source, /Math\.random/);
  assert.doesNotMatch(source, /DTWEXBGS|DTWEXB|alternative\.me/i);
  assert.doesNotMatch(source, /fearGreedIndex:\s*50/);
  assert.doesNotMatch(source, /21\.0조 달러 \(추정\)|780십억 달러 \(추정\)/);
});

test('failed market indicator lookups stay blank or undefined', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const requestedUrls: string[] = [];
  globalThis.window = { location: { origin: 'https://journal.local' } } as any;
  globalThis.fetch = async (input) => {
    requestedUrls.push(String(input));
    return new Response(JSON.stringify({ error: 'unavailable' }), { status: 500 });
  };

  try {
    assert.equal(await api.getFredM2MoneySupply('2026-03-23'), '');
    assert.deepEqual(await api.getMarginDebtData(), { marginDebt: '', marginRatio: '' });

    const result = await api.fetchComprehensivePsychologyData('2026-03-23');
    assert.equal(result.fearGreedIndex, undefined);
    assert.equal(result.m2MoneySupply, '');
    assert.equal(result.marginDebt, '');
    assert.equal(result.marginRatio, '');
    assert.equal(result.dxyIndex, undefined);
    assert.equal(result.sp500Rsi14, undefined);
    assert.equal(requestedUrls.some((url) => /alternative\.me|DTWEXB/i.test(url)), false);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  }
});
