import { expect, test, type Page } from '@playwright/test';
import { loadEnv } from 'vite';

const env = loadEnv('development', process.cwd(), '');
const supabaseOrigin = new URL(env.VITE_SUPABASE_URL).origin;
const projectRef = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0];

const user = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'owner@j2winvestment.com',
  user_metadata: { full_name: 'J2W Owner' },
};

const journalRows = [
  {
    id: 'journal-1', user_id: user.id, date: '2026-12-01', total_assets: 58320000, evaluation: 0,
    exchange_rate: 1400, foreign_stocks: [{ id: 'us-1', symbol: 'TSLA', quantity: 4, price: 350 }],
    domestic_stocks: [{ id: 'kr-1', symbol: '005930', quantity: 2, price: 103400 }],
    cryptocurrency: [{ id: 'crypto-1', symbol: 'BTC', quantity: 0.15, price: 91000 }],
    cash: { krw: 3000000, usd: 1200 }, trades: 'TSLA 분할 매수',
    psychology_check: {
      fearGreedIndex: 42, vixIndex: '18.2', gdpNow: '2.7%',
      indicatorProvenance: {
        fearGreedIndex: { effectiveDate: '2026-11-28', source: 'CNN' },
        vixIndex: { effectiveDate: '2026-12-01', source: 'FRED' },
        gdpNow: { effectiveDate: '2026-11-25', source: 'FRED' },
      },
    },
    bull_market_checklist: [{ id: 'bull-1', text: '계획된 가격인가?', checked: false }], bear_market_checklist: [],
    market_issues: '변동성 확대에 대비', memo: [{ text: '핵심 시나리오를 유지한다.', isImportant: true, importantTag: '원칙' }],
    plan_text: '분할 매수', execution_text: '계획대로 실행', deviation_reason: '', plan_status: 'executed',
  },
  {
    id: 'journal-2', user_id: user.id, date: '2026-11-01', total_assets: 51000000, evaluation: 0,
    foreign_stocks: [{ id: 'old-us-1', symbol: 'TSLA', quantity: 9, price: 330 }, { id: 'old-us-2', symbol: 'AAPL', quantity: 12, price: 250 }],
    domestic_stocks: [], cryptocurrency: [], cash: { krw: 2000000, usd: 1000 }, trades: '',
    psychology_check: { fearGreedIndex: 55 }, bull_market_checklist: [], bear_market_checklist: [], memo: [],
  },
];

async function mockRuntime(page: Page, authenticated = true) {
  const quoteRequests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  if (authenticated) {
    await page.addInitScript(({ key, mockUser }) => {
      localStorage.setItem(key, JSON.stringify({
        access_token: 'mock-access-token', refresh_token: 'mock-refresh-token', token_type: 'bearer',
        expires_at: Math.floor(Date.now() / 1000) + 86400, expires_in: 86400, user: mockUser,
      }));
    }, { key: `sb-${projectRef}-auth-token`, mockUser: user });
  }

  await page.route(`${supabaseOrigin}/**`, async (route) => {
    const url = route.request().url();
    const json = (body: unknown, status = 200) => route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(body),
    });
    if (url.includes('/auth/v1/user')) return json({ user });
    if (url.includes('/auth/v1/token')) return json({ access_token: 'mock-access-token', token_type: 'bearer', expires_in: 86400, user });
    if (url.includes('/rest/v1/investment_journals')) return json(journalRows);
    if (url.includes('/rest/v1/user_profiles')) return json({ id: 'profile-1', user_id: user.id, nickname: 'J2W', created_at: '2026-01-01', updated_at: '2026-01-01' });
    if (url.includes('/rest/v1/journal_ai_cache')) return json(null);
    if (url.includes('/rest/v1/investment_scenarios')) return json([
      {
        id: 'scenario-1', user_id: user.id, title: '반도체 공급 과잉 완화 시나리오',
        hypothesis: '재고 정상화가 이어지면 실적 기대치가 회복된다.',
        trigger: '주간 출하량과 가격 반등을 확인한다.', invalidation: '재고가 두 분기 연속 증가하면 중단한다.',
        status: 'open', created_at: '2026-11-16T00:00:00Z', updated_at: '2026-11-16T00:00:00Z',
      },
    ]);
    return json([]);
  });

  await page.route('**/api/market-analysis-watchlist**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ items: [], generatedAt: new Date().toISOString() }),
  }));

  await page.route('**/api/stock-search**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      ok: true,
      query: '삼성전자',
      items: [
        { symbol: '005930', code: '005930', name: '삼성전자', market: 'KOSPI' },
        { symbol: '005935', code: '005935', name: '삼성전자우', market: 'KOSPI' },
      ],
      provider: 'KRX',
    }),
  }));

  await page.route('**/api/asset-price**', async (route) => {
    const url = new URL(route.request().url());
    quoteRequests.push(url.search);
    const symbol = url.searchParams.get('symbol') || '';
    const market = url.searchParams.get('market') || 'us';
    const date = url.searchParams.get('date') || '2026-12-01';
    const price = market === 'kr' ? 103400 : symbol === 'BTC' ? 91350 : symbol === 'AAPL' ? 278.4 : 350.25;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, symbol, market, price, requestedDate: date, effectiveDate: date, currency: market === 'kr' ? 'KRW' : 'USD', provider: 'Mock Quote' }),
    });
  });

  await page.route('**/api/fred**', (route) => {
    const url = new URL(route.request().url());
    const count = url.searchParams.get('series_id') === 'SP500' ? 30 : 1;
    const observations = Array.from({ length: count }, (_, index) => ({ date: `2026-11-${String((index % 28) + 1).padStart(2, '0')}`, value: String(100 + index) }));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ observations }) });
  });
  await page.route('https://api.exchangerate-api.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rates: { KRW: 1400 } }) }));
  await page.route('https://r.jina.ai/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fear_and_greed_historical: { data: [{ x: Date.parse('2026-11-01'), y: 42 }] }, put_call_options: { data: [{ x: Date.parse('2026-11-01'), y: 0.9 }] } }) }));

  return { quoteRequests, errors };
}

test('desktop terminal dashboard and automatic journal inputs work end to end', async ({ page }, testInfo) => {
  const runtime = await mockRuntime(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: '투자 대시보드' })).toBeVisible();
  await expect(page.getByText('J2W INVESTMENT', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('dashboard-desktop.png'), fullPage: true, animations: 'disabled' });

  await page.getByRole('button', { name: '새 일지 작성', exact: true }).click();
  await expect(page.getByRole('heading', { name: '새 투자일지 작성' })).toBeVisible();
  const usPrice = page.locator('input[name^="us-"][name$="-price"]').first();
  const krPrice = page.locator('input[name^="kr-"][name$="-price"]').first();
  const cryptoPrice = page.locator('input[name^="crypto-"][name$="-price"]').first();
  await expect(usPrice).toHaveValue('350.25');
  await expect(krPrice).toHaveValue('103400');
  await expect(cryptoPrice).toHaveValue('91350');
  await expect(page.locator('input[name^="us-"][name$="-quantity"]').first()).toHaveValue('4');

  await page.locator('input[type="date"]').fill('2026-11-26');
  await expect.poll(() => runtime.quoteRequests.filter((query) => query.includes('2026-11-26')).length).toBeGreaterThanOrEqual(3);

  await page.getByRole('button', { name: '추가', exact: true }).first().click();
  const newSymbol = page.locator('input[name^="us-"][name$="-symbol"]').last();
  await newSymbol.fill('AAPL');
  await newSymbol.press('Tab');
  const newQuantity = page.locator('input[name^="us-"][name$="-quantity"]').last();
  await expect(newQuantity).toHaveValue('12');
  await expect(page.locator('input[name^="us-"][name$="-price"]').last()).toHaveValue('278.4');
  await page.screenshot({ path: testInfo.outputPath('journal-form-desktop.png'), fullPage: true, animations: 'disabled' });
  expect(runtime.errors).toEqual([]);
});

test('mobile dashboard and journal form stay within the viewport', async ({ page }, testInfo) => {
  const runtime = await mockRuntime(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: '투자 대시보드' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('dashboard-mobile.png'), fullPage: true, animations: 'disabled' });

  await page.getByRole('button', { name: '메뉴 열기' }).click();
  await page.getByRole('button', { name: '새 일지 작성', exact: true }).click();
  await expect(page.getByRole('heading', { name: '새 투자일지 작성' })).toBeVisible();
  await expect(page.locator('input[name^="us-"][name$="-price"]').first()).toHaveValue('350.25');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('journal-form-mobile.png'), fullPage: true, animations: 'disabled' });
  expect(runtime.errors).toEqual([]);
});

test('logged-out terminal landing exposes working navigation', async ({ page }, testInfo) => {
  const runtime = await mockRuntime(page, false);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: '기록이 쌓이면 판단은 선명해집니다.' })).toBeVisible();
  await expect(page.getByRole('main').getByText('디모데전서 6:10', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText('마태복음 6:24', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Google로 시작하기' })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('login-desktop.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: '오늘의 시장분석' }).click();
  await expect(page).toHaveURL(/\/market-analysis$/);
  await expect(page.getByText('아직 게시된 시장분석이 없습니다.')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('market-analysis-desktop.png'), fullPage: true, animations: 'disabled' });
  expect(runtime.errors).toEqual([]);
});


test('scripture feed scrolls continuously and supports pause and reduced motion', async ({ page }, testInfo) => {
  const runtime = await mockRuntime(page, false);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });
  const ticker = page.getByTestId('dashboard-verse-ticker');
  const track = ticker.locator('.scripture-ticker-track');
  await expect(track).toBeVisible();
  await expect(track.locator(':scope > div')).toHaveCount(2);
  await expect(ticker.locator('path[d="M10 1v24 M3 8h14"]').first()).toBeVisible();
  const animationName = await track.evaluate((element) => getComputedStyle(element).animationName);
  expect(animationName).toBe('scripture-ticker-scroll');
  const before = await track.evaluate((element) => getComputedStyle(element).transform);
  await page.waitForTimeout(500);
  const after = await track.evaluate((element) => getComputedStyle(element).transform);
  expect(after).not.toBe(before);
  await ticker.screenshot({ path: testInfo.outputPath('scripture-feed.png'), animations: 'allow' });

  await page.getByRole('button', { name: '성경구절 전광판 일시정지' }).click();
  await expect(page.getByRole('button', { name: '성경구절 전광판 재생' })).toHaveAttribute('aria-pressed', 'true');
  const pausedBefore = await track.evaluate((element) => getComputedStyle(element).transform);
  await page.waitForTimeout(300);
  const pausedAfter = await track.evaluate((element) => getComputedStyle(element).transform);
  expect(pausedAfter).toBe(pausedBefore);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await track.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
  expect(runtime.errors).toEqual([]);
});

for (const viewport of [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 375, height: 812 },
]) {
  test(`journal reading view matches the terminal on ${viewport.name}`, async ({ page }, testInfo) => {
    const runtime = await mockRuntime(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /일지 보기/ }).first().click();
    await expect(page.getByRole('heading', { name: /투자일지$/ })).toBeVisible();
    await expect(page.getByText('자산 현황', { exact: true })).toBeVisible();
    await expect(page.getByText('글자 크기', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`journal-detail-${viewport.name}.png`), fullPage: true, animations: 'disabled' });
    expect(runtime.errors).toEqual([]);
  });
}

test('indicator provenance shows effective dates and release status on mobile', async ({ page }, testInfo) => {
  const runtime = await mockRuntime(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/', { waitUntil: 'networkidle' });

  await page.getByText('리스크 스냅샷', { exact: true }).locator('..').getByRole('button', { name: '펼치기', exact: true }).click();
  const riskProvenance = page.getByTestId('indicator-provenance').filter({ hasText: 'CNN' });
  await expect(riskProvenance).toContainText('CNN · 실제 기준일 2026-11-28');
  await expect(riskProvenance).toContainText('직전 거래일');

  await page.getByRole('button', { name: /일지 보기/ }).first().click();
  await expect(page.getByRole('heading', { name: /투자일지$/ })).toBeVisible();
  const fearGreedCard = page.getByText('Fear & Greed Index', { exact: true }).locator('..');
  await expect(fearGreedCard.getByTestId('indicator-provenance')).toContainText('CNN · 실제 기준일 2026-11-28');
  await expect(fearGreedCard.getByTestId('indicator-provenance')).toContainText('직전 거래일');

  const vixCard = page.getByText('VIX', { exact: true }).locator('..');
  await expect(vixCard.getByTestId('indicator-provenance')).toContainText('FRED · 실제 기준일 2026-12-01');
  await expect(vixCard.getByTestId('indicator-provenance')).toContainText('기준일 데이터');

  await page.getByRole('button', { name: '더보기', exact: true }).click();
  const gdpCard = page.getByText('GDPNow (미국)', { exact: true }).locator('..');
  await expect(gdpCard.getByTestId('indicator-provenance')).toContainText('FRED · 실제 기준일 2026-11-25');
  await expect(gdpCard.getByTestId('indicator-provenance')).toContainText('이전 발표');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('indicator-provenance-mobile.png'), fullPage: true, animations: 'disabled' });
  expect(runtime.errors).toEqual([]);
});


test('Korean stock search selects a listed company and keeps long valuations inside the row', async ({ page }, testInfo) => {
  const runtime = await mockRuntime(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: '새 일지 작성', exact: true }).click();
  const search = page.locator('input[name^="kr-"][name$="-symbol"]').first();
  await search.fill('삼성전자');
  await page.getByRole('option', { name: /삼성전자 005930 KOSPI/ }).click();
  await expect(search).toHaveValue('005930');
  await expect(page.locator('input[name^="kr-"][name$="-price"]').first()).toHaveValue('103400');
  await page.locator('input[name^="kr-"][name$="-quantity"]').first().fill('1000000');
  await expect(page.getByTitle('103,400,000,000 원')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('korean-stock-search-desktop.png'), fullPage: true, animations: 'disabled' });
  expect(runtime.errors).toEqual([]);
});

for (const viewport of [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 375, height: 812 },
]) {
  test(`scenario tracker uses a compact aligned list on ${viewport.name}`, async ({ page }, testInfo) => {
    const runtime = await mockRuntime(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: '반도체 공급 과잉 완화 시나리오 펼치기' }).click();
    await expect(page.getByText('재고 정상화가 이어지면 실적 기대치가 회복된다.')).toBeVisible();
    await page.getByRole('button', { name: '글자 크기 설정' }).click();
    await expect(page.getByRole('slider', { name: '시나리오 글자 크기 조절' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`scenario-tracker-${viewport.name}.png`), fullPage: true, animations: 'disabled' });
    expect(runtime.errors).toEqual([]);
  });
}
