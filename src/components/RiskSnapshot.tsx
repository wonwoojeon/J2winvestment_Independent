import React, { useState, ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Wallet, PieChart, Brain, Layers, ChevronDown, ChevronUp } from 'lucide-react';
import { InvestmentJournal } from '@/types/investment';
import { formatKoreanCurrency } from '@/utils/formatters';
import { getJournalExchangeRate } from '@/utils/exchangeRate';
import { IndicatorProvenance } from './IndicatorProvenance';

interface RiskSnapshotProps {
  journal?: InvestmentJournal | null;
  exchangeRate: number;
  hideAssetAmounts?: boolean;
  extraContent?: ReactNode;
}

const formatPercent = (value: number) => `${value.toFixed(1)}%`;

const getFearGreedLabel = (value: number | undefined) => {
  if (value === undefined) return { text: '데이터 없음', color: 'text-stone-400' };
  if (value >= 75) return { text: '극탐욕', color: 'text-rose-400' };
  if (value >= 55) return { text: '탐욕', color: 'text-emerald-400' };
  if (value >= 45) return { text: '중립', color: 'text-stone-400' };
  if (value >= 25) return { text: '공포', color: 'text-blue-400' };
  return { text: '극공포', color: 'text-blue-400' };
};

export const RiskSnapshot: React.FC<RiskSnapshotProps> = ({ journal, exchangeRate, hideAssetAmounts, extraContent }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!journal) {
    return (
      <Card className="terminal-panel border-stone-800 bg-[#0c120e]">
        <CardHeader className="px-3 py-3">
          <CardTitle className="flex items-center gap-2 text-base text-stone-100">
            <Layers className="h-5 w-5 text-emerald-400" />
            리스크 스냅샷
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-stone-500">
          최근 일지를 작성하면 리스크 스냅샷이 표시됩니다.
        </CardContent>
      </Card>
    );
  }

  const effectiveRate = getJournalExchangeRate(journal, exchangeRate);

  const foreignTotal =
    (journal.foreignStocks || []).reduce(
      (sum, stock) => sum + (Number(stock?.price) || 0) * (Number(stock?.quantity) || 0),
      0
    ) * effectiveRate;
  const domesticTotal = (journal.domesticStocks || []).reduce(
    (sum, stock) => sum + (Number(stock?.price) || 0) * (Number(stock?.quantity) || 0),
    0
  );
  const cryptoTotal =
    (journal.cryptocurrency || []).reduce(
      (sum, stock) => sum + (Number(stock?.price) || 0) * (Number(stock?.quantity) || 0),
      0
    ) * effectiveRate;
  const cashKrw = Number(journal.cash?.krw) || 0;
  const cashUsd = Number(journal.cash?.usd) || 0;
  const cashTotal = cashKrw + cashUsd * effectiveRate;

  const totalAssets = journal.totalAssets || foreignTotal + domesticTotal + cryptoTotal + cashTotal;
  const cashRatio = totalAssets > 0 ? (cashTotal / totalAssets) * 100 : 0;

  const buckets = [
    { label: '해외주식', value: foreignTotal },
    { label: '국내주식', value: domesticTotal },
    { label: '크립토', value: cryptoTotal },
    { label: '현금', value: cashTotal }
  ];
  const topBucket = buckets.reduce((max, item) => (item.value > max.value ? item : max), buckets[0]);
  const concentration = totalAssets > 0 ? (topBucket.value / totalAssets) * 100 : 0;

  const fearGreedValue = journal.psychologyCheck?.fearGreedIndex;
  const fearGreedLabel = getFearGreedLabel(fearGreedValue);
  const dxyValue = String(journal.psychologyCheck?.dxyIndex || '').trim();
  const us10yValue = String(journal.psychologyCheck?.us10yYield || '').trim();
  const isMacroDataMissing = !dxyValue || !us10yValue;

  return (
    <Card className="terminal-panel border-stone-800 bg-[#0c120e]">
      <CardHeader className="space-y-0 border-b border-stone-800/80 bg-[#101711] px-3 py-3">
        <div className="flex items-center justify-between gap-3 min-h-[44px]">
          <CardTitle className="flex items-center gap-2 text-base text-stone-100 leading-tight">
            <Layers className="h-5 w-5 text-emerald-400" />
            리스크 스냅샷
          </CardTitle>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-3 text-stone-300 hover:text-white hover:bg-stone-800"
            onClick={() => setIsExpanded((prev) => !prev)}
          >
            {isExpanded ? (
              <>
                <ChevronUp className="h-4 w-4 mr-1" />
                접기
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4 mr-1" />
                펼치기
              </>
            )}
          </Button>
        </div>
      </CardHeader>
      {isExpanded && (
        <CardContent className="space-y-3 pt-3">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
            <div className="rounded-md border border-stone-800 bg-[#080d0a] p-3">
              <div className="flex items-center gap-2 text-xs text-stone-400">
                <Wallet className="h-4 w-4 text-emerald-400" />
                보유 현금
              </div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-emerald-300">
                {hideAssetAmounts ? '비공개' : formatKoreanCurrency(cashTotal)}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                현금 비중 <span className="font-mono tabular-nums text-stone-400">{formatPercent(cashRatio)}</span>
              </div>
            </div>

            <div className="rounded-md border border-stone-800 bg-[#080d0a] p-3">
              <div className="flex items-center gap-2 text-xs text-stone-400">
                <PieChart className="h-4 w-4 text-emerald-400" />
                편중도
              </div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-emerald-300">
                {formatPercent(concentration)}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {topBucket.label}
              </div>
            </div>

            <div className="rounded-md border border-stone-800 bg-[#080d0a] p-3">
              <div className="flex items-center gap-2 text-xs text-stone-400">
                <Brain className="h-4 w-4 text-emerald-400" />
                Fear &amp; Greed
              </div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-emerald-300">
                {fearGreedValue ?? '—'}
              </div>
              <Badge variant="outline" className={`mt-2 text-xs ${fearGreedLabel.color}`}>
                {fearGreedLabel.text}
              </Badge>
              <IndicatorProvenance
                indicatorKey="fearGreedIndex"
                psychologyCheck={journal.psychologyCheck}
                requestedDate={journal.date}
                valuePresent={typeof fearGreedValue === 'number'}
              />
            </div>

            <div className="rounded-md border border-stone-800 bg-[#080d0a] p-3">
              <div className="flex items-center gap-2 text-xs text-stone-400">
                <Layers className="h-4 w-4 text-emerald-400" />
                총 자산
              </div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-emerald-300">
                {hideAssetAmounts ? '비공개' : formatKoreanCurrency(totalAssets)}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                최신 일지 기준
              </div>
            </div>
          </div>
          <div className="rounded-md border border-stone-800 bg-[#080d0a] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className={dxyValue ? 'border-emerald-800 bg-emerald-950/30 text-emerald-300' : 'border-stone-700 bg-stone-900/60 text-stone-400'}
              >
                DXY {dxyValue || '미수신'}
              </Badge>
              <Badge
                variant="outline"
                className={us10yValue ? 'border-stone-700 bg-stone-900/60 text-stone-300' : 'border-stone-700 bg-stone-900/60 text-stone-500'}
              >
                US10Y {us10yValue || '미수신'}
              </Badge>
              {isMacroDataMissing && (
                <span className="text-xs text-stone-400">
                  일부 거시지표가 비어 있습니다. `FRED_API_KEY` 또는 지표 API 응답을 확인하세요.
                </span>
              )}
            </div>
          </div>
          {extraContent && (
            <div className="space-y-3">
              {extraContent}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
};
