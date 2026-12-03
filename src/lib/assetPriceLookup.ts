export type AssetPriceLookupMarket = 'us' | 'kr' | 'crypto' | 'index';

export interface HistoricalCloseRow {
  date: string;
  close: number;
}

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const usSymbolPattern = /^[A-Z][A-Z0-9]*(?:[.-][A-Z0-9]+)*$/;
const cryptoSymbolPattern = /^[A-Z0-9]{1,15}$/;

export const isAssetPriceLookupSupported = (market: AssetPriceLookupMarket): boolean =>
  market === 'us' || market === 'kr' || market === 'crypto' || market === 'index';

export const normalizeAssetTickerInput = (symbol: string, market: AssetPriceLookupMarket): string => {
  const upper = symbol.trim().toUpperCase();
  if (!upper) return '';

  if (market === 'crypto') {
    const match = upper.match(/^([A-Z0-9]{1,15})(?:[-_/ ]?USD)?$/);
    return match?.[1] ?? upper;
  }

  return upper;
};

export const normalizeAssetLookupSymbol = (
  symbol: string,
  market: AssetPriceLookupMarket,
): string | null => {
  const normalized = normalizeAssetTickerInput(symbol, market);
  if (!normalized) return null;

  if (market === 'kr') {
    return /^\d{6}$/.test(normalized) ? `${normalized}.KS` : null;
  }

  if (market === 'crypto') {
    return cryptoSymbolPattern.test(normalized) ? `${normalized}-USD` : null;
  }

  if (market === 'index') {
    return normalized === 'DXY' || normalized === 'DX-Y.NYB' ? 'DX-Y.NYB' : null;
  }

  if (normalized.length > 20 || !usSymbolPattern.test(normalized)) return null;
  return normalized;
};

export const getAssetLookupSymbols = (
  symbol: string,
  market: AssetPriceLookupMarket,
): string[] => {
  const normalized = normalizeAssetLookupSymbol(symbol, market);
  if (!normalized) return [];

  if (market === 'kr') {
    return [normalized, normalized.replace(/\.KS$/, '.KQ')];
  }

  return [normalized];
};

export const selectHistoricalCloseOnOrBeforeDate = (
  rows: HistoricalCloseRow[],
  targetDate: string,
): HistoricalCloseRow | null => {
  if (!datePattern.test(targetDate)) return null;

  const candidates = rows
    .filter((row) => datePattern.test(row.date) && Number.isFinite(row.close))
    .sort((left, right) => left.date.localeCompare(right.date));

  let selected: HistoricalCloseRow | null = null;

  for (const row of candidates) {
    if (row.date > targetDate) {
      break;
    }

    selected = row;
  }

  return selected;
};

export const shouldAutoFetchAssetPrice = ({
  market,
  previousSymbol,
  nextSymbol,
  currentPrice,
}: {
  market: AssetPriceLookupMarket;
  previousSymbol: string;
  nextSymbol: string;
  currentPrice: number;
}): boolean => {
  if (!isAssetPriceLookupSupported(market)) return false;

  const nextNormalized = normalizeAssetTickerInput(nextSymbol, market);
  if (!nextNormalized) return false;

  const previousNormalized = normalizeAssetTickerInput(previousSymbol, market);

  if (currentPrice <= 0) {
    return true;
  }

  return previousNormalized !== nextNormalized;
};
