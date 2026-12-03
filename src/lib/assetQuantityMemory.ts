import type { InvestmentJournal, Stock } from '../types/investment';
import { normalizeAssetTickerInput, type AssetPriceLookupMarket } from './assetPriceLookup.ts';

export type AssetQuantityMemory = Record<Exclude<AssetPriceLookupMarket, 'index'>, Record<string, number>>;

export type InheritedPortfolio = Pick<
  InvestmentJournal,
  'foreignStocks' | 'domesticStocks' | 'cryptocurrency' | 'cash'
>;

const emptyMemory = (): AssetQuantityMemory => ({ us: {}, kr: {}, crypto: {} });

const cloneStockWithoutPrice = (stock: Stock, index: number): Stock => ({
  id: `${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 8)}`,
  symbol: stock.symbol || '',
  quantity: Number.isFinite(Number(stock.quantity)) ? Number(stock.quantity) : 0,
  price: 0,
});

/**
 * Journals arrive newest first. The first occurrence of each user-owned symbol is
 * therefore its latest saved quantity. No extra table or cross-user lookup is needed.
 */
export const buildAssetQuantityMemory = (journals: InvestmentJournal[]): AssetQuantityMemory => {
  const memory = emptyMemory();
  const markets: Array<[AssetPriceLookupMarket, keyof InheritedPortfolio]> = [
    ['us', 'foreignStocks'],
    ['kr', 'domesticStocks'],
    ['crypto', 'cryptocurrency'],
  ];

  for (const journal of journals) {
    for (const [market, field] of markets) {
      const stocks = journal[field];
      if (!Array.isArray(stocks)) continue;

      for (const stock of stocks as Stock[]) {
        const symbol = normalizeAssetTickerInput(stock.symbol || '', market);
        const quantity = Number(stock.quantity);
        if (!symbol || !Number.isFinite(quantity) || quantity < 0) continue;
        if (memory[market][symbol] === undefined) memory[market][symbol] = quantity;
      }
    }
  }

  return memory;
};

export const getInheritedPortfolio = (journals: InvestmentJournal[]): InheritedPortfolio => {
  const latest = journals[0];
  if (!latest) {
    return {
      foreignStocks: [],
      domesticStocks: [],
      cryptocurrency: [],
      cash: { krw: 0, usd: 0 },
    };
  }

  return {
    foreignStocks: (latest.foreignStocks || []).map(cloneStockWithoutPrice),
    domesticStocks: (latest.domesticStocks || []).map(cloneStockWithoutPrice),
    cryptocurrency: (latest.cryptocurrency || []).map(cloneStockWithoutPrice),
    cash: {
      krw: Number(latest.cash?.krw) || 0,
      usd: Number(latest.cash?.usd) || 0,
    },
  };
};
