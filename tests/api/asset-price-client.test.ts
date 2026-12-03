import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const outputPath = path.join(repoRoot, 'src/lib/.tmp-asset-price-client-test.mjs');
let fetchAssetPriceQuote: (symbol: string, options?: { date?: string; market?: string }) => Promise<any>;
let fetchStockPrice: (symbol: string, options?: { date?: string; market?: string }) => Promise<number>;

before(async () => {
  const source = readFileSync(path.join(repoRoot, 'src/lib/api.ts'), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  });
  writeFileSync(outputPath, compiled.outputText);
  const client = await import(pathToFileURL(outputPath).href);
  fetchAssetPriceQuote = client.fetchAssetPriceQuote;
  fetchStockPrice = client.fetchStockPrice;
});

after(() => {
  rmSync(outputPath, { force: true });
});

const runWithFetch = async <T>(response: Response, callback: () => Promise<T>) => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  let requestedUrl = '';
  globalThis.window = { location: { origin: 'https://journal.local' } } as any;
  globalThis.fetch = async (input) => {
    requestedUrl = String(input);
    return response;
  };

  try {
    const result = await callback();
    return { result, requestedUrl };
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  }
};

const quote = {
  ok: true,
  price: 215.12,
  requestedDate: '2026-03-22',
  effectiveDate: '2026-03-20',
  market: 'us',
  symbol: 'AAPL',
  currency: 'USD',
  provider: 'Yahoo Finance',
};

test('detailed quote is returned and legacy fetchStockPrice still returns a number', async () => {
  const detailed = await runWithFetch(
    new Response(JSON.stringify(quote), { status: 200 }),
    () => fetchAssetPriceQuote('AAPL', { date: '2026-03-22', market: 'us' }),
  );
  assert.deepEqual(detailed.result, quote);
  const url = new URL(detailed.requestedUrl);
  assert.equal(url.searchParams.get('symbol'), 'AAPL');
  assert.equal(url.searchParams.get('date'), '2026-03-22');
  assert.equal(url.searchParams.get('market'), 'us');

  const legacy = await runWithFetch(
    new Response(JSON.stringify(quote), { status: 200 }),
    () => fetchStockPrice('AAPL', { date: '2026-03-22', market: 'us' }),
  );
  assert.equal(legacy.result, 215.12);

  const indexQuote = { ...quote, market: 'index', symbol: 'DXY', price: 104.25 };
  const index = await runWithFetch(
    new Response(JSON.stringify(indexQuote), { status: 200 }),
    () => fetchAssetPriceQuote('DXY', { date: '2026-03-22', market: 'index' }),
  );
  assert.equal(index.result.price, 104.25);
  assert.equal(new URL(index.requestedUrl).searchParams.get('market'), 'index');
});

test('client safely parses JSON, plain-text, HTML, and malformed error responses', async () => {
  await assert.rejects(
    runWithFetch(
      new Response(JSON.stringify({ error: '종가를 찾지 못했습니다.' }), { status: 404 }),
      () => fetchAssetPriceQuote('AAPL'),
    ),
    /종가를 찾지 못했습니다/,
  );

  await assert.rejects(
    runWithFetch(new Response('일시적인 조회 오류', { status: 503 }), () => fetchAssetPriceQuote('AAPL')),
    /일시적인 조회 오류/,
  );

  await assert.rejects(
    runWithFetch(new Response('<html>private upstream detail</html>', { status: 502 }), () => fetchAssetPriceQuote('AAPL')),
    (error: Error) => {
      assert.equal(error.message, '가격 조회 실패: 502');
      return true;
    },
  );

  await assert.rejects(
    runWithFetch(new Response('not json', { status: 200 }), () => fetchAssetPriceQuote('AAPL')),
    /가격 응답 형식이 올바르지 않습니다/,
  );
});
