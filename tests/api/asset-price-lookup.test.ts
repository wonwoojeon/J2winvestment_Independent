import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getAssetLookupSymbols,
  normalizeAssetLookupSymbol,
  normalizeAssetTickerInput,
  selectHistoricalCloseOnOrBeforeDate,
  shouldAutoFetchAssetPrice,
} from '../../src/lib/assetPriceLookup.ts';

test('normalizeAssetLookupSymbol maps each market to Yahoo chart symbols', () => {
  assert.equal(normalizeAssetLookupSymbol('TSLA', 'us'), 'TSLA');
  assert.equal(normalizeAssetLookupSymbol(' tsla ', 'us'), 'TSLA');
  assert.equal(normalizeAssetLookupSymbol('BRK-B', 'us'), 'BRK-B');
  assert.equal(normalizeAssetLookupSymbol('005930', 'kr'), '005930.KS');
  assert.equal(normalizeAssetLookupSymbol('BTC', 'crypto'), 'BTC-USD');
  assert.equal(normalizeAssetLookupSymbol('btc-usd', 'crypto'), 'BTC-USD');
  assert.equal(normalizeAssetLookupSymbol('DXY', 'index'), 'DX-Y.NYB');
  assert.equal(normalizeAssetLookupSymbol(' dx-y.nyb ', 'index'), 'DX-Y.NYB');
  assert.equal(normalizeAssetTickerInput('btc-usd', 'crypto'), 'BTC');
});

test('Korean symbols try KOSDAQ only after KOSPI and invalid symbols are rejected', () => {
  assert.deepEqual(getAssetLookupSymbols('005930', 'kr'), ['005930.KS', '005930.KQ']);
  assert.deepEqual(getAssetLookupSymbols('BTC', 'crypto'), ['BTC-USD']);
  assert.deepEqual(getAssetLookupSymbols('DXY', 'index'), ['DX-Y.NYB']);
  assert.equal(normalizeAssetLookupSymbol('930', 'kr'), null);
  assert.equal(normalizeAssetLookupSymbol('AAPL;DROP', 'us'), null);
  assert.equal(normalizeAssetLookupSymbol('', 'crypto'), null);
  assert.equal(normalizeAssetLookupSymbol('SPX', 'index'), null);
  assert.equal(normalizeAssetLookupSymbol('DXY;DROP', 'index'), null);
});

test('selectHistoricalCloseOnOrBeforeDate falls back to the latest available prior trading day', () => {
  const rows = [
    { date: '2026-03-20', close: 215.12 },
    { date: '2026-03-23', close: 221.45 },
  ];

  assert.deepEqual(selectHistoricalCloseOnOrBeforeDate(rows, '2026-03-22'), {
    date: '2026-03-20',
    close: 215.12,
  });
  assert.deepEqual(selectHistoricalCloseOnOrBeforeDate(rows, '2026-03-23'), {
    date: '2026-03-23',
    close: 221.45,
  });
  assert.equal(selectHistoricalCloseOnOrBeforeDate(rows, '2026-03-19'), null);
});

test('shouldAutoFetchAssetPrice only fetches when the ticker changed or no price exists', () => {
  assert.equal(
    shouldAutoFetchAssetPrice({
      market: 'us',
      previousSymbol: '',
      nextSymbol: 'TSLA',
      currentPrice: 0,
    }),
    true,
  );

  assert.equal(
    shouldAutoFetchAssetPrice({
      market: 'us',
      previousSymbol: 'AAPL',
      nextSymbol: 'TSLA',
      currentPrice: 210.15,
    }),
    true,
  );

  assert.equal(
    shouldAutoFetchAssetPrice({
      market: 'us',
      previousSymbol: 'TSLA',
      nextSymbol: 'TSLA',
      currentPrice: 210.15,
    }),
    false,
  );

  assert.equal(
    shouldAutoFetchAssetPrice({
      market: 'kr',
      previousSymbol: '',
      nextSymbol: '005930',
      currentPrice: 0,
    }),
    true,
  );
});
