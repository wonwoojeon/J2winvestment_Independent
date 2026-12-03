import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const outDir = '.tmp-asset-price-runtime-test';
let handler: (req: { method?: string; url?: string }, res: unknown) => Promise<void>;

before(async () => {
  const compile = spawnSync(
    'npx',
    [
      'tsc',
      'api/asset-price.ts',
      '--outDir',
      outDir,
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
  assert.equal(compile.status, 0, `compile stdout:\n${compile.stdout}\ncompile stderr:\n${compile.stderr}`);

  const moduleUrl = pathToFileURL(path.join(repoRoot, outDir, 'api/asset-price.js')).href;
  handler = (await import(moduleUrl)).default;
});

after(() => {
  rmSync(path.join(repoRoot, outDir), { recursive: true, force: true });
});

const createResponse = () => {
  const res = {
    headers: {} as Record<string, string>,
    statusCode: 0,
    body: undefined as any,
    ended: false,
    setHeader(name: string, value: string) {
      res.headers[name] = value;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
    end() {
      res.ended = true;
    },
  };
  return res;
};

const yahooPayload = (
  timestamps: number[],
  closes: Array<number | null>,
  currency = 'USD',
  exchangeTimezoneName = 'America/New_York',
) => ({
  chart: {
    result: [{
      meta: { currency, exchangeTimezoneName },
      timestamp: timestamps,
      indicators: { quote: [{ close: closes }] },
    }],
    error: null,
  },
});

const asYahooResponse = (payload: unknown) => new Response(JSON.stringify(payload), {
  status: 200,
  headers: { 'content-type': 'application/json' },
});

const runWithFetch = async (
  fetchMock: typeof fetch,
  url: string,
) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  const res = createResponse();
  try {
    await handler({ method: 'GET', url }, res);
    return res;
  } finally {
    globalThis.fetch = originalFetch;
  }
};

test('US quotes use raw closes and fall back to the prior trading day', async () => {
  const requestedUrls: string[] = [];
  const res = await runWithFetch(async (input) => {
    requestedUrls.push(String(input));
    return asYahooResponse(yahooPayload(
      [Date.UTC(2026, 2, 20, 13, 30) / 1000, Date.UTC(2026, 2, 23, 13, 30) / 1000],
      [215.12, 221.45],
    ));
  }, '/api/asset-price?symbol=AAPL&date=2026-03-22&market=us');

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    ok: true,
    symbol: 'AAPL',
    market: 'us',
    price: 215.12,
    requestedDate: '2026-03-22',
    effectiveDate: '2026-03-20',
    currency: 'USD',
    provider: 'Yahoo Finance',
  });
  assert.match(res.headers['Cache-Control'], /s-maxage=300/);
  const yahooUrl = new URL(requestedUrls[0]);
  assert.equal(yahooUrl.hostname, 'query2.finance.yahoo.com');
  assert.equal(yahooUrl.pathname, '/v8/finance/chart/AAPL');
  assert.equal(yahooUrl.searchParams.get('interval'), '1d');
  assert.equal(yahooUrl.searchParams.get('events'), 'history');
});

test('KR quotes try KQ after KS has no data and use exchange-timezone dates', async () => {
  const requestedSymbols: string[] = [];
  const res = await runWithFetch(async (input) => {
    const url = new URL(String(input));
    requestedSymbols.push(url.pathname.split('/').pop() || '');
    if (requestedSymbols.length === 1) {
      return asYahooResponse({ chart: { result: null, error: { code: 'Not Found' } } });
    }
    return asYahooResponse(yahooPayload(
      [Date.UTC(2026, 2, 22, 15, 0) / 1000],
      [71_200],
      'KRW',
      'Asia/Seoul',
    ));
  }, '/api/asset-price?symbol=005930&date=2026-03-23&market=kr');

  assert.equal(res.statusCode, 200);
  assert.deepEqual(requestedSymbols, ['005930.KS', '005930.KQ']);
  assert.equal(res.body.effectiveDate, '2026-03-23');
  assert.equal(res.body.price, 71_200);
  assert.equal(res.body.currency, 'KRW');
});

test('crypto BTC is normalized to the Yahoo BTC-USD chart symbol', async () => {
  let requestedUrl = '';
  const res = await runWithFetch(async (input) => {
    requestedUrl = String(input);
    return asYahooResponse(yahooPayload([Date.UTC(2026, 2, 23) / 1000], [68_000], 'USD', 'UTC'));
  }, '/api/asset-price?symbol=BTC&date=2026-03-23&market=crypto');

  assert.equal(res.statusCode, 200);
  assert.equal(new URL(requestedUrl).pathname, '/v8/finance/chart/BTC-USD');
  assert.equal(res.body.symbol, 'BTC');
});

test('index DXY aliases use only the DX-Y.NYB Yahoo chart symbol', async () => {
  for (const symbol of ['DXY', 'DX-Y.NYB']) {
    let requestedUrl = '';
    const res = await runWithFetch(async (input) => {
      requestedUrl = String(input);
      return asYahooResponse(yahooPayload([Date.UTC(2026, 2, 23) / 1000], [104.25]));
    }, `/api/asset-price?symbol=${encodeURIComponent(symbol)}&date=2026-03-23&market=index`);

    assert.equal(res.statusCode, 200);
    assert.equal(new URL(requestedUrl).pathname, '/v8/finance/chart/DX-Y.NYB');
    assert.equal(res.body.market, 'index');
    assert.equal(res.body.price, 104.25);
  }

  let fetchCount = 0;
  const invalidRes = await runWithFetch(async () => {
    fetchCount += 1;
    return asYahooResponse({});
  }, '/api/asset-price?symbol=SPX&date=2026-03-23&market=index');
  assert.equal(invalidRes.statusCode, 400);
  assert.equal(fetchCount, 0);
});

test('invalid symbols fail before Yahoo and upstream errors stay safe and Korean', async () => {
  let fetchCount = 0;
  const invalidRes = await runWithFetch(async () => {
    fetchCount += 1;
    return asYahooResponse({});
  }, '/api/asset-price?symbol=AAPL%3BDROP&date=2026-03-23&market=us');
  assert.equal(invalidRes.statusCode, 400);
  assert.equal(fetchCount, 0);

  const errorRes = await runWithFetch(async () =>
    new Response('upstream secret diagnostic', { status: 500 }),
  '/api/asset-price?symbol=AAPL&date=2026-03-23&market=us');
  assert.equal(errorRes.statusCode, 502);
  assert.match(errorRes.body.error, /시세 제공처/);
  assert.equal(errorRes.body.error.includes('secret'), false);
});
