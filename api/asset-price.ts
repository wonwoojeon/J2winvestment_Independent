import { z } from 'zod';

import {
  getAssetLookupSymbols,
  normalizeAssetTickerInput,
  selectHistoricalCloseOnOrBeforeDate,
  type AssetPriceLookupMarket,
  type HistoricalCloseRow,
} from '../src/lib/assetPriceLookup.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const REQUEST_TIMEOUT_MS = 8_000;
const LOOKBACK_DAYS = 30;

const isCalendarDate = (value: string) => {
  if (!datePattern.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const querySchema = z.object({
  symbol: z.string().trim().min(1),
  date: z.string().refine(isCalendarDate, '날짜는 YYYY-MM-DD 형식이어야 합니다.').optional(),
  market: z.enum(['us', 'kr', 'crypto', 'index']).optional().default('us'),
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

type YahooChartPayload = {
  chart?: {
    result?: Array<{
      meta?: {
        currency?: string;
        exchangeTimezoneName?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }> | null;
    error?: unknown;
  };
};

class NoHistoricalCloseError extends Error {}
class YahooUpstreamError extends Error {}

const resolveRequestUrl = (req: RequestLike) => {
  const rawUrl = req.url || '/api/asset-price';
  return new URL(rawUrl, 'https://j2winvestment.local');
};

const readTargetDate = (input?: string) => input || new Date().toISOString().slice(0, 10);

const toUnixSeconds = (date: string, offsetDays = 0) => {
  const timestamp = new Date(`${date}T00:00:00.000Z`).getTime();
  return Math.floor(timestamp / 1000) + offsetDays * 86_400;
};

const buildYahooChartUrl = (symbol: string, requestedDate: string) => {
  const url = new URL(`https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
  url.searchParams.set('period1', String(toUnixSeconds(requestedDate, -LOOKBACK_DAYS)));
  url.searchParams.set('period2', String(toUnixSeconds(requestedDate, 1)));
  url.searchParams.set('interval', '1d');
  url.searchParams.set('events', 'history');
  return url;
};

const formatDateInTimezone = (timestamp: number, timeZone: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp * 1000));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const parseYahooHistoricalRows = (payload: YahooChartPayload) => {
  const result = payload.chart?.result?.[0];
  if (!result) return { rows: [] as HistoricalCloseRow[], currency: '' };

  const timeZone = result.meta?.exchangeTimezoneName || 'UTC';
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const rows: HistoricalCloseRow[] = [];

  timestamps.forEach((timestamp, index) => {
    const close = closes[index];
    if (!Number.isFinite(timestamp) || typeof close !== 'number' || !Number.isFinite(close)) return;

    try {
      const date = formatDateInTimezone(timestamp, timeZone);
      if (datePattern.test(date)) rows.push({ date, close });
    } catch {
      throw new YahooUpstreamError('Invalid exchange timezone');
    }
  });

  return { rows, currency: result.meta?.currency || '' };
};

const fetchYahooHistoricalRows = async (
  symbol: string,
  requestedDate: string,
  signal: AbortSignal,
) => {
  const response = await fetch(buildYahooChartUrl(symbol, requestedDate), {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) throw new YahooUpstreamError(`Yahoo returned ${response.status}`);

  try {
    return parseYahooHistoricalRows(await response.json() as YahooChartPayload);
  } catch (error) {
    if (error instanceof YahooUpstreamError) throw error;
    throw new YahooUpstreamError('Invalid Yahoo response');
  }
};

const lookupHistoricalClose = async (
  symbols: string[],
  requestedDate: string,
  signal: AbortSignal,
) => {
  let upstreamError: YahooUpstreamError | null = null;

  for (const symbol of symbols) {
    try {
      const { rows, currency } = await fetchYahooHistoricalRows(symbol, requestedDate, signal);
      const resolved = selectHistoricalCloseOnOrBeforeDate(rows, requestedDate);
      if (resolved) return { resolved, currency };
    } catch (error) {
      if (signal.aborted) throw error;
      if (error instanceof YahooUpstreamError) upstreamError = error;
      else throw error;
    }
  }

  if (upstreamError) throw upstreamError;
  throw new NoHistoricalCloseError();
};

export default async function handler(req: RequestLike, res: ResponseLike) {
  Object.entries(corsHeaders).forEach(([key, value]) => res.setHeader(key, value));

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.status(405).json({ error: '허용되지 않은 요청 방식입니다.' });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const url = resolveRequestUrl(req);
    const parsed = querySchema.parse({
      symbol: url.searchParams.get('symbol'),
      date: url.searchParams.get('date') || undefined,
      market: (url.searchParams.get('market') || 'us') as AssetPriceLookupMarket,
    });

    const requestedDate = readTargetDate(parsed.date);
    const lookupSymbols = getAssetLookupSymbols(parsed.symbol, parsed.market);

    if (lookupSymbols.length === 0) {
      res.status(400).json({ error: '종목 코드 형식이 올바르지 않습니다. 시장과 종목 코드를 확인해 주세요.' });
      return;
    }

    const { resolved, currency } = await lookupHistoricalClose(
      lookupSymbols,
      requestedDate,
      controller.signal,
    );
    const fallbackCurrency = parsed.market === 'kr' ? 'KRW' : 'USD';

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
    res.status(200).json({
      ok: true,
      symbol: normalizeAssetTickerInput(parsed.symbol, parsed.market),
      market: parsed.market,
      price: resolved.close,
      requestedDate,
      effectiveDate: resolved.date,
      currency: currency || fallbackCurrency,
      provider: 'Yahoo Finance',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: error.issues.map((issue) => issue.message).join(', ') });
      return;
    }

    if (error instanceof NoHistoricalCloseError) {
      res.status(404).json({ error: '요청한 날짜 또는 직전 거래일의 종가를 찾지 못했습니다.' });
      return;
    }

    if (controller.signal.aborted) {
      res.status(504).json({ error: '시세 제공처 응답이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.' });
      return;
    }

    console.error('asset-price error', error instanceof Error ? error.message : 'Unknown error');
    res.status(502).json({ error: '시세 제공처에서 가격을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  } finally {
    clearTimeout(timeout);
  }
}
