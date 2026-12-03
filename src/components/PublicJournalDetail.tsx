import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeft, User, Calendar, DollarSign, CheckCircle, FileText, ChevronDown, ChevronUp, Brain, Eye } from 'lucide-react';
import { PublicJournalSearchResult, type IndicatorKey } from '@/types/investment';
import { getImportantMemoTag, getMemoText } from '@/utils/memo';
import { IndicatorProvenance } from './IndicatorProvenance';
import { getJournalExchangeRate } from '@/utils/exchangeRate';

interface PublicJournalDetailProps {
  result: PublicJournalSearchResult;
  onBack: () => void;
  exchangeRate: number;
}

export const PublicJournalDetail: React.FC<PublicJournalDetailProps> = ({ 
  result, 
  onBack, 
  exchangeRate 
}) => {
  const { journal, user_profile } = result;
  const memoText = getMemoText(journal.memo);
  const importantTag = getImportantMemoTag(journal.memo);
  const effectiveRate = getJournalExchangeRate(journal, exchangeRate);
  
  const [expandedSections, setExpandedSections] = useState({
    assets: true,
    assetDetails: false,
    trades: !!(journal.trades && journal.trades.trim().length > 0),
    psychology: true,
    psychologyExtras: false,
    checklists: true,
    memo: !!memoText || !!(journal.marketIssues && journal.marketIssues.trim().length > 0)
  });

  const toggleSection = (section: keyof typeof expandedSections) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  // 안전한 데이터 접근을 위한 기본값 설정
  const safeJournal = {
    ...journal,
    foreignStocks: journal.foreignStocks || [],
    domesticStocks: journal.domesticStocks || [],
    cryptocurrency: journal.cryptocurrency || [],
    cash: journal.cash || { krw: 0, usd: 0 },
    psychologyCheck: journal.psychologyCheck || {},
    bullMarketChecklist: journal.bullMarketChecklist || [],
    bearMarketChecklist: journal.bearMarketChecklist || []
  };

  // 자산 계산
  const foreignStocksTotal = safeJournal.foreignStocks.reduce((sum, stock) => {
    const price = Number(stock?.price) || 0;
    const quantity = Number(stock?.quantity) || 0;
    return sum + (price * quantity);
  }, 0);
  const foreignStocksTotalKRW = foreignStocksTotal * effectiveRate;

  const domesticStocksTotal = safeJournal.domesticStocks.reduce((sum, stock) => {
    const price = Number(stock?.price) || 0;
    const quantity = Number(stock?.quantity) || 0;
    return sum + (price * quantity);
  }, 0);

  const cryptoTotal = safeJournal.cryptocurrency.reduce((sum, stock) => {
    const price = Number(stock?.price) || 0;
    const quantity = Number(stock?.quantity) || 0;
    return sum + (price * quantity);
  }, 0);
  const cryptoTotalKRW = cryptoTotal * effectiveRate;

  const cashKrw = Number(safeJournal.cash.krw) || 0;
  const cashUsd = Number(safeJournal.cash.usd) || 0;
  const cashTotal = cashKrw + (cashUsd * effectiveRate);

  const totalAssets = foreignStocksTotalKRW + domesticStocksTotal + cryptoTotalKRW + cashTotal;

  const formatNumber = (num: number) => {
    return isNaN(num) ? '0' : Math.floor(num).toLocaleString();
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('ko-KR');
  };

  // Fear & Greed Index 레벨 표시 함수
  const getFearGreedLevel = (index: number) => {
    if (index >= 75) return { text: 'Extreme Greed', color: 'text-red-500' };
    if (index >= 55) return { text: 'Greed', color: 'text-emerald-400' };
    if (index >= 45) return { text: 'Neutral', color: 'text-stone-400' };
    if (index >= 25) return { text: 'Fear', color: 'text-blue-500' };
    return { text: 'Extreme Fear', color: 'text-green-500' };
  };

  const coreIndicators: { label: string; value?: string; indicatorKey: IndicatorKey }[] = [
    { label: 'VIX', value: safeJournal.psychologyCheck.vixIndex, indicatorKey: 'vixIndex' },
    { label: 'Put/Call Ratio', value: safeJournal.psychologyCheck.putCallRatio, indicatorKey: 'putCallRatio' },
    { label: 'S&P 500 RSI (14)', value: safeJournal.psychologyCheck.sp500Rsi14, indicatorKey: 'sp500Rsi14' },
    { label: '달러 인덱스 (DXY)', value: safeJournal.psychologyCheck.dxyIndex, indicatorKey: 'dxyIndex' },
    { label: '미국 10년물 금리', value: safeJournal.psychologyCheck.us10yYield, indicatorKey: 'us10yYield' }
  ];

  const extraIndicators: { label: string; value?: string; indicatorKey?: IndicatorKey; periodic?: boolean }[] = [
    { label: 'GDPNow (미국)', value: safeJournal.psychologyCheck.gdpNow, indicatorKey: 'gdpNow', periodic: true },
    { label: 'High Yield Spread', value: safeJournal.psychologyCheck.highYieldSpread, indicatorKey: 'highYieldSpread' },
    { label: 'Fed 금리 동결 확률', value: safeJournal.psychologyCheck.fedFundsProbability },
    { label: '실업률', value: safeJournal.psychologyCheck.unemploymentRate, indicatorKey: 'unemploymentRate', periodic: true },
    { label: 'M2 유동성 (미국기준)', value: safeJournal.psychologyCheck.m2MoneySupply, indicatorKey: 'm2MoneySupply', periodic: true },
    { label: '마진 부채', value: safeJournal.psychologyCheck.marginDebt },
    { label: '신용잔고비율', value: safeJournal.psychologyCheck.marginRatio || safeJournal.psychologyCheck.confidenceLevel }
  ];

  const panelClass = 'overflow-hidden rounded-lg border border-stone-800 bg-[#0c120e] shadow-none';
  const panelHeaderClass = 'cursor-pointer border-b border-stone-800/80 bg-[#101711] px-3 py-3 sm:px-4';
  const panelTitleClass = 'flex w-full items-center justify-between gap-2 text-base font-semibold text-stone-100';
  const kickerClass = 'text-[11px] font-medium uppercase tracking-[0.16em] text-emerald-500';
  const metricClass = 'min-w-0 rounded-md border border-stone-800/80 bg-[#080d0a] p-3';
  const numberClass = 'font-mono tabular-nums text-emerald-300';
  const bodyPanelClass = 'whitespace-pre-wrap break-words rounded-md border border-stone-800/80 bg-[#080d0a] p-3 font-sans text-base leading-7 text-stone-200';

  return (
    <div className="mx-auto min-h-screen max-w-6xl space-y-3 rounded-lg border border-stone-800/80 bg-[#080c09] p-2 font-sans text-stone-100 shadow-none sm:p-4">
      {/* 헤더 - 공개 일지임을 표시 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className={kickerClass}>Public Journal / Read Only</div>
          <h1 className="mt-1 break-keep text-lg font-semibold text-stone-100 sm:text-xl">
            <span className="font-mono tabular-nums text-emerald-300">{formatDate(journal.date)}</span>{' '}
            투자일지
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <User className="h-4 w-4 text-emerald-400" />
            <span className="text-sm font-medium text-stone-200">
              {user_profile.display_name || user_profile.nickname}
            </span>
            <Badge variant="outline" className="rounded-md border-stone-700 font-sans text-stone-400">
              @{user_profile.nickname}
            </Badge>
            <Badge className="rounded-md border border-emerald-800 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950/40">
              <Eye className="mr-1 h-3 w-3" />
              공개 일지
            </Badge>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="w-fit rounded-md border border-stone-700 bg-[#101711] text-stone-200 hover:border-emerald-700 hover:bg-[#142019] hover:text-emerald-200"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          뒤로가기
        </Button>
      </div>

      {/* 사용자 정보 */}
      {user_profile.bio && (
        <Card className={panelClass}>
          <CardContent className="p-3">
            <div className="mb-1 flex items-center gap-2">
              <User className="h-4 w-4 text-emerald-400" />
              <span className={kickerClass}>작성자 소개</span>
            </div>
            <p className="break-words text-base leading-7 text-stone-200">{user_profile.bio}</p>
          </CardContent>
        </Card>
      )}

      {/* 자산 현황 */}
      <Card className={panelClass}>
        <CardHeader className={panelHeaderClass} onClick={() => toggleSection('assets')}>
          <CardTitle className={panelTitleClass}>
            <div className="flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-emerald-400" />
              자산 현황
            </div>
            {expandedSections.assets ? <ChevronUp className="h-4 w-4 text-stone-500" /> : <ChevronDown className="h-4 w-4 text-stone-500" />}
          </CardTitle>
        </CardHeader>
        {expandedSections.assets && (
          <CardContent className="p-3">
            <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
              <div className={metricClass}>
                <div className={kickerClass}>Total Assets</div>
                <div className={`${numberClass} mt-1 break-words text-base font-semibold`}>
                  {formatNumber(journal.totalAssets || totalAssets)}원
                </div>
              </div>
              <div className={metricClass}>
                <div className={kickerClass}>해외주식</div>
                <div className={`${numberClass} mt-1 break-words text-base text-stone-100`}>
                  {formatNumber(foreignStocksTotalKRW)}원
                </div>
                <div className="mt-1 font-mono text-xs tabular-nums text-stone-500">
                  ${formatNumber(foreignStocksTotal)}
                </div>
              </div>
              <div className={metricClass}>
                <div className={kickerClass}>국내주식</div>
                <div className={`${numberClass} mt-1 break-words text-base text-stone-100`}>
                  {formatNumber(domesticStocksTotal)}원
                </div>
              </div>
            </div>

            {/* 자산 상세 */}
            <div className="mt-3 border-t border-stone-800 pt-2">
              <Button
                variant="ghost"
                onClick={() => toggleSection('assetDetails')}
                className="flex w-full items-center justify-between rounded-md px-2 text-stone-300 hover:bg-[#142019] hover:text-emerald-200"
              >
                <span>자산 상세 보기</span>
                {expandedSections.assetDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </Button>

              {expandedSections.assetDetails && (
                <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* 해외주식 */}
                  {safeJournal.foreignStocks.length > 0 && (
                    <div className="min-w-0">
                      <h3 className="mb-2 flex items-center gap-2">
                        <Badge variant="outline" className="rounded-md border-emerald-800 bg-emerald-950/30 text-emerald-300">해외주식</Badge>
                      </h3>
                      <div className="space-y-2">
                        {safeJournal.foreignStocks.map((stock, index) => (
                          <div key={stock.id || index} className="flex min-w-0 flex-col gap-1 rounded-md border border-stone-800/80 bg-[#080d0a] p-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                            <div className="min-w-0">
                              <div className="break-all font-mono text-sm font-medium text-emerald-300">{stock.symbol || '미지정'}</div>
                              <div className="font-mono text-xs tabular-nums text-stone-400">
                                {formatNumber(stock.quantity || 0)}주 × ${formatNumber(stock.price || 0)}
                              </div>
                            </div>
                            <div className="min-w-0 min-[420px]:text-right">
                              <div className={`${numberClass} break-words text-base text-stone-100`}>
                                {formatNumber((stock.price || 0) * (stock.quantity || 0) * effectiveRate)}원
                              </div>
                              <div className="font-mono text-xs tabular-nums text-stone-500">
                                ${formatNumber((stock.price || 0) * (stock.quantity || 0))}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 국내주식 */}
                  {safeJournal.domesticStocks.length > 0 && (
                    <div className="min-w-0">
                      <h3 className="mb-2 flex items-center gap-2">
                        <Badge variant="outline" className="rounded-md border-stone-700 bg-stone-900/60 text-stone-300">국내주식</Badge>
                      </h3>
                      <div className="space-y-2">
                        {safeJournal.domesticStocks.map((stock, index) => (
                          <div key={stock.id || index} className="flex min-w-0 flex-col gap-1 rounded-md border border-stone-800/80 bg-[#080d0a] p-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                            <div className="min-w-0">
                              <div className="break-all font-mono text-sm font-medium text-emerald-300">{stock.symbol || '미지정'}</div>
                              <div className="font-mono text-xs tabular-nums text-stone-400">
                                {formatNumber(stock.quantity || 0)}주 × {formatNumber(stock.price || 0)}원
                              </div>
                            </div>
                            <div className={`${numberClass} break-words text-base text-stone-100`}>
                              {formatNumber((stock.price || 0) * (stock.quantity || 0))}원
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        )}
      </Card>

      {/* 심리지표 섹션 */}
      {safeJournal.psychologyCheck && (
        <Card className={panelClass}>
          <CardHeader className={panelHeaderClass} onClick={() => toggleSection('psychology')}>
            <CardTitle className={panelTitleClass}>
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-emerald-400" />
                시장 심리
              </div>
              {expandedSections.psychology ? <ChevronUp className="h-4 w-4 text-stone-500" /> : <ChevronDown className="h-4 w-4 text-stone-500" />}
            </CardTitle>
          </CardHeader>
          {expandedSections.psychology && (
            <CardContent className="p-3">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                <div className={`${metricClass} col-span-2 md:col-span-1`}>
                  <div className={kickerClass}>Fear &amp; Greed Index</div>
                  <div className={`${numberClass} mt-1 text-xl font-semibold`}>
                    {safeJournal.psychologyCheck.fearGreedIndex ?? '—'}
                  </div>
                  {typeof safeJournal.psychologyCheck.fearGreedIndex === 'number' ? (
                    <div className={`mt-1 text-xs font-medium ${getFearGreedLevel(safeJournal.psychologyCheck.fearGreedIndex).color}`}>
                      {getFearGreedLevel(safeJournal.psychologyCheck.fearGreedIndex).text}
                    </div>
                  ) : (
                    <div className="mt-1 text-xs font-medium text-stone-500">데이터 없음</div>
                  )}
                  <IndicatorProvenance
                    indicatorKey="fearGreedIndex"
                    psychologyCheck={safeJournal.psychologyCheck}
                    requestedDate={journal.date}
                    valuePresent={typeof safeJournal.psychologyCheck.fearGreedIndex === 'number'}
                  />
                </div>

                {coreIndicators.map((indicator) => (
                  <div key={indicator.label} className={metricClass}>
                    <div className="min-h-[32px] text-[11px] font-medium leading-4 tracking-[0.08em] text-stone-500">{indicator.label}</div>
                    <div className={`${numberClass} mt-1 break-words text-base font-semibold text-stone-100`}>
                      {indicator.value || '-'}
                    </div>
                    <IndicatorProvenance
                      indicatorKey={indicator.indicatorKey}
                      psychologyCheck={safeJournal.psychologyCheck}
                      requestedDate={journal.date}
                      valuePresent={Boolean(indicator.value?.trim())}
                    />
                  </div>
                ))}
              </div>

              <div className="mt-2 flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleSection('psychologyExtras')}
                  className="rounded-md text-stone-400 hover:bg-[#142019] hover:text-emerald-200"
                >
                  {expandedSections.psychologyExtras ? '접기' : '더보기'}
                  {expandedSections.psychologyExtras ? <ChevronUp className="ml-2 h-4 w-4" /> : <ChevronDown className="ml-2 h-4 w-4" />}
                </Button>
              </div>

              {expandedSections.psychologyExtras && (
                <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
                  {extraIndicators.map((indicator) => (
                    <div key={indicator.label} className={metricClass}>
                      <div className="min-h-[32px] text-[11px] font-medium leading-4 tracking-[0.08em] text-stone-500">{indicator.label}</div>
                      <div className={`${numberClass} mt-1 break-words text-base font-semibold text-stone-100`}>
                        {indicator.value || '-'}
                      </div>
                      {indicator.indicatorKey && (
                        <IndicatorProvenance
                          indicatorKey={indicator.indicatorKey}
                          psychologyCheck={safeJournal.psychologyCheck}
                          requestedDate={journal.date}
                          periodic={indicator.periodic}
                          valuePresent={Boolean(indicator.value?.trim())}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          )}
        </Card>
      )}

      {/* 매매내역 */}
      {journal.trades && (
        <Card className={panelClass}>
          <CardHeader className={panelHeaderClass} onClick={() => toggleSection('trades')}>
            <CardTitle className={panelTitleClass}>
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-emerald-400" />
                매매내역
              </div>
              {expandedSections.trades ? <ChevronUp className="h-4 w-4 text-stone-500" /> : <ChevronDown className="h-4 w-4 text-stone-500" />}
            </CardTitle>
          </CardHeader>
          {expandedSections.trades && (
            <CardContent className="p-3">
              <div className={bodyPanelClass}>{journal.trades}</div>
            </CardContent>
          )}
        </Card>
      )}

      {/* 체크리스트 */}
      {(safeJournal.bullMarketChecklist.length > 0 || safeJournal.bearMarketChecklist.length > 0) && (
        <Card className={panelClass}>
          <CardHeader className={panelHeaderClass} onClick={() => toggleSection('checklists')}>
            <CardTitle className={panelTitleClass}>
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-emerald-400" />
                투자 체크리스트
              </div>
              {expandedSections.checklists ? <ChevronUp className="h-4 w-4 text-stone-500" /> : <ChevronDown className="h-4 w-4 text-stone-500" />}
            </CardTitle>
          </CardHeader>
          {expandedSections.checklists && (
            <CardContent className="p-3">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* 상승장 체크리스트 */}
                {safeJournal.bullMarketChecklist.length > 0 && (
                  <div className="min-w-0">
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-emerald-300">상승장 체크리스트</h3>
                    <div className="space-y-1.5">
                      {safeJournal.bullMarketChecklist.map((item, index) => (
                        <div key={item.id || index} className="flex items-start gap-2 rounded-md border border-stone-800/70 bg-[#080d0a] px-3 py-2 text-base leading-7 text-stone-200">
                          <span className="mt-0.5 shrink-0 font-mono text-emerald-400">{item.checked ? '■' : '□'}</span>
                          <span className="min-w-0 break-words">{item.text}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 font-mono text-xs tabular-nums text-stone-500">
                      {safeJournal.bullMarketChecklist.filter(item => item.checked).length} / {safeJournal.bullMarketChecklist.length} checked
                    </div>
                  </div>
                )}

                {/* 하락장 체크리스트 */}
                {safeJournal.bearMarketChecklist.length > 0 && (
                  <div className="min-w-0">
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-rose-300">하락장 체크리스트</h3>
                    <div className="space-y-1.5">
                      {safeJournal.bearMarketChecklist.map((item, index) => (
                        <div key={item.id || index} className="flex items-start gap-2 rounded-md border border-stone-800/70 bg-[#080d0a] px-3 py-2 text-base leading-7 text-stone-200">
                          <span className="mt-0.5 shrink-0 font-mono text-rose-400">{item.checked ? '■' : '□'}</span>
                          <span className="min-w-0 break-words">{item.text}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 font-mono text-xs tabular-nums text-stone-500">
                      {safeJournal.bearMarketChecklist.filter(item => item.checked).length} / {safeJournal.bearMarketChecklist.length} checked
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* 시장 이슈 및 메모 */}
      {(journal.marketIssues || memoText) && (
        <Card className={panelClass}>
          <CardHeader className={panelHeaderClass} onClick={() => toggleSection('memo')}>
            <CardTitle className={panelTitleClass}>
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-emerald-400" />
                메모 및 이슈
              </div>
              {expandedSections.memo ? <ChevronUp className="h-4 w-4 text-stone-500" /> : <ChevronDown className="h-4 w-4 text-stone-500" />}
            </CardTitle>
          </CardHeader>
          {expandedSections.memo && (
            <CardContent className="p-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {journal.marketIssues && (
                  <div className="min-w-0">
                    <h3 className={`${kickerClass} mb-2`}>시장 이슈</h3>
                    <div className={bodyPanelClass}>{journal.marketIssues}</div>
                  </div>
                )}

                {memoText && (
                  <div className="min-w-0">
                    <h3 className={`${kickerClass} mb-2`}>투자 메모</h3>
                    <div className={bodyPanelClass}>
                      {importantTag && (
                        <div className="mb-2 font-sans text-sm font-semibold text-emerald-300">#{importantTag}</div>
                      )}
                      {memoText}
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* 안내 메시지 */}
      <Card className={panelClass}>
        <CardContent className="p-3">
          <div className="mb-1 flex items-center gap-2 text-emerald-300">
            <Eye className="h-4 w-4" />
            <span className="text-sm font-medium">공개 일지 보기</span>
          </div>
          <p className="text-sm leading-6 text-stone-400">
            이 일지는 <strong className="font-sans text-stone-300">@{user_profile.nickname}</strong>님이 공개로 설정한 투자일지입니다.
            읽기 전용으로만 볼 수 있으며, 수정이나 삭제는 불가능합니다.
          </p>
        </CardContent>
      </Card>
    </div>
  );
};
