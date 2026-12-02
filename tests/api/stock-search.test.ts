import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const outDir = '.tmp-stock-search-runtime-test';
let moduleUrl = '';
let importId = 0;

type Handler = (req: { method?: string; url?: string }, res: any) => Promise<void>;

before(async () => {
  const compile = spawnSync(
    'npx',
    [
      'tsc',
      'api/stock-search.ts',
      '--rootDir',
      '.',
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
  moduleUrl = pathToFileURL(path.join(repoRoot, outDir, 'api/stock-search.js')).href;
});

after(() => {
  rmSync(path.join(repoRoot, outDir), { recursive: true, force: true });
});

const loadHandler = async (): Promise<Handler> => {
  importId += 1;
  return (await import(`${moduleUrl}?test=${importId}`)).default;
};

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

const request = async (handler: Handler, url: string, method = 'GET') => {
  const res = createResponse();
  await handler({ method, url }, res);
  return res;
};

const withFetch = async <T>(fetchMock: typeof fetch, run: () => Promise<T>) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
};

// Numeric character references keep this fixture ASCII, whose bytes are identical in EUC-KR.
const asEntities = (value: string) => Array.from(value, (character) => {
  const codePoint = character.codePointAt(0) || 0;
  return codePoint > 127 ? `&#${codePoint};` : character;
}).join('');

const stockRows: Array<[string, string, string]> = [
  ['<b>삼성전자</b>', '유가', '005930'],
  ['삼성전자우', '코스피', '005935'],
  ['한국삼성전자', '코스피', '999000'],
  ['삼성물산', '코스피', '028260'],
  ['삼성&amp;테스트', '코스피', '111111'],
  ['코스닥기업', '코스닥', '222222'],
  ['코넥스기업', '코넥스', '123456'],
  ['유효하지않은코드', '코스피', '12345'],
  ['영문코드', '코스피', 'ABC123'],
];

const tableHtml = (rows: Array<[string, string, string]>) => `<html><body><table>
${rows.map(([name, market, code]) => `<tr><td>${asEntities(name)}</td><td>${asEntities(market)}</td><td>${code}</td><td>ignored</td></tr>`).join('\n')}
</table></body></html>`;
const fixtureHtml = tableHtml(stockRows);
const krxResponse = (html = fixtureHtml) => new Response(Buffer.from(html, 'ascii'), {
  status: 200,
  headers: { 'Content-Type': 'text/html; charset=euc-kr' },
});

test('company search decodes HTML and ranks exact, prefix, then other name matches', async () => {
  const handler = await loadHandler();
  let requestedUrl = '';
  const res = await withFetch((async (input) => {
    requestedUrl = String(input);
    return krxResponse();
  }) as typeof fetch, () => request(handler, `/api/stock-search?q=${encodeURIComponent('삼성전자')}`));

  assert.equal(requestedUrl, 'https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    ok: true,
    query: '삼성전자',
    items: [
      { symbol: '005930', code: '005930', name: '삼성전자', market: 'KOSPI' },
      { symbol: '005935', code: '005935', name: '삼성전자우', market: 'KOSPI' },
      { symbol: '999000', code: '999000', name: '한국삼성전자', market: 'KOSPI' },
    ],
    provider: 'KRX',
  });
  assert.match(res.headers['Cache-Control'], /s-maxage=86400/);
});

test('code search uses startsWith and returns KOSDAQ and KONEX market labels', async () => {
  const handler = await loadHandler();
  await withFetch((async () => krxResponse()) as typeof fetch, async () => {
    const prefixRes = await request(handler, '/api/stock-search?q=00593');
    assert.deepEqual(prefixRes.body.items.map((item: any) => item.code), ['005930', '005935']);

    const kosdaqRes = await request(handler, '/api/stock-search?q=222222');
    assert.deepEqual(kosdaqRes.body.items, [
      { symbol: '222222', code: '222222', name: '코스닥기업', market: 'KOSDAQ' },
    ]);

    const konexRes = await request(handler, '/api/stock-search?q=123456');
    assert.deepEqual(konexRes.body.items, [
      { symbol: '123456', code: '123456', name: '코넥스기업', market: 'KONEX' },
    ]);
  });
});

test('entities are decoded once and non-six-digit codes are excluded', async () => {
  const handler = await loadHandler();
  await withFetch((async () => krxResponse()) as typeof fetch, async () => {
    const entityRes = await request(handler, `/api/stock-search?q=${encodeURIComponent('삼성&테스트')}`);
    assert.deepEqual(entityRes.body.items, [
      { symbol: '111111', code: '111111', name: '삼성&테스트', market: 'KOSPI' },
    ]);

    const shortCodeRes = await request(handler, `/api/stock-search?q=${encodeURIComponent('유효하지않은코드')}`);
    assert.deepEqual(shortCodeRes.body.items, []);
    const alphaCodeRes = await request(handler, `/api/stock-search?q=${encodeURIComponent('영문코드')}`);
    assert.deepEqual(alphaCodeRes.body.items, []);
  });
});

test('validation, OPTIONS, and 405 responses do not call KRX', async () => {
  const handler = await loadHandler();
  let fetchCount = 0;
  await withFetch((async () => {
    fetchCount += 1;
    return krxResponse();
  }) as typeof fetch, async () => {
    assert.equal((await request(handler, '/api/stock-search')).statusCode, 400);
    assert.equal((await request(handler, '/api/stock-search?q=%20%20')).statusCode, 400);
    assert.equal((await request(handler, `/api/stock-search?q=${encodeURIComponent('가'.repeat(41))}`)).statusCode, 400);

    const optionsRes = await request(handler, '/api/stock-search', 'OPTIONS');
    assert.equal(optionsRes.statusCode, 204);
    assert.equal(optionsRes.ended, true);

    const postRes = await request(handler, '/api/stock-search', 'POST');
    assert.equal(postRes.statusCode, 405);
    assert.equal(postRes.headers.Allow, 'GET, OPTIONS');
  });
  assert.equal(fetchCount, 0);
});

test('upstream failures use the bundled KRX snapshot and cache the successful fallback', async () => {
  const handler = await loadHandler();
  let fetchCount = 0;
  await withFetch((async () => {
    fetchCount += 1;
    return new Response('secret upstream diagnostic', { status: 500 });
  }) as typeof fetch, async () => {
    const fallbackRes = await request(handler, '/api/stock-search?q=005930');
    assert.equal(fallbackRes.statusCode, 200);
    assert.equal(fallbackRes.body.provider, 'KRX');
    assert.deepEqual(fallbackRes.body.items, [
      { symbol: '005930', code: '005930', name: '삼성전자', market: 'KOSPI' },
    ]);
    assert.equal(JSON.stringify(fallbackRes.body).includes('secret'), false);

    const cachedRes = await request(handler, '/api/stock-search?q=005930');
    assert.equal(cachedRes.statusCode, 200);
  });
  assert.equal(fetchCount, 1);
});

test('24-hour cache deduplicates concurrent requests and refreshes after expiry', async () => {
  const handler = await loadHandler();
  const originalNow = Date.now;
  let now = 1_000_000;
  let fetchCount = 0;
  let releaseFirst = () => {};
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  try {
    Date.now = () => now;
    await withFetch((async () => {
      fetchCount += 1;
      if (fetchCount === 1) await firstGate;
      return krxResponse();
    }) as typeof fetch, async () => {
      const first = request(handler, '/api/stock-search?q=005930');
      const second = request(handler, '/api/stock-search?q=222222');
      assert.equal(fetchCount, 1);
      releaseFirst();
      const [firstRes, secondRes] = await Promise.all([first, second]);
      assert.equal(firstRes.statusCode, 200);
      assert.equal(secondRes.statusCode, 200);

      now += 23 * 60 * 60 * 1000;
      await request(handler, '/api/stock-search?q=123456');
      assert.equal(fetchCount, 1);

      now += 2 * 60 * 60 * 1000;
      await request(handler, '/api/stock-search?q=028260');
      assert.equal(fetchCount, 2);
    });
  } finally {
    Date.now = originalNow;
  }
});

test('search results are name-sorted within a rank and limited to 12', async () => {
  const handler = await loadHandler();
  const manyRows: Array<[string, string, string]> = Array.from({ length: 15 }, (_, index) => [
    `삼성기업${String(index).padStart(2, '0')}`,
    '코스피',
    String(900000 + index),
  ]);
  const res = await withFetch(
    (async () => krxResponse(tableHtml(manyRows))) as typeof fetch,
    () => request(handler, `/api/stock-search?q=${encodeURIComponent('삼성')}`),
  );

  assert.equal(res.body.items.length, 12);
  const names = res.body.items.map((item: any) => item.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'ko')));
  assert.equal(res.body.items.every((item: any) => /^\d{6}$/.test(item.symbol)), true);
});
