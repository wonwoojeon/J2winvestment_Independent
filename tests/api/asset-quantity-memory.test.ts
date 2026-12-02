import test from 'node:test';
import assert from 'node:assert/strict';
import type { InvestmentJournal } from '../../src/types/investment.ts';
import { buildAssetQuantityMemory, getInheritedPortfolio } from '../../src/lib/assetQuantityMemory.ts';

const journal = (date: string, foreignStocks: InvestmentJournal['foreignStocks']): InvestmentJournal => ({
  id: date,
  user_id: 'owner-a',
  date,
  totalAssets: 0,
  evaluation: 0,
  foreignStocks,
  domesticStocks: [],
  cryptocurrency: [],
  cash: { krw: 1000, usd: 20 },
  bullMarketChecklist: [],
  bearMarketChecklist: [],
});

const stock = (symbol: string, quantity: number, price = 100) => ({ id: symbol, symbol, quantity, price });

test('buildAssetQuantityMemory keeps the newest saved quantity for each market and ticker', () => {
  const memory = buildAssetQuantityMemory([
    journal('2026-12-02', [stock('TSLA', 4), stock('BTC-USD', 0.2)]),
    journal('2026-11-01', [stock('TSLA', 9), stock('AAPL', 12)]),
  ]);

  assert.deepEqual(memory.us, { TSLA: 4, 'BTC-USD': 0.2, AAPL: 12 });
  assert.deepEqual(memory.kr, {});
});

test('getInheritedPortfolio copies quantities and cash but resets historical prices and row ids', () => {
  const result = getInheritedPortfolio([journal('2026-12-02', [stock('TSLA', 4, 250)])]);

  assert.equal(result.foreignStocks[0].symbol, 'TSLA');
  assert.equal(result.foreignStocks[0].quantity, 4);
  assert.equal(result.foreignStocks[0].price, 0);
  assert.notEqual(result.foreignStocks[0].id, 'TSLA');
  assert.deepEqual(result.cash, { krw: 1000, usd: 20 });
});

test('empty history starts with an empty portfolio', () => {
  assert.deepEqual(buildAssetQuantityMemory([]), { us: {}, kr: {}, crypto: {} });
  assert.deepEqual(getInheritedPortfolio([]).foreignStocks, []);
});
