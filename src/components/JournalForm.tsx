import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
// NOTE: when bundling the application the Lucide icons can be tree‑shaken and may
// not always register correctly when referenced by their original names.  To
// avoid run‑time errors such as `ReferenceError: TrendingUp is not defined` we
// import the TrendingUp icon under a unique alias.  This explicit import
// ensures the symbol is defined at run‑time and makes it clear where the
// component originates.
import {
  ArrowLeft,
  Save,
  Calculator,
  Brain,
  RefreshCw,
  Plus,
  Minus,
  DollarSign,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  TrendingUp as LucideTrendingUp,
} from 'lucide-react';
import { InvestmentJournal, ChecklistItem, PlanStatus, PsychologyCheck, IndicatorKey } from '@/types/investment';
import { getDefaultChecklists } from '@/lib/storage';
import { AssetInput } from './AssetInput';
import { IndicatorProvenance } from './IndicatorProvenance';
import { fetchComprehensivePsychologyData, getAccurateExchangeRate } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { buildMemoEntries, normalizeMemoEntries } from '@/utils/memo';
import { formatZeroableNumberInput, journalFormTone, parseNumberInputValue } from '@/lib/journalFormFields';
import { buildAssetQuantityMemory, getInheritedPortfolio } from '@/lib/assetQuantityMemory';

interface JournalFormProps {
  onSubmit: (journal: InvestmentJournal) => void | Promise<void>;
  initialData?: InvestmentJournal | null;
  journalHistory?: InvestmentJournal[];
  onCancel: () => void;
}

export const JournalForm: React.FC<JournalFormProps> = ({
  onSubmit,
  initialData,
  journalHistory = [],
  onCancel,
}) => {
  const initialMemoEntries = normalizeMemoEntries(initialData?.memo);
  const inheritedPortfolio = useMemo(() => getInheritedPortfolio(journalHistory), [journalHistory]);
  const quantityMemory = useMemo(() => buildAssetQuantityMemory(journalHistory), [journalHistory]);
  const [memoText, setMemoText] = useState(initialMemoEntries[0]?.text ?? '');
  const [isImportantMemo, setIsImportantMemo] = useState(initialMemoEntries[0]?.isImportant ?? false);
  const [importantTag, setImportantTag] = useState(initialMemoEntries[0]?.importantTag ?? '');
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState<InvestmentJournal>({
    id: initialData?.id || '',
    date: initialData?.date || new Date().toISOString().split('T')[0],
    totalAssets: initialData?.totalAssets || 0,
    evaluation: initialData?.evaluation || 0,
    exchangeRate: initialData?.exchangeRate ?? 1300,
    foreignStocks: initialData?.foreignStocks || inheritedPortfolio.foreignStocks,
    domesticStocks: initialData?.domesticStocks || inheritedPortfolio.domesticStocks,
    cash: initialData?.cash || inheritedPortfolio.cash,
    cryptocurrency: initialData?.cryptocurrency || inheritedPortfolio.cryptocurrency,
    trades: initialData?.trades || '',
    psychologyCheck: initialData?.psychologyCheck || {
      fearGreedIndex: undefined,
      confidenceLevel: '',
      m2MoneySupply: '',
      marginDebt: '',
      marginRatio: '',
      vixIndex: '',
      putCallRatio: '',
      sp500Rsi14: '',
      dxyIndex: '',
      us10yYield: '',
      gdpNow: '',
      highYieldSpread: '',
      fedFundsProbability: '',
      unemploymentRate: '',
      marketSentiments: []
    },
    bullMarketChecklist: initialData?.bullMarketChecklist || [],
    bearMarketChecklist: initialData?.bearMarketChecklist || [],
    marketIssues: initialData?.marketIssues || '',
    memo: initialMemoEntries,
    planText: initialData?.planText || '',
    executionText: initialData?.executionText || '',
    deviationReason: initialData?.deviationReason || '',
    planStatus: initialData?.planStatus || 'planned'
  });

  const [exchangeRate, setExchangeRate] = useState(initialData?.exchangeRate ?? 1300);
  const [psychologyLoading, setPsychologyLoading] = useState(false);
  const [exchangeRateLoading, setExchangeRateLoading] = useState(false);
  const [showExtraIndicators, setShowExtraIndicators] = useState(false);
  const [lastIndicatorDate, setLastIndicatorDate] = useState<string | null>(null);

  // 초기 체크리스트 설정 (이전 기록 반영 로직 추가)
  useEffect(() => {
    const initializeChecklists = async () => {
      // 1. 수정 모드인 경우: 기존 데이터 그대로 사용
      if (initialData) {
        setFormData(prev => ({
          ...prev,
          bullMarketChecklist: initialData.bullMarketChecklist || [],
          bearMarketChecklist: initialData.bearMarketChecklist || []
        }));
        return;
      }

      // 2. 새 일지 작성 모드인 경우: 가장 최근 일지의 체크리스트 항목을 가져와서 체크만 해제
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: latestJournals } = await supabase
            .from('investment_journals')
            .select('bull_market_checklist, bear_market_checklist')
            .eq('user_id', user.id)
            .order('date', { ascending: false })
            .limit(1);

          if (latestJournals && latestJournals.length > 0) {
            const latest = latestJournals[0];
            
            // 최근 일지의 체크리스트가 있으면 그것을 사용하되, checked 상태만 false로 초기화
            if (latest.bull_market_checklist && latest.bull_market_checklist.length > 0) {
              const inheritedBullList = latest.bull_market_checklist.map((item: ChecklistItem) => ({
                ...item,
                checked: false // 체크 해제
              }));
              
              setFormData(prev => ({
                ...prev,
                bullMarketChecklist: inheritedBullList
              }));
            } else {
              // 최근 일지에 체크리스트가 없으면 기본값 사용
              loadDefaultChecklists('bull');
            }

            if (latest.bear_market_checklist && latest.bear_market_checklist.length > 0) {
              const inheritedBearList = latest.bear_market_checklist.map((item: ChecklistItem) => ({
                ...item,
                checked: false // 체크 해제
              }));
              
              setFormData(prev => ({
                ...prev,
                bearMarketChecklist: inheritedBearList
              }));
            } else {
              // 최근 일지에 체크리스트가 없으면 기본값 사용
              loadDefaultChecklists('bear');
            }
          } else {
            // 작성된 일지가 하나도 없으면 기본값 사용
            loadDefaultChecklists('all');
          }
        }
      } catch (error) {
        console.error('❌ 최근 체크리스트 로드 실패:', error);
        loadDefaultChecklists('all');
      }
    };

    void initializeChecklists();

    // 초기 로드 시 환율 가져오기
    if (!initialData?.exchangeRate) {
      fetchExchangeRate();
    }
  }, [initialData]);

  useEffect(() => {
    const memoEntries = normalizeMemoEntries(initialData?.memo);
    setMemoText(memoEntries[0]?.text ?? '');
    setIsImportantMemo(memoEntries[0]?.isImportant ?? false);
    setImportantTag(memoEntries[0]?.importantTag ?? '');
  }, [initialData]);

  useEffect(() => {
    setFormData(prev => ({
      ...prev,
      memo: buildMemoEntries(memoText, isImportantMemo, importantTag)
    }));
  }, [memoText, isImportantMemo, importantTag]);

  useEffect(() => {
    setFormData(prev => ({
      ...prev,
      exchangeRate
    }));
  }, [exchangeRate]);

  // 기본 체크리스트 로드 함수
  const loadDefaultChecklists = (type: 'bull' | 'bear' | 'all') => {
    const defaultChecklists = getDefaultChecklists();
    
    if (type === 'bull' || type === 'all') {
      const bullMarketChecklist: ChecklistItem[] = defaultChecklists.bullMarket.map((text, index) => ({
        id: `bull-${index}`,
        text,
        checked: false
      }));
      setFormData(prev => ({ ...prev, bullMarketChecklist }));
    }
    
    if (type === 'bear' || type === 'all') {
      const bearMarketChecklist: ChecklistItem[] = defaultChecklists.bearMarket.map((text, index) => ({
        id: `bear-${index}`,
        text,
        checked: false
      }));
      setFormData(prev => ({ ...prev, bearMarketChecklist }));
    }
  };

  // 🔥 환율 자동 불러오기
  const fetchExchangeRate = async () => {
    setExchangeRateLoading(true);
    try {
      const rate = await getAccurateExchangeRate();
      setExchangeRate(rate);
    } catch (error) {
      console.error('❌ 환율 fetch 실패:', error);
    } finally {
      setExchangeRateLoading(false);
    }
  };

  // 🔥 심리지표 자동 패치 함수 (개선됨)
  const fetchPsychologyIndicators = useCallback(async (options?: { silent?: boolean; dateOverride?: string }) => {
    setPsychologyLoading(true);
    const targetDate = options?.dateOverride || formData.date || new Date().toISOString().split('T')[0];
    try {
      const psychologyData = await fetchComprehensivePsychologyData(targetDate);
      
      setFormData(prev => {
        const nextPsychology = { ...prev.psychologyCheck };
        nextPsychology.indicatorProvenance = (psychologyData as PsychologyCheck).indicatorProvenance;
        if (typeof psychologyData.fearGreedIndex === 'number') {
          nextPsychology.fearGreedIndex = psychologyData.fearGreedIndex;
        }
        if (psychologyData.m2MoneySupply) nextPsychology.m2MoneySupply = psychologyData.m2MoneySupply;
        if (psychologyData.marginDebt) nextPsychology.marginDebt = psychologyData.marginDebt;
        if (psychologyData.marginRatio) {
          nextPsychology.marginRatio = psychologyData.marginRatio;
          nextPsychology.confidenceLevel = psychologyData.marginRatio; // 호환성 유지
        }

        if (psychologyData.vixIndex) nextPsychology.vixIndex = psychologyData.vixIndex;
        if (psychologyData.putCallRatio) nextPsychology.putCallRatio = psychologyData.putCallRatio;
        if (psychologyData.sp500Rsi14) nextPsychology.sp500Rsi14 = psychologyData.sp500Rsi14;
        if (psychologyData.dxyIndex) nextPsychology.dxyIndex = psychologyData.dxyIndex;
        if (psychologyData.us10yYield) nextPsychology.us10yYield = psychologyData.us10yYield;
        if (psychologyData.gdpNow) nextPsychology.gdpNow = psychologyData.gdpNow;
        if (psychologyData.highYieldSpread) nextPsychology.highYieldSpread = psychologyData.highYieldSpread;
        if (psychologyData.unemploymentRate) nextPsychology.unemploymentRate = psychologyData.unemploymentRate;

        return {
          ...prev,
          psychologyCheck: nextPsychology
        };
      });

      setLastIndicatorDate(targetDate);

      if (!options?.silent) {
        const lines = [
          typeof psychologyData.fearGreedIndex === 'number' ? `Fear & Greed: ${psychologyData.fearGreedIndex}` : null,
          psychologyData.vixIndex ? `VIX: ${psychologyData.vixIndex}` : null,
          psychologyData.putCallRatio ? `Put/Call: ${psychologyData.putCallRatio}` : null,
          psychologyData.us10yYield ? `미국 10Y: ${psychologyData.us10yYield}` : null
        ].filter(Boolean);
        alert(lines.length > 0
          ? `심리지표가 업데이트되었습니다!\n\n${lines.join('\n')}`
          : '조회 가능한 심리지표가 없습니다. 수동으로 입력해 주세요.');
      }
    } catch (error) {
      console.error('❌ 심리지표 fetch 실패:', error);
      if (!options?.silent) {
        alert('심리지표 업데이트에 실패했습니다. 수동으로 입력해주세요.');
      }
    } finally {
      setPsychologyLoading(false);
    }
  }, [formData.date]);

  useEffect(() => {
    if (initialData) return;
    if (!formData.date) return;
    if (formData.date === lastIndicatorDate) return;
    fetchPsychologyIndicators({ silent: true, dateOverride: formData.date });
  }, [fetchPsychologyIndicators, formData.date, initialData, lastIndicatorDate]);

  // 총 자산 계산
  const calculateTotalAssets = useCallback(() => {
    const foreignTotal = formData.foreignStocks.reduce((sum, stock) => 
      sum + (stock.price * stock.quantity), 0) * exchangeRate;
    
    const domesticTotal = formData.domesticStocks.reduce((sum, stock) => 
      sum + (stock.price * stock.quantity), 0);
    
    const cryptoTotal = formData.cryptocurrency.reduce((sum, crypto) => 
      sum + (crypto.price * crypto.quantity), 0) * exchangeRate;
    
    const cashTotal = (formData.cash.krw || 0) + ((formData.cash.usd || 0) * exchangeRate);
    
    const total = foreignTotal + domesticTotal + cryptoTotal + cashTotal;
    
    setFormData(prev => ({
      ...prev,
      totalAssets: Math.floor(total)
    }));
  }, [formData.foreignStocks, formData.domesticStocks, formData.cryptocurrency, formData.cash, exchangeRate]);

  useEffect(() => {
    calculateTotalAssets();
  }, [calculateTotalAssets]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSubmit(formData);
    } finally {
      setSaving(false);
    }
  };

  // 체크리스트 항목 추가/삭제/수정 함수들
  const addChecklistItem = (type: 'bullMarketChecklist' | 'bearMarketChecklist') => {
    const newItem: ChecklistItem = {
      id: `${type}-${Date.now()}`,
      text: '',
      checked: false
    };
    setFormData(prev => ({
      ...prev,
      [type]: [...prev[type], newItem]
    }));
  };

  const removeChecklistItem = (type: 'bullMarketChecklist' | 'bearMarketChecklist', index: number) => {
    setFormData(prev => ({
      ...prev,
      [type]: prev[type].filter((_, i) => i !== index)
    }));
  };

  const updateChecklistText = (type: 'bullMarketChecklist' | 'bearMarketChecklist', index: number, text: string) => {
    setFormData(prev => ({
      ...prev,
      [type]: prev[type].map((item, i) => i === index ? { ...item, text } : item)
    }));
  };

  const updateChecklistItem = (type: 'bullMarketChecklist' | 'bearMarketChecklist', index: number, checked: boolean) => {
    setFormData(prev => ({
      ...prev,
      [type]: prev[type].map((item, i) => i === index ? { ...item, checked } : item)
    }));
  };

  const updatePsychologyField = (key: IndicatorKey, value: string | number | undefined) => {
    setFormData((prev) => {
      const indicatorProvenance = { ...prev.psychologyCheck?.indicatorProvenance };
      delete indicatorProvenance[key];
      return {
        ...prev,
        psychologyCheck: {
          ...prev.psychologyCheck,
          [key]: value,
          indicatorProvenance,
        },
      };
    });
  };

  const handleAssetChange = useCallback((type: 'foreignStocks' | 'domesticStocks' | 'cryptocurrency', stocks: InvestmentJournal['foreignStocks']) => {
    setFormData(prev => ({ ...prev, [type]: stocks }));
  }, []);

  const formatNumber = (num: number) => new Intl.NumberFormat('ko-KR').format(num);

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className={journalFormTone.pageShell}>
      <div className="max-w-6xl mx-auto p-3 sm:p-6">
        <div className={["flex items-center justify-between gap-3 mb-6 sticky top-0 z-20 py-3", journalFormTone.stickyHeader].join(" ")}>
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCancel}
              aria-label="일지 목록으로 돌아가기"
              className="min-h-11 text-stone-400 hover:bg-stone-900 hover:text-stone-100"
            >
              <ArrowLeft className="h-5 w-5 sm:mr-2" aria-hidden="true" />
              <span className="hidden sm:inline">돌아가기</span>
            </Button>
            <div className="min-w-0">
              <div className="terminal-kicker">JOURNAL / {initialData ? 'EDIT' : 'NEW ENTRY'}</div>
              <h1 className="truncate text-base font-semibold text-stone-100 sm:text-xl">
                {initialData ? '투자일지 수정' : '새 투자일지 작성'}
              </h1>
            </div>
          </div>
          <Button
            type="submit"
            disabled={saving}
            className="min-h-11 shrink-0 rounded-md bg-green-400 px-4 font-semibold text-stone-950 hover:bg-green-300"
          >
            {saving ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            <span className="ml-2">{saving ? '저장 중…' : '저장하기'}</span>
          </Button>
        </div>

        <div className="space-y-8">
          {/* 1. 기본 정보 섹션 */}
          <section className="space-y-4">
            <h2 className={["text-lg font-semibold flex items-center gap-2", journalFormTone.sectionTitle].join(" ")}>
              <CheckCircle2 className="h-5 w-5 text-blue-500" />
              기본 설정
            </h2>
            <Card className={journalFormTone.panel}>
              <CardContent className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="space-y-2">
                    <Label className={journalFormTone.label}>날짜</Label>
                    <Input
                      type="date"
                      value={formData.date}
                      onChange={(e) => setFormData(prev => ({ ...prev, date: e.target.value }))}
                      className={journalFormTone.input}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={journalFormTone.label}>환율 (USD/KRW)</Label>
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        value={exchangeRate}
                        onChange={(e) => setExchangeRate(Number(e.target.value))}
                        className={journalFormTone.input}
                      />
                      <Button 
                        type="button" 
                        onClick={fetchExchangeRate}
                        disabled={exchangeRateLoading}
                        variant="outline"
                        className={journalFormTone.outlineButton}
                      >
                        {exchangeRateLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <DollarSign className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className={journalFormTone.label}>총 자산 (자동 계산)</Label>
                    <div className="flex gap-2">
                      <Input
                        value={`${formatNumber(formData.totalAssets)}원`}
                        readOnly
                        className={journalFormTone.readOnlyInput}
                      />
                      <Button 
                        type="button" 
                        onClick={calculateTotalAssets}
                        className="bg-emerald-600 hover:bg-emerald-700"
                      >
                        <Calculator className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>

          {/* 2. 자산 포트폴리오 섹션 */}
          <section className="space-y-4">
            <div>
              <h2 className={["text-lg font-semibold flex items-center gap-2", journalFormTone.sectionTitle].join(" ")}>
                <DollarSign className="h-5 w-5 text-green-400" aria-hidden="true" />
                자산 포트폴리오
              </h2>
              <p className="mt-1 text-sm text-stone-400">최근 일지의 수량을 계정별로 불러오고, 선택한 날짜의 가격을 자동 입력합니다.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className={journalFormTone.subPanel}>
                <AssetInput
                  title="US / 해외주식 (USD)"
                  stocks={formData.foreignStocks}
                  onStocksChange={(stocks) => handleAssetChange('foreignStocks', stocks)}
                  placeholder="티커 (예: TSLA)"
                  currency=" USD"
                  market="us"
                  journalDate={formData.date}
                  autoFetchPrices={!initialData}
                  rememberedQuantities={quantityMemory.us}
                />
              </div>
              <div className={journalFormTone.subPanel}>
                <AssetInput
                  title="KR / 국내주식 (KRW)"
                  stocks={formData.domesticStocks}
                  onStocksChange={(stocks) => handleAssetChange('domesticStocks', stocks)}
                  placeholder="종목코드 (예: 005930)"
                  currency=" 원"
                  market="kr"
                  journalDate={formData.date}
                  autoFetchPrices={!initialData}
                  rememberedQuantities={quantityMemory.kr}
                />
              </div>
              <div className={journalFormTone.subPanel}>
                <AssetInput
                  title="CRYPTO / 암호화폐 (USD)"
                  stocks={formData.cryptocurrency}
                  onStocksChange={(stocks) => handleAssetChange('cryptocurrency', stocks)}
                  placeholder="티커 (예: BTC)"
                  currency=" USD"
                  market="crypto"
                  journalDate={formData.date}
                  autoFetchPrices={!initialData}
                  rememberedQuantities={quantityMemory.crypto}
                />
              </div>
              <Card className={journalFormTone.panel}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-medium text-stone-100">CASH / 현금 보유액</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>원화 (KRW)</Label>
                      <Input
                        type="number"
                        value={formatZeroableNumberInput(formData.cash.krw)}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          cash: { ...prev.cash, krw: parseNumberInputValue(e.target.value) }
                        }))}
                        className={journalFormTone.input}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>달러 (USD)</Label>
                      <Input
                        type="number"
                        value={formatZeroableNumberInput(formData.cash.usd)}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          cash: { ...prev.cash, usd: parseNumberInputValue(e.target.value) }
                        }))}
                        className={journalFormTone.input}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </section>

          {/* 3. 시장 심리 분석 섹션 */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className={["text-lg font-semibold flex items-center gap-2", journalFormTone.sectionTitle].join(" ")}>
                  <Brain className="h-5 w-5 text-purple-500" />
                  시장 심리 분석
                </h2>
                <p className="mt-1 text-xs text-stone-400">FRED · CNN · Yahoo Finance / 기준일 {formData.date}</p>
              </div>
              <Button
                type="button"
                onClick={() => void fetchPsychologyIndicators()}
                disabled={psychologyLoading}
                variant="outline"
                size="sm"
                className="min-h-11 rounded-md border-stone-700 text-stone-300 hover:bg-stone-800 hover:text-green-300"
              >
                {psychologyLoading ? <RefreshCw className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                지표 업데이트
              </Button>
            </div>
            
            <Card className={[journalFormTone.panel, "overflow-hidden"].join(" ")}>
              <CardContent className="p-6 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  <div className="space-y-2">
                    <Label className={["text-xs", journalFormTone.label].join(" ")}>Fear & Greed Index</Label>
                    <div className="relative">
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        value={formData.psychologyCheck?.fearGreedIndex ?? ''}
                        onChange={(e) => updatePsychologyField('fearGreedIndex', e.target.value === '' ? undefined : Number(e.target.value))}
                        className={[journalFormTone.input, "pl-10"].join(" ")}
                        placeholder="조회 실패 시 수동 입력"
                      />
                      <div className={`absolute left-3 top-2.5 h-3 w-3 rounded-full ${
                        typeof formData.psychologyCheck?.fearGreedIndex !== 'number' ? 'bg-stone-500' :
                        formData.psychologyCheck.fearGreedIndex > 75 ? 'bg-red-500' :
                        formData.psychologyCheck.fearGreedIndex < 25 ? 'bg-blue-500' : 'bg-yellow-500'
                      }`} />
                    </div>
                    <IndicatorProvenance
                      indicatorKey="fearGreedIndex"
                      psychologyCheck={formData.psychologyCheck}
                      requestedDate={formData.date}
                      valuePresent={typeof formData.psychologyCheck?.fearGreedIndex === 'number'}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={["text-xs", journalFormTone.label].join(" ")}>VIX</Label>
                    <Input
                      value={formData.psychologyCheck?.vixIndex || ''}
                      onChange={(e) => updatePsychologyField('vixIndex', e.target.value)}
                      className={journalFormTone.input}
                      placeholder="조회 실패 시 수동 입력"
                    />
                    <IndicatorProvenance
                      indicatorKey="vixIndex"
                      psychologyCheck={formData.psychologyCheck}
                      requestedDate={formData.date}
                      valuePresent={Boolean(formData.psychologyCheck?.vixIndex?.trim())}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={["text-xs", journalFormTone.label].join(" ")}>Put/Call Ratio (Equity)</Label>
                    <Input
                      value={formData.psychologyCheck?.putCallRatio || ''}
                      onChange={(e) => updatePsychologyField('putCallRatio', e.target.value)}
                      className={journalFormTone.input}
                      placeholder="조회 실패 시 수동 입력"
                    />
                    <IndicatorProvenance
                      indicatorKey="putCallRatio"
                      psychologyCheck={formData.psychologyCheck}
                      requestedDate={formData.date}
                      valuePresent={Boolean(formData.psychologyCheck?.putCallRatio?.trim())}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={["text-xs", journalFormTone.label].join(" ")}>S&P 500 RSI (14)</Label>
                    <Input
                      value={formData.psychologyCheck?.sp500Rsi14 || ''}
                      onChange={(e) => updatePsychologyField('sp500Rsi14', e.target.value)}
                      className={journalFormTone.input}
                      placeholder="조회 실패 시 수동 입력"
                    />
                    <IndicatorProvenance
                      indicatorKey="sp500Rsi14"
                      psychologyCheck={formData.psychologyCheck}
                      requestedDate={formData.date}
                      valuePresent={Boolean(formData.psychologyCheck?.sp500Rsi14?.trim())}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={["text-xs", journalFormTone.label].join(" ")}>달러 인덱스 (DXY)</Label>
                    <Input
                      value={formData.psychologyCheck?.dxyIndex || ''}
                      onChange={(e) => updatePsychologyField('dxyIndex', e.target.value)}
                      className={journalFormTone.input}
                      placeholder="조회 실패 시 수동 입력"
                    />
                    <IndicatorProvenance
                      indicatorKey="dxyIndex"
                      psychologyCheck={formData.psychologyCheck}
                      requestedDate={formData.date}
                      valuePresent={Boolean(formData.psychologyCheck?.dxyIndex?.trim())}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={["text-xs", journalFormTone.label].join(" ")}>미국 10년물 금리</Label>
                    <Input
                      value={formData.psychologyCheck?.us10yYield || ''}
                      onChange={(e) => updatePsychologyField('us10yYield', e.target.value)}
                      className={journalFormTone.input}
                      placeholder="조회 실패 시 수동 입력"
                    />
                    <IndicatorProvenance
                      indicatorKey="us10yYield"
                      psychologyCheck={formData.psychologyCheck}
                      requestedDate={formData.date}
                      valuePresent={Boolean(formData.psychologyCheck?.us10yYield?.trim())}
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowExtraIndicators(prev => !prev)}
                    className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    {showExtraIndicators ? '접기' : '더보기'}
                    {showExtraIndicators ? <ChevronUp className="h-4 w-4 ml-2" /> : <ChevronDown className="h-4 w-4 ml-2" />}
                  </Button>
                </div>

                {showExtraIndicators && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>GDPNow (미국)</Label>
                      <Input
                        value={formData.psychologyCheck?.gdpNow || ''}
                        onChange={(e) => updatePsychologyField('gdpNow', e.target.value)}
                        className={journalFormTone.input}
                        placeholder="조회 실패 시 수동 입력"
                      />
                      <IndicatorProvenance
                        indicatorKey="gdpNow"
                        psychologyCheck={formData.psychologyCheck}
                        requestedDate={formData.date}
                        periodic
                        valuePresent={Boolean(formData.psychologyCheck?.gdpNow?.trim())}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>High Yield Spread</Label>
                      <Input
                        value={formData.psychologyCheck?.highYieldSpread || ''}
                        onChange={(e) => updatePsychologyField('highYieldSpread', e.target.value)}
                        className={journalFormTone.input}
                        placeholder="조회 실패 시 수동 입력"
                      />
                      <IndicatorProvenance
                        indicatorKey="highYieldSpread"
                        psychologyCheck={formData.psychologyCheck}
                        requestedDate={formData.date}
                        valuePresent={Boolean(formData.psychologyCheck?.highYieldSpread?.trim())}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>Fed 금리 동결 확률</Label>
                      <Input
                        value={formData.psychologyCheck?.fedFundsProbability || ''}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          psychologyCheck: { ...prev.psychologyCheck, fedFundsProbability: e.target.value }
                        }))}
                        className={journalFormTone.input}
                        placeholder="수동 입력"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>실업률</Label>
                      <Input
                        value={formData.psychologyCheck?.unemploymentRate || ''}
                        onChange={(e) => updatePsychologyField('unemploymentRate', e.target.value)}
                        className={journalFormTone.input}
                        placeholder="조회 실패 시 수동 입력"
                      />
                      <IndicatorProvenance
                        indicatorKey="unemploymentRate"
                        psychologyCheck={formData.psychologyCheck}
                        requestedDate={formData.date}
                        periodic
                        valuePresent={Boolean(formData.psychologyCheck?.unemploymentRate?.trim())}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>M2 유동성</Label>
                      <Input
                        value={formData.psychologyCheck?.m2MoneySupply || ''}
                        onChange={(e) => updatePsychologyField('m2MoneySupply', e.target.value)}
                        className={journalFormTone.input}
                        placeholder="조회 실패 시 수동 입력"
                      />
                      <IndicatorProvenance
                        indicatorKey="m2MoneySupply"
                        psychologyCheck={formData.psychologyCheck}
                        requestedDate={formData.date}
                        periodic
                        valuePresent={Boolean(formData.psychologyCheck?.m2MoneySupply?.trim())}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>마진 부채</Label>
                      <Input
                        value={formData.psychologyCheck?.marginDebt || ''}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          psychologyCheck: { ...prev.psychologyCheck, marginDebt: e.target.value }
                        }))}
                        className={journalFormTone.input}
                        placeholder="자동 조회 없음 · 수동 입력"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className={["text-xs", journalFormTone.label].join(" ")}>신용잔고비율</Label>
                      <Input
                        value={formData.psychologyCheck?.marginRatio || ''}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          psychologyCheck: { ...prev.psychologyCheck, marginRatio: e.target.value }
                        }))}
                        className={journalFormTone.input}
                        placeholder="자동 조회 없음 · 수동 입력"
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          {/* 4. 투자 체크리스트 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className={journalFormTone.panel}>
              <CardHeader className="pb-3 border-b border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base font-medium text-emerald-400 flex items-center gap-2">
                    <LucideTrendingUp className="h-4 w-4" /> 상승장 체크리스트
                  </CardTitle>
                  <Button
                    type="button"
                    onClick={() => addChecklistItem('bullMarketChecklist')}
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 rounded-full hover:bg-emerald-500/20 text-emerald-500"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {formData.bullMarketChecklist.map((item, index) => (
                  <div key={item.id} className="flex items-start gap-3 group">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) => updateChecklistItem('bullMarketChecklist', index, e.target.checked)}
                      className={["mt-2", journalFormTone.checkbox, "text-emerald-500 focus:ring-emerald-500/50"].join(" ")}
                    />
                    <Input
                      value={item.text}
                      onChange={(e) => updateChecklistText('bullMarketChecklist', index, e.target.value)}
                      className={[journalFormTone.checklistInput, "focus:border-emerald-500"].join(" ")}
                      placeholder="체크리스트 항목 입력"
                    />
                    <Button
                      type="button"
                      onClick={() => removeChecklistItem('bullMarketChecklist', index)}
                      variant="ghost"
                      size="sm"
                      className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 dark:text-slate-500 h-8 w-8 p-0"
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className={journalFormTone.panel}>
              <CardHeader className="pb-3 border-b border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base font-medium text-rose-400 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4" /> 하락장 체크리스트
                  </CardTitle>
                  <Button
                    type="button"
                    onClick={() => addChecklistItem('bearMarketChecklist')}
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 rounded-full hover:bg-rose-500/20 text-rose-500"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {formData.bearMarketChecklist.map((item, index) => (
                  <div key={item.id} className="flex items-start gap-3 group">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) => updateChecklistItem('bearMarketChecklist', index, e.target.checked)}
                      className={["mt-2", journalFormTone.checkbox, "text-rose-500 focus:ring-rose-500/50"].join(" ")}
                    />
                    <Input
                      value={item.text}
                      onChange={(e) => updateChecklistText('bearMarketChecklist', index, e.target.value)}
                      className={[journalFormTone.checklistInput, "focus:border-rose-500"].join(" ")}
                      placeholder="체크리스트 항목 입력"
                    />
                    <Button
                      type="button"
                      onClick={() => removeChecklistItem('bearMarketChecklist', index)}
                      variant="ghost"
                      size="sm"
                      className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 dark:text-slate-500 h-8 w-8 p-0"
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* 5. 메모 및 기록 */}
          <Card className={journalFormTone.panel}>
            <CardHeader>
              <CardTitle className={["text-lg font-semibold", journalFormTone.sectionTitle].join(" ")}>투자 기록 및 메모</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label className={journalFormTone.label}>매매 내역</Label>
                <Textarea
                  value={formData.trades}
                  onChange={(e) => setFormData(prev => ({ ...prev, trades: e.target.value }))}
                  placeholder="오늘의 매매 종목과 가격을 기록하세요"
                  className={[journalFormTone.input, "min-h-[100px]"].join(" ")}
                />
              </div>
              <div className="space-y-2">
                <Label className={journalFormTone.label}>시장 이슈</Label>
                <Textarea
                  value={formData.marketIssues}
                  onChange={(e) => setFormData(prev => ({ ...prev, marketIssues: e.target.value }))}
                  placeholder="주요 뉴스나 시장 특이사항을 기록하세요"
                  className={[journalFormTone.input, "min-h-[80px]"].join(" ")}
                />
              </div>
              <div className="space-y-2">
                <Label className={journalFormTone.label}>투자 메모</Label>
                <Textarea
                  value={memoText}
                  onChange={(e) => setMemoText(e.target.value)}
                  placeholder="오늘의 투자 아이디어나 감정을 기록하세요"
                  className={[journalFormTone.input, "min-h-[120px]"].join(" ")}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={isImportantMemo}
                    onChange={(e) => setIsImportantMemo(e.target.checked)}
                    className={[journalFormTone.checkbox, "text-green-500 focus:ring-green-500/50"].join(" ")}
                  />
                  중요 메모로 표시
                </label>
                <div className="space-y-1">
                  <Label className={["text-xs", journalFormTone.label].join(" ")}>중요 태그</Label>
                  <Input
                    value={importantTag}
                    onChange={(e) => setImportantTag(e.target.value)}
                    placeholder="예: 하반기 전략, 두려울 때 읽기"
                    className={journalFormTone.input}
                    disabled={!isImportantMemo}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 6. 플랜 추적 */}
          <Card className={journalFormTone.panel}>
            <CardHeader>
              <CardTitle className={["text-lg font-semibold", journalFormTone.sectionTitle].join(" ")}>플랜 추적</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label className={journalFormTone.label}>플랜 상태</Label>
                <Select
                  value={formData.planStatus || 'planned'}
                  onValueChange={(value) => setFormData(prev => ({ ...prev, planStatus: value as PlanStatus }))}
                >
                  <SelectTrigger className={journalFormTone.input}>
                    <SelectValue placeholder="플랜 상태 선택" />
                  </SelectTrigger>
                  <SelectContent className="border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
                    <SelectItem value="planned">계획</SelectItem>
                    <SelectItem value="executed">실행</SelectItem>
                    <SelectItem value="deviated">이탈</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className={journalFormTone.label}>계획</Label>
                <Textarea
                  value={formData.planText}
                  onChange={(e) => setFormData(prev => ({ ...prev, planText: e.target.value }))}
                  placeholder="오늘의 계획을 간단히 정리하세요"
                  className={[journalFormTone.input, "min-h-[100px]"].join(" ")}
                />
              </div>
              <div className="space-y-2">
                <Label className={journalFormTone.label}>실행</Label>
                <Textarea
                  value={formData.executionText}
                  onChange={(e) => setFormData(prev => ({ ...prev, executionText: e.target.value }))}
                  placeholder="실행 결과를 기록하세요"
                  className={[journalFormTone.input, "min-h-[100px]"].join(" ")}
                />
              </div>
              <div className="space-y-2">
                <Label className={journalFormTone.label}>이탈 사유</Label>
                <Textarea
                  value={formData.deviationReason}
                  onChange={(e) => setFormData(prev => ({ ...prev, deviationReason: e.target.value }))}
                  placeholder="계획에서 벗어난 이유를 기록하세요"
                  className={[journalFormTone.input, "min-h-[80px]"].join(" ")}
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-lg border border-stone-700 bg-stone-950/95 p-3 shadow-2xl sm:hidden">
        <div className="min-w-0">
          <div className="terminal-kicker">TOTAL ASSETS</div>
          <div className="terminal-number truncate text-sm text-stone-100">{formatNumber(formData.totalAssets)}원</div>
        </div>
        <Button type="submit" disabled={saving} className="min-h-11 shrink-0 rounded-md bg-green-400 font-semibold text-stone-950 hover:bg-green-300">
          {saving ? '저장 중…' : '일지 저장'}
        </Button>
      </div>
    </form>
  );
};

export default JournalForm;
