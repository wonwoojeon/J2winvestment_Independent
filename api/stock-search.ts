import { z } from 'zod';
import { KRX_STOCKS_FALLBACK } from './krx-stocks-fallback.js';

const KRX_DOWNLOAD_URL = 'https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESULTS = 12;

const responseHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

const querySchema = z.object({
  q: z.string({ invalid_type_error: '검색어를 입력해 주세요.' })
    .trim()
    .min(1, '검색어를 입력해 주세요.')
    .max(40, '검색어는 40자 이하로 입력해 주세요.'),
});

type RequestLike = {
  method?: string;
  url?: string;
};

type ResponseLike = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ResponseLike;
  json: (body: unknown) => ResponseLike;
  end: () => void;
};

type StockItem = {
  symbol: string;
  code: string;
  name: string;
  market: 'KOSPI' | 'KOSDAQ' | 'KONEX';
};

type StockCache = {
  expiresAt: number;
  promise: Promise<StockItem[]>;
};

let stockCache: StockCache | undefined;

const namedEntities: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

const decodeHtmlEntities = (value: string) => value.replace(
  /&(#x[\da-f]+|#\d+|amp|apos|gt|lt|nbsp|quot);/gi,
  (entity, key: string) => {
    if (!key.startsWith('#')) return namedEntities[key.toLowerCase()] ?? entity;

    const isHex = key[1]?.toLowerCase() === 'x';
    const codePoint = Number.parseInt(key.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    if (
      !Number.isFinite(codePoint)
      || codePoint <= 0
      || codePoint > 0x10ffff
      || (codePoint >= 0xd800 && codePoint <= 0xdfff)
    ) {
      return entity;
    }
    return String.fromCodePoint(codePoint);
  },
);

const htmlToText = (value: string) => decodeHtmlEntities(
  value
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ''),
).replace(/\s+/g, ' ').trim();

const parseStockList = (html: string): StockItem[] => {
  const items: StockItem[] = [];
  const markets: Record<string, StockItem['market']> = {
    유가: 'KOSPI',
    코스피: 'KOSPI',
    코스닥: 'KOSDAQ',
    코넥스: 'KONEX',
  };

  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).slice(0, 3);
    if (cells.length < 3) continue;

    const name = htmlToText(cells[0][1]);
    const market = markets[htmlToText(cells[1][1])];
    const code = htmlToText(cells[2][1]);
    if (!name || !market || !/^\d{6}$/.test(code)) continue;

    items.push({ symbol: code, code, name, market });
  }

  if (items.length === 0) throw new Error('KRX response did not contain a valid stock list');
  return items;
};

const fetchStockList = async (): Promise<StockItem[]> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(KRX_DOWNLOAD_URL, {
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ko-KR,ko;q=0.9',
        Referer: 'https://kind.krx.co.kr/corpgeneral/corpList.do',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`KRX stock list request failed: ${response.status}`);

    const html = new TextDecoder('euc-kr').decode(await response.arrayBuffer());
    return parseStockList(html);
  } catch {
    // The official file can reject data-center IPs. Keep search available with the
    // bundled KRX snapshot while allowing the next cold start to retry the live file.
    return [...KRX_STOCKS_FALLBACK];
  } finally {
    clearTimeout(timeout);
  }
};

const getStockList = async () => {
  const now = Date.now();
  if (stockCache && stockCache.expiresAt > now) return stockCache.promise;

  const promise = fetchStockList();
  stockCache = { expiresAt: now + CACHE_TTL_MS, promise };

  try {
    return await promise;
  } catch (error) {
    if (stockCache?.promise === promise) stockCache = undefined;
    throw error;
  }
};

const searchStocks = (items: StockItem[], query: string) => items
  .filter((item) => item.name.includes(query) || item.code.startsWith(query))
  .map((item) => ({
    item,
    rank: item.name === query || item.code === query
      ? 0
      : item.name.startsWith(query) || item.code.startsWith(query) ? 1 : 2,
  }))
  .sort((a, b) => a.rank - b.rank
    || a.item.name.localeCompare(b.item.name, 'ko')
    || a.item.code.localeCompare(b.item.code))
  .slice(0, MAX_RESULTS)
  .map(({ item }) => item);

export default async function handler(req: RequestLike, res: ResponseLike) {
  Object.entries(responseHeaders).forEach(([key, value]) => res.setHeader(key, value));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    res.status(405).json({ error: '허용되지 않은 요청 방식입니다.' });
    return;
  }

  try {
    const url = new URL(req.url || '/api/stock-search', 'https://j2winvestment.local');
    const parsed = querySchema.safeParse({ q: url.searchParams.get('q') });
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || '검색어가 올바르지 않습니다.' });
      return;
    }

    const items = searchStocks(await getStockList(), parsed.data.q);
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=86400');
    res.status(200).json({
      ok: true,
      query: parsed.data.q,
      items,
      provider: 'KRX',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: '검색어가 올바르지 않습니다.' });
      return;
    }

    console.error('stock-search error', error instanceof Error ? error.message : 'Unknown error');
    res.status(502).json({ error: '한국거래소 종목 정보를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  }
}
