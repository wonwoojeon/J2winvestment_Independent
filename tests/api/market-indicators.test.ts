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

test('indicator provenance preserves actual source dates and excludes future CNN values', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  globalThis.window = { location: { origin: 'https://journal.local' } } as any;

  const sp500Observations = Array.from({ length: 15 }, (_, index) => ({
    date: `2026-03-${String(index + 1).padStart(2, '0')}`,
    value: String(100 + index),
  }));
  sp500Observations.push({ date: '2026-03-23', value: '.' });
  const fredObservations: Record<string, Array<{ date: string; value: string }>> = {
    M2SL: [{ date: '2026-02-01', value: '21500' }],
    VIXCLS: [
      { date: '2026-03-23', value: '.' },
      { date: '2026-03-20', value: '20.123' },
    ],
    DGS10: [{ date: '2026-03-20', value: '4.254' }],
    BAMLH0A0HYM2: [{ date: '2026-03-19', value: '3.456' }],
    GDPNOW: [{ date: '2026-03-18', value: '2.34' }],
    UNRATE: [{ date: '2026-02-01', value: '4.4' }],
    SP500: sp500Observations,
  };

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'r.jina.ai') {
      return new Response(JSON.stringify({
        fear_and_greed_historical: {
          data: [
            { x: Date.parse('2026-03-21T00:30:00Z'), y: 41.6 },
            { x: Date.parse('2026-03-23T12:00:00Z'), y: 99 },
          ],
        },
        put_call_options: {
          data: [
            { x: Date.parse('2026-03-22T01:30:00Z'), y: 0.876 },
            { x: Date.parse('2026-03-24T12:00:00Z'), y: 9.99 },
          ],
        },
      }), { status: 200 });
    }
    if (url.pathname === '/api/fred') {
      const seriesId = url.searchParams.get('series_id') || '';
      return new Response(JSON.stringify({ observations: fredObservations[seriesId] || [] }), { status: 200 });
    }
    if (url.pathname === '/api/asset-price') {
      return new Response(JSON.stringify({
        price: 104.25,
        requestedDate: '2026-03-23',
        effectiveDate: '2026-03-20',
        market: 'index',
        symbol: 'DXY',
        currency: 'USD',
        provider: 'Yahoo Finance',
      }), { status: 200 });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  try {
    const result = await api.fetchComprehensivePsychologyData('2026-03-23');
    assert.equal(result.fearGreedIndex, 42);
    assert.equal(result.putCallRatio, '0.88');
    assert.equal(result.m2MoneySupply, '21.5조 달러');
    assert.equal(result.dxyIndex, '104.25');
    assert.equal(result.sp500Rsi14, '100.0');
    assert.deepEqual(result.indicatorProvenance, {
      fearGreedIndex: { effectiveDate: '2026-03-20', source: 'CNN' },
      putCallRatio: { effectiveDate: '2026-03-21', source: 'CNN' },
      m2MoneySupply: { effectiveDate: '2026-02-01', source: 'FRED' },
      vixIndex: { effectiveDate: '2026-03-20', source: 'FRED' },
      us10yYield: { effectiveDate: '2026-03-20', source: 'FRED' },
      highYieldSpread: { effectiveDate: '2026-03-19', source: 'FRED' },
      gdpNow: { effectiveDate: '2026-03-18', source: 'FRED' },
      dxyIndex: { effectiveDate: '2026-03-20', source: 'Yahoo Finance' },
      unemploymentRate: { effectiveDate: '2026-02-01', source: 'FRED' },
      sp500Rsi14: { effectiveDate: '2026-03-15', source: 'FRED' },
    });
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  }
});

test('future-only CNN values and empty observations produce no values or provenance', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  globalThis.window = { location: { origin: 'https://journal.local' } } as any;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'r.jina.ai') {
      return new Response(JSON.stringify({
        fear_and_greed_historical: {
          data: [{ x: Date.parse('2026-03-23T12:00:00Z'), y: 99 }],
        },
        put_call_options: {
          data: [{ x: Date.parse('2026-03-23T12:00:00Z'), y: 9.99 }],
        },
      }), { status: 200 });
    }
    if (url.pathname === '/api/fred') {
      return new Response(JSON.stringify({ observations: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'unavailable' }), { status: 404 });
  };

  try {
    const result = await api.fetchComprehensivePsychologyData('2026-03-23');
    assert.equal(result.fearGreedIndex, undefined);
    assert.equal(result.putCallRatio, undefined);
    assert.equal(result.m2MoneySupply, '');
    assert.equal(result.vixIndex, undefined);
    assert.equal(result.dxyIndex, undefined);
    assert.equal(result.sp500Rsi14, undefined);
    assert.deepEqual(result.indicatorProvenance, {});
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  }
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
    assert.deepEqual(result.indicatorProvenance, {});
    assert.equal(requestedUrls.some((url) => /alternative\.me|DTWEXB/i.test(url)), false);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  }
});
