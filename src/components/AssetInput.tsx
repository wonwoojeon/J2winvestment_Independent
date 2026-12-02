import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { KoreanStockSearch } from '@/components/KoreanStockSearch';
import { Plus, Minus, Calculator } from 'lucide-react';
import { Stock } from '@/types/investment';
import { generateId } from '@/lib/storage';
import { fetchAssetPriceQuote, type KoreanStockSearchResult } from '@/lib/api';
import { formatZeroableNumberInput, parseNumberInputValue } from '@/lib/journalFormFields';
import {
  isAssetPriceLookupSupported,
  normalizeAssetTickerInput,
  shouldAutoFetchAssetPrice,
  type AssetPriceLookupMarket,
} from '@/lib/assetPriceLookup';

interface AssetInputProps {
  title: string;
  stocks: Stock[];
  onStocksChange: (stocks: Stock[]) => void;
  placeholder?: string;
  currency?: string;
  market: AssetPriceLookupMarket;
  journalDate: string;
  autoFetchPrices?: boolean;
  rememberedQuantities?: Record<string, number>;
}

type QuoteStatus = {
  error?: string;
  requestedDate?: string;
  effectiveDate?: string;
};

const inputClassName =
  'h-11 min-w-0 border-slate-700 bg-slate-900 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:border-green-500 focus-visible:ring-green-500/20';
const numberInputClassName = `${inputClassName} font-mono tabular-nums`;
const iconButtonClassName =
  'h-11 w-11 shrink-0 border-slate-700 p-0 text-slate-300 hover:border-green-500/70 hover:bg-slate-800 hover:text-green-400';

export const AssetInput = ({
  title,
  stocks,
  onStocksChange,
  placeholder = '종목명',
  currency = '',
  market,
  journalDate,
  autoFetchPrices = false,
  rememberedQuantities = {},
}: AssetInputProps) => {
  const inputIdPrefix = useId();
  const [loadingById, setLoadingById] = useState<Record<string, boolean>>({});
  const [statusById, setStatusById] = useState<Record<string, QuoteStatus>>({});
  const stocksRef = useRef(stocks);
  const onStocksChangeRef = useRef(onStocksChange);
  const journalDateRef = useRef(journalDate);
  const marketRef = useRef(market);
  const symbolSnapshotsRef = useRef<Record<string, string>>({});
  const requestVersionsRef = useRef<Record<string, number>>({});
  const knownStockIdsRef = useRef<Set<string>>(new Set());
  const attemptedAutoRequestsRef = useRef<Set<string>>(new Set());
  const previousJournalDateRef = useRef(journalDate);
  const previousMarketRef = useRef(market);
  const previousAutoFetchRef = useRef(autoFetchPrices);
  const fetchPriceForSymbolRef = useRef<(id: string, symbol: string) => Promise<void>>(async () => {});
  const isLookupSupported = isAssetPriceLookupSupported(market);

  stocksRef.current = stocks;
  onStocksChangeRef.current = onStocksChange;
  journalDateRef.current = journalDate;
  marketRef.current = market;

  const updateStocks = (nextStocks: Stock[]) => {
    stocksRef.current = nextStocks;
    onStocksChangeRef.current(nextStocks);
  };

  const updateStockFields = (id: string, patch: Partial<Stock>) => {
    const currentStocks = stocksRef.current;
    if (!currentStocks.some((stock) => stock.id === id)) return;
    updateStocks(currentStocks.map((stock) => (stock.id === id ? { ...stock, ...patch } : stock)));
  };

  const setRequestLoading = (id: string, value: boolean) => {
    setLoadingById((current) => ({ ...current, [id]: value }));
  };

  const clearStatus = (id: string) => {
    setStatusById((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const invalidateRequest = (id: string) => {
    requestVersionsRef.current[id] = (requestVersionsRef.current[id] ?? 0) + 1;
    setRequestLoading(id, false);
  };

  const addStock = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const newStock: Stock = {
      id: generateId(),
      symbol: '',
      quantity: 0,
      price: 0,
    };
    updateStocks([...stocksRef.current, newStock]);
  };

  const removeStock = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();

    invalidateRequest(id);
    knownStockIdsRef.current.delete(id);
    clearStatus(id);
    updateStocks(stocksRef.current.filter((stock) => stock.id !== id));
  };

  const updateStock = (id: string, field: keyof Stock, value: string | number) => {
    updateStockFields(id, { [field]: value } as Partial<Stock>);
  };

  const handleSymbolChange = (id: string, value: string) => {
    invalidateRequest(id);
    clearStatus(id);
    updateStock(id, 'symbol', value);
  };

  const handlePriceChange = (id: string, value: string) => {
    invalidateRequest(id);
    clearStatus(id);
    updateStock(id, 'price', parseNumberInputValue(value));
  };

  const fetchPriceForSymbol = async (id: string, symbol: string) => {
    const requestMarket = marketRef.current;
    const requestedDate = journalDateRef.current;
    const normalizedSymbol = normalizeAssetTickerInput(symbol, requestMarket);
    const stockAtRequest = stocksRef.current.find((stock) => stock.id === id);
    if (!normalizedSymbol || !stockAtRequest || !isAssetPriceLookupSupported(requestMarket)) return;

    const startingPrice = stockAtRequest.price;
    const requestVersion = (requestVersionsRef.current[id] ?? 0) + 1;
    requestVersionsRef.current[id] = requestVersion;
    setRequestLoading(id, true);
    clearStatus(id);

    const isCurrentRequest = () => {
      const currentStock = stocksRef.current.find((stock) => stock.id === id);
      return Boolean(
        currentStock &&
        requestVersionsRef.current[id] === requestVersion &&
        marketRef.current === requestMarket &&
        journalDateRef.current === requestedDate &&
        normalizeAssetTickerInput(currentStock.symbol, requestMarket) === normalizedSymbol &&
        currentStock.price === startingPrice
      );
    };

    try {
      const quote = await fetchAssetPriceQuote(normalizedSymbol, {
        date: requestedDate,
        market: requestMarket,
      });
      if (!isCurrentRequest()) return;

      updateStockFields(id, { symbol: normalizedSymbol, price: quote.price });
      setStatusById((current) => ({
        ...current,
        [id]: {
          requestedDate: quote.requestedDate,
          effectiveDate: quote.effectiveDate,
        },
      }));
    } catch (error) {
      if (!isCurrentRequest()) return;
      setStatusById((current) => ({
        ...current,
        [id]: {
          error: error instanceof Error ? error.message : '시세를 불러오지 못했습니다. 다시 시도해 주세요.',
        },
      }));
    } finally {
      if (requestVersionsRef.current[id] === requestVersion) {
        setRequestLoading(id, false);
      }
    }
  };
  fetchPriceForSymbolRef.current = fetchPriceForSymbol;

  useEffect(() => {
    const dateOrMarketChanged =
      previousJournalDateRef.current !== journalDate || previousMarketRef.current !== market;
    const autoFetchEnabled = autoFetchPrices && !previousAutoFetchRef.current;
    const requests: Array<{ id: string; symbol: string }> = [];

    if (autoFetchPrices && isAssetPriceLookupSupported(market) && journalDate) {
      stocks.forEach((stock) => {
        const normalizedSymbol = normalizeAssetTickerInput(stock.symbol, market);
        if (!normalizedSymbol) return;

        const requestKey = `${stock.id}:${market}:${normalizedSymbol}:${journalDate}`;
        const isIncomingZeroPriceStock = !knownStockIdsRef.current.has(stock.id) && stock.price <= 0;
        const shouldFetch =
          dateOrMarketChanged || isIncomingZeroPriceStock || (autoFetchEnabled && stock.price <= 0);

        if (shouldFetch && !attemptedAutoRequestsRef.current.has(requestKey)) {
          attemptedAutoRequestsRef.current.add(requestKey);
          requests.push({ id: stock.id, symbol: normalizedSymbol });
        }
      });
    }

    stocks.forEach((stock) => knownStockIdsRef.current.add(stock.id));
    previousJournalDateRef.current = journalDate;
    previousMarketRef.current = market;
    previousAutoFetchRef.current = autoFetchPrices;
    requests.forEach(({ id, symbol }) => {
      void fetchPriceForSymbolRef.current(id, symbol);
    });
  }, [autoFetchPrices, journalDate, market, stocks]);

  const fetchPrice = async (e: React.MouseEvent, id: string, symbol: string) => {
    e.preventDefault();
    e.stopPropagation();
    await fetchPriceForSymbol(id, symbol);
  };

  const handleSymbolBlur = async (stock: Stock) => {
    const previousSymbol = symbolSnapshotsRef.current[stock.id] ?? '';
    delete symbolSnapshotsRef.current[stock.id];

    const normalizedSymbol = normalizeAssetTickerInput(stock.symbol, market);
    const patch: Partial<Stock> = {};
    if (normalizedSymbol !== stock.symbol) patch.symbol = normalizedSymbol;

    const rememberedQuantity = rememberedQuantities[normalizedSymbol];
    if (stock.quantity === 0 && Number.isFinite(rememberedQuantity) && rememberedQuantity > 0) {
      patch.quantity = rememberedQuantity;
    }
    if (Object.keys(patch).length > 0) updateStockFields(stock.id, patch);

    if (!autoFetchPrices || !shouldAutoFetchAssetPrice({
      market,
      previousSymbol,
      nextSymbol: normalizedSymbol,
      currentPrice: stock.price,
    })) {
      return;
    }

    await fetchPriceForSymbol(stock.id, normalizedSymbol);
  };

  const handleKoreanStockSelect = (stock: Stock, result: KoreanStockSearchResult) => {
    symbolSnapshotsRef.current[stock.id] = stock.symbol;
    updateStockFields(stock.id, { symbol: result.code });
    void handleSymbolBlur({ ...stock, symbol: result.code });
  };

  return (
    <Card className="terminal-panel text-slate-100">
      <CardHeader className="flex flex-row items-center justify-between border-b border-slate-800 p-4 sm:p-5">
        <CardTitle className="text-sm font-medium text-slate-100 sm:text-base">{title}</CardTitle>
        <Button
          onClick={addStock}
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11 gap-1 border-slate-700 px-3 text-slate-300 hover:border-green-500/70 hover:bg-slate-800 hover:text-green-400"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          추가
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 p-4 sm:p-5">
        {stocks.map((stock) => {
          const symbolInputId = `${inputIdPrefix}-${stock.id}-symbol`;
          const quantityInputId = `${inputIdPrefix}-${stock.id}-quantity`;
          const priceInputId = `${inputIdPrefix}-${stock.id}-price`;
          const isLoading = Boolean(loadingById[stock.id]);
          const status = statusById[stock.id];
          const showPreviousTradingDay = Boolean(
            status?.effectiveDate && status.effectiveDate !== status.requestedDate
          );

          return (
            <div key={stock.id} className="rounded-lg border border-slate-800 bg-slate-900 p-3 sm:p-3">
              <div className="space-y-3">
                <div className="grid grid-cols-[minmax(0,1fr)_44px] items-end gap-3">
                  <div className="min-w-0">
                    <Label htmlFor={symbolInputId} className="mb-1 block text-xs text-slate-400">
                      {market === 'kr' ? '종목 검색' : '종목명'}
                    </Label>
                    {market === 'kr' ? (
                      <KoreanStockSearch
                        id={symbolInputId}
                        name={`${market}-${stock.id}-symbol`}
                        value={stock.symbol}
                        placeholder="회사명 또는 코드 (예: 삼성전자)"
                        className={inputClassName}
                        onValueChange={(value) => handleSymbolChange(stock.id, value)}
                        onSelect={(result) => handleKoreanStockSelect(stock, result)}
                        onBlur={() => {
                          void handleSymbolBlur(stock);
                        }}
                      />
                    ) : (
                      <Input
                        id={symbolInputId}
                        name={`${market}-${stock.id}-symbol`}
                        autoComplete="off"
                        placeholder={placeholder}
                        value={stock.symbol}
                        onChange={(e) => handleSymbolChange(stock.id, e.target.value)}
                        onFocus={() => {
                          symbolSnapshotsRef.current[stock.id] = stock.symbol;
                        }}
                        onBlur={() => {
                          void handleSymbolBlur(stock);
                        }}
                        className={inputClassName}
                        spellCheck={false}
                      />
                    )}
                  </div>
                  <div>
                    <span className="mb-1 block text-xs text-slate-400">관리</span>
                    <Button
                      onClick={(e) => removeStock(e, stock.id)}
                      type="button"
                      size="sm"
                      variant="outline"
                      className={iconButtonClassName}
                      aria-label={`${stock.symbol || '종목'} 삭제`}
                      title="종목 삭제"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                  <div>
                    <Label htmlFor={quantityInputId} className="mb-1 block text-xs text-slate-400">수량</Label>
                    <Input
                      id={quantityInputId}
                      name={`${market}-${stock.id}-quantity`}
                      autoComplete="off"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={formatZeroableNumberInput(stock.quantity)}
                      onChange={(e) => updateStock(stock.id, 'quantity', parseNumberInputValue(e.target.value))}
                      className={numberInputClassName}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <Label htmlFor={priceInputId} className="mb-1 block text-xs text-slate-400">가격{currency}</Label>
                    <div className="flex min-w-0 gap-2">
                      <Input
                        id={priceInputId}
                        name={`${market}-${stock.id}-price`}
                        autoComplete="off"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={formatZeroableNumberInput(stock.price)}
                        onChange={(e) => handlePriceChange(stock.id, e.target.value)}
                        className={`${numberInputClassName} flex-1`}
                        placeholder="0"
                        aria-busy={isLoading}
                      />
                      <Button
                        onClick={(e) => void fetchPrice(e, stock.id, stock.symbol)}
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isLoading || !stock.symbol.trim() || !isLookupSupported}
                        className={iconButtonClassName}
                        aria-label={`${stock.symbol || '종목'} 시세 조회`}
                        title="해당 날짜 종가 불러오기"
                      >
                        {isLoading ? (
                          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-500 border-t-green-400" aria-hidden="true" />
                        ) : (
                          <Calculator className="h-4 w-4" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-md border border-slate-800 bg-slate-950 px-3 py-2">
                  <span className="shrink-0 text-xs text-slate-400">평가액{currency}</span>
                  <span
                    className="min-w-0 truncate text-right font-mono text-sm tabular-nums text-slate-100"
                    title={`${((stock.price || 0) * stock.quantity).toLocaleString()}${currency}`}
                  >
                    {((stock.price || 0) * stock.quantity).toLocaleString()}
                  </span>
                </div>
              </div>
              <div className="mt-2 min-h-4 text-xs" aria-live="polite" aria-atomic="true">
                {isLoading && <span className="text-green-400">시세 조회 중...</span>}
                {!isLoading && status?.error && <span className="text-rose-400">{status.error}</span>}
                {!isLoading && !status?.error && showPreviousTradingDay && (
                  <span className="text-green-400">직전 거래일 {status?.effectiveDate}</span>
                )}
              </div>
            </div>
          );
        })}
        {stocks.length === 0 && (
          <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900 px-4 py-6 text-center text-sm text-slate-400">
            추가 버튼을 눌러 종목을 추가하세요. 시세 조회 결과가 여기에 표시됩니다.
          </div>
        )}
        {stocks.length > 0 && (
          <div className="border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between font-semibold text-slate-100">
              <span>소계</span>
              <span className="font-mono tabular-nums text-green-400">
                {stocks.reduce((sum, stock) => sum + ((stock.price || 0) * stock.quantity), 0).toLocaleString()}
                {currency}
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
