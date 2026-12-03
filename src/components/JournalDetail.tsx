import { useState, useEffect, type KeyboardEvent } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { ArrowLeft, Edit, TrendingUp, TrendingDown, DollarSign, CheckCircle, FileText, ChevronDown, ChevronUp, Trash2, Brain, Type } from 'lucide-react';
import { InvestmentJournal, type IndicatorKey } from '@/types/investment';
import { supabase } from '@/lib/supabase';
import { IndicatorProvenance } from './IndicatorProvenance';
import { getImportantMemoTag, getMemoText } from '@/utils/memo';
import { getJournalExchangeRate } from '@/utils/exchangeRate';
import { callOpenAiProxy } from '@/lib/llm';

interface JournalDetailProps {
  journal: InvestmentJournal;
  onBack: () => void;
  onEdit: () => void;
  onDelete: (id: string) => void;
  exchangeRate: number;
  hideAssetAmounts?: boolean;
}

const FONT_SCALE_STORAGE_KEY = 'journal_detail_font_scale';
const LEGACY_BODY_LG_PX = 18;
const BASE_BODY_PX = 16;
const FONT_SCALE_MIN = 1;
const FONT_SCALE_MAX = (LEGACY_BODY_LG_PX * 1.5) / BASE_BODY_PX; // 27px max when base is 16px
const FONT_SCALE_STEP = 0.01;

const clampFontScale = (value: number) => Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, value));
const mapLegacyScale = (value: string) => {
  if (value === 'sm') return FONT_SCALE_MIN;
  if (value === 'lg') return LEGACY_BODY_LG_PX / BASE_BODY_PX;
  return 1;
};

export const JournalDetail = ({ journal, onBack, onEdit, onDelete, exchangeRate, hideAssetAmounts }: JournalDetailProps) => {
  // 🔥 현재 사용자 정보 상태 추가
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isOwner, setIsOwner] = useState(false);
  const memoText = getMemoText(journal.memo);
  const importantTag = getImportantMemoTag(journal.memo);
  const [aiComments, setAiComments] = useState<{ id: string; sentiment: 'pro' | 'con'; persona: string; content: string }[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const hasComments = aiComments.length > 0;
  const [fontScale, setFontScale] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    const saved = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    if (!saved) return 1;
    if (saved === 'sm' || saved === 'md' || saved === 'lg') {
      return mapLegacyScale(saved);
    }
    const parsed = Number(saved);
    if (!Number.isFinite(parsed)) return 1;
    return clampFontScale(parsed);
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, fontScale.toFixed(3));
  }, [fontScale]);

  const fontScalePercent = Math.round(fontScale * 100);
  const labelTextStyle = {
    fontSize: `${(13 * fontScale).toFixed(2)}px`,
    lineHeight: 1.45
  };
  const bodyTextStyle = {
    fontSize: `${(16.5 * fontScale).toFixed(2)}px`,
    lineHeight: fontScale >= 1.35 ? 1.75 : 1.65
  };
  const subTextStyle = {
    fontSize: `${(12 * fontScale).toFixed(2)}px`,
    lineHeight: 1.45
  };
  const sliderControl = (
    <div className="w-full sm:w-[320px] space-y-2 rounded-md border border-stone-700 bg-[#101711] px-3 py-2">
      <div className="flex items-center justify-between text-xs text-stone-300">
        <div className="flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5" />
          <span>글자 크기</span>
        </div>
        <span className="rounded-md border border-emerald-900/70 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
          {fontScalePercent}%
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-stone-500">작게</span>
        <Slider
          value={[fontScale]}
          min={FONT_SCALE_MIN}
          max={FONT_SCALE_MAX}
          step={FONT_SCALE_STEP}
          onValueChange={(value) => {
            const next = value[0];
            if (typeof next === 'number') {
              setFontScale(clampFontScale(next));
            }
          }}
          aria-label="투자일지 글자 크기 조절"
          className="flex-1 [&_.bg-secondary]:bg-stone-800 [&_.bg-primary]:bg-emerald-400 [&_.border-primary]:border-emerald-400 [&_.bg-background]:bg-[#080c09]"
        />
        <span className="text-[11px] text-stone-500">크게</span>
      </div>
    </div>
  );

  // 🔥 현재 사용자 확인
  useEffect(() => {
    const getCurrentUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUser(user);
      const userId = user?.id;
      const owner = Boolean(userId && journal.user_id && userId === journal.user_id);
      setIsOwner(owner);
    };

    getCurrentUser();
  }, [journal.user_id]);

  useEffect(() => {
    const loadComments = async () => {
      if (!journal.id) return;
      try {
        const { data, error } = await supabase
          .from('journal_ai_comments')
          .select('id, sentiment, persona, content')
          .eq('journal_id', journal.id)
          .order('created_at', { ascending: true });
        if (error) throw error;
        setAiComments((data || []) as any);
      } catch (error) {
        console.error('❌ AI 댓글 로드 실패:', error);
      }
    };
    loadComments();
  }, [journal.id]);

  // 🔥 매매내역 및 메모가 있을 때 기본으로 펼쳐진 상태로 설정
  const [expandedSections, setExpandedSections] = useState({
    assets: true,
    assetDetails: false,
    trades: !!(journal.trades && journal.trades.trim().length > 0), // 내용이 있으면 펼쳐진 상태
    psychology: true,
    psychologyExtras: false,
    checklists: true,
    memo: !!memoText || !!(journal.marketIssues && journal.marketIssues.trim().length > 0), // 내용이 있으면 펼쳐진 상태
    plan: !!(journal.planText || journal.executionText || journal.deviationReason)
  });

  const toggleSection = (section: keyof typeof expandedSections) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  const getPanelHeaderProps = (section: keyof typeof expandedSections) => ({
    className: panelHeaderClass,
    role: 'button',
    tabIndex: 0,
    'aria-expanded': expandedSections[section],
    onClick: () => toggleSection(section),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleSection(section);
      }
    },
  });

  // 일지 전체 삭제 확인 함수
  const handleDelete = () => {
    const firstConfirm = window.confirm(`정말로 ${journal.date} 일지를 삭제하시겠습니까?\n\n이 작업은 되돌릴 수 없습니다.`);
    
    if (firstConfirm) {
      const secondConfirm = window.confirm(`한 번 더 확인합니다.\n\n${journal.date} 투자일지를 완전히 삭제하시겠습니까?`);
      
      if (secondConfirm) {
        onDelete(journal.id);
      }
    }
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

  const effectiveRate = getJournalExchangeRate(journal, exchangeRate);

  // 해외주식 총액 (USD -> KRW) - 완전한 안전성 보장
  const foreignStocksTotal = safeJournal.foreignStocks.reduce((sum, stock) => {
    const price = Number(stock?.price) || 0;
    const quantity = Number(stock?.quantity) || 0;
    return sum + (price * quantity);
  }, 0);
  const foreignStocksTotalKRW = foreignStocksTotal * effectiveRate;

  // 국내주식 총액 - 안전성 보장
  const domesticStocksTotal = safeJournal.domesticStocks.reduce((sum, stock) => {
    const price = Number(stock?.price) || 0;
    const quantity = Number(stock?.quantity) || 0;
    return sum + (price * quantity);
  }, 0);

  // 암호화폐 총액 (USD -> KRW) - 안전성 보장
  const cryptoTotal = safeJournal.cryptocurrency.reduce((sum, stock) => {
    const price = Number(stock?.price) || 0;
    const quantity = Number(stock?.quantity) || 0;
    return sum + (price * quantity);
  }, 0);
  const cryptoTotalKRW = cryptoTotal * effectiveRate;

  // 현금 총액 - 안전성 보장
  const cashKrw = Number(safeJournal.cash.krw) || 0;
  const cashUsd = Number(safeJournal.cash.usd) || 0;
  const cashTotal = cashKrw + (cashUsd * effectiveRate);

  // 전체 자산 총액
  const totalAssets = foreignStocksTotalKRW + domesticStocksTotal + cryptoTotalKRW + cashTotal;

  const formatNumber = (num: number) => {
    return isNaN(num) ? '0' : Math.floor(num).toLocaleString();
  };

  const formatCurrency = (num: number) => (hideAssetAmounts ? '비공개' : `${formatNumber(num)}원`);

  const buildAiCommentPrompt = () => {
    const assetSummary = [
      `총자산 ${formatNumber(totalAssets)}원`,
      `현금 KRW ${formatNumber(cashKrw)}원 / USD ${formatNumber(cashUsd)}달러`,
      `해외주식 ${formatNumber(foreignStocksTotalKRW)}원`,
      `국내주식 ${formatNumber(domesticStocksTotal)}원`,
      `크립토 ${formatNumber(cryptoTotalKRW)}원`
    ].join(', ');

    return [
      `일지 날짜: ${journal.date}`,
      `심리지표: F&G ${safeJournal.psychologyCheck.fearGreedIndex ?? '-'}, VIX ${safeJournal.psychologyCheck.vixIndex ?? '-'}, DXY ${safeJournal.psychologyCheck.dxyIndex ?? '-'}, 10Y ${safeJournal.psychologyCheck.us10yYield ?? '-'}`,
      `자산 요약: ${assetSummary}`,
      `매매/전략 메모: ${memoText || '없음'}`,
      `시장 이슈: ${journal.marketIssues || '없음'}`,
      `계획/실행/이탈: ${journal.planText || '-'} / ${journal.executionText || '-'} / ${journal.deviationReason || '-'}`
    ].join('\n');
  };

  const parseCommentsPayload = (raw: string) => {
    const trimmed = raw.trim();
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : trimmed;
    const jsonStart = candidate.indexOf('[');
    const jsonEnd = candidate.lastIndexOf(']');
    if (jsonStart !== -1 && jsonEnd !== -1) {
      const jsonText = candidate.slice(jsonStart, jsonEnd + 1);
      return JSON.parse(jsonText);
    }
    try {
      return JSON.parse(candidate);
    } catch {
      const objects = candidate.match(/\{[\s\S]*?\}/g);
      if (!objects || objects.length === 0) {
        throw new Error('AI 댓글 JSON 파싱 실패');
      }
      return objects.map((item) => JSON.parse(item));
    }
  };

  const handleGenerateComments = async () => {
    if (!journal.id || !isOwner) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const prompt = buildAiCommentPrompt();
      const messages = [
        {
          role: 'system' as const,
          content:
            '너는 투자 일지에 대한 코멘터다. 반드시 JSON 배열로만 응답하라. 코드블록(```) 금지. 각 원소는 { "sentiment": "pro" | "con", "persona": "짧은 페르소나", "comment": "한국어 댓글" } 형식이다. 찬성 5개, 반대 5개. 댓글은 사실 기반, 과장 금지, 1~2문장. 다른 텍스트는 절대 출력하지 말라.'
        },
        {
          role: 'user' as const,
          content: `다음 정보를 참고해 댓글을 생성해라:\n${prompt}`
        }
      ];
      const res = await callOpenAiProxy(messages, { model: 'gpt-4o-mini', temperature: 0.3, max_tokens: 420 });
      const content = res?.choices?.[0]?.message?.content || '[]';
      const parsed = parseCommentsPayload(content);
      const normalized = (Array.isArray(parsed) ? parsed : []).map((item: any, idx: number) => ({
        id: `${journal.id}-${idx}-${Date.now()}`,
        sentiment: (item.sentiment === 'con' ? 'con' : 'pro') as 'pro' | 'con',
        persona: String(item.persona || '페르소나'),
        content: String(item.comment || item.content || '')
      })).filter((item) => item.content.trim().length > 0);

      await supabase
        .from('journal_ai_comments')
        .delete()
        .eq('journal_id', journal.id)
        .eq('user_id', currentUser?.id);

      if (normalized.length > 0) {
        const { data: { user } } = await supabase.auth.getUser();
        await supabase
          .from('journal_ai_comments')
          .insert(
            normalized.map((item) => ({
              journal_id: journal.id,
              user_id: user?.id,
              sentiment: item.sentiment,
              persona: item.persona,
              content: item.content
            }))
          );
      }

      setAiComments(normalized);
    } catch (error) {
      console.error('❌ AI 댓글 생성 실패:', error);
      setAiError('댓글 생성 실패. 잠시 후 다시 시도해주세요.');
    } finally {
      setAiLoading(false);
    }
  };

  // Fear & Greed Index 분류 함수
  const getFearGreedClassification = (value: number) => {
    if (value >= 75) return { text: '극도의 탐욕', color: 'text-red-500' };
    if (value >= 55) return { text: '탐욕', color: 'text-emerald-400' };
    if (value >= 45) return { text: '중립', color: 'text-stone-400' };
    if (value >= 25) return { text: '공포', color: 'text-blue-500' };
    return { text: '극도의 공포', color: 'text-blue-400' };
  };

  const planStatusLabels: Record<string, string> = {
    planned: '계획',
    executed: '실행',
    deviated: '이탈'
  };

  const planStatusClasses: Record<string, string> = {
    planned: 'border-stone-700 text-stone-300 bg-stone-900/60',
    executed: 'border-emerald-700/70 text-emerald-300 bg-emerald-950/30',
    deviated: 'border-rose-500/40 text-rose-400 bg-rose-500/10'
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
  const bodyPanelClass = 'whitespace-pre-wrap break-words rounded-md border border-stone-800/80 bg-[#080d0a] p-3 font-sans text-stone-200';
  const actionButtonClass = 'rounded-md border border-stone-700 bg-[#101711] text-stone-200 hover:border-emerald-700 hover:bg-[#142019] hover:text-emerald-200';

  return (
    <div className="mx-auto min-h-screen max-w-6xl space-y-3 rounded-lg border border-stone-800/80 bg-[#080c09] p-2 font-sans text-stone-100 shadow-none sm:p-4">
      {/* 🔥 헤더 - 작성자만 수정/삭제 버튼 표시 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className={kickerClass}>Investment Journal / Read</div>
          <h1 className="mt-1 break-keep text-lg font-semibold text-stone-100 sm:text-xl">
            <span className="font-mono tabular-nums text-emerald-300">{journal.date}</span>{' '}
            투자일지
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onBack} className={`${actionButtonClass} w-fit`}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            목록으로
          </Button>
          <Button
            onClick={handleDelete}
            variant="ghost"
            disabled={!isOwner}
            className={`${actionButtonClass} hover:border-rose-800 hover:bg-rose-950/40 hover:text-rose-200 ${!isOwner ? 'cursor-not-allowed opacity-50' : ''}`}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            삭제
          </Button>
          <Button
            onClick={onEdit}
            disabled={!isOwner}
            className={`rounded-md border border-emerald-700 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/50 ${!isOwner ? 'cursor-not-allowed opacity-50' : ''}`}
          >
            <Edit className="mr-2 h-4 w-4" />
            수정
          </Button>
        </div>
      </div>
      <div className="flex sm:justify-end">{sliderControl}</div>

      {/* 🔥 다른 사람의 일지일 때 안내 메시지 표시 - 본인이 작성한 일지일때는 표시 안함 */}
      {!isOwner && currentUser && journal.user_id && journal.user_id !== currentUser.id && (
        <Card className={panelClass}>
          <CardContent className="p-3">
            <div className="mb-1 flex items-center gap-2 text-emerald-300">
              <FileText className="h-4 w-4" />
              <span className="text-sm font-medium">다른 사용자의 일지</span>
            </div>
            <p className="text-stone-300" style={labelTextStyle}>
              이 일지는 다른 사용자가 작성한 일지입니다. 읽기 전용으로만 볼 수 있으며, 수정이나 삭제는 불가능합니다.
            </p>
          </CardContent>
        </Card>
      )}

      {/* 자산 현황 - 평가손익 제거 */}
      <Card className={panelClass}>
        <CardHeader {...getPanelHeaderProps('assets')}>
          <CardTitle className={panelTitleClass}>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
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
                <div className={`${numberClass} mt-1 break-words font-semibold`} style={bodyTextStyle}>
                  {formatCurrency(journal.totalAssets || totalAssets)}
                </div>
              </div>
              <div className={metricClass}>
                <div className={kickerClass}>해외주식</div>
                <div className={`${numberClass} mt-1 break-words text-stone-100`} style={bodyTextStyle}>
                  {formatCurrency(foreignStocksTotalKRW)}
                </div>
                <div className="mt-1 font-mono text-xs tabular-nums text-stone-500">
                  {hideAssetAmounts ? '비공개' : `$${formatNumber(foreignStocksTotal)}`}
                </div>
              </div>
              <div className={metricClass}>
                <div className={kickerClass}>국내주식</div>
                <div className={`${numberClass} mt-1 break-words text-stone-100`} style={bodyTextStyle}>
                  {formatCurrency(domesticStocksTotal)}
                </div>
              </div>
            </div>

            {/* 자산 상세 - 토스 스타일: 버튼 hover 효과 */}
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
                hideAssetAmounts ? (
                  <div className="mt-3 text-stone-400" style={subTextStyle}>
                    자산 상세 정보는 비공개로 설정되어 있습니다.
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {/* 해외주식 - 토스 스타일: 미니 카드 */}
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
                                <div className="font-mono text-xs tabular-nums text-stone-400" style={labelTextStyle}>
                                  {formatNumber(stock.quantity || 0)}주 × ${formatNumber(stock.price || 0)}
                                </div>
                              </div>
                              <div className="min-w-0 min-[420px]:text-right">
                                <div className={`${numberClass} break-words text-stone-100`} style={bodyTextStyle}>
                                  {formatCurrency((stock.price || 0) * (stock.quantity || 0) * effectiveRate)}
                                </div>
                                <div className="font-mono text-xs tabular-nums text-stone-500" style={subTextStyle}>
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
                                <div className="font-mono text-xs tabular-nums text-stone-400" style={labelTextStyle}>
                                  {formatNumber(stock.quantity || 0)}주 × {formatNumber(stock.price || 0)}원
                                </div>
                              </div>
                              <div className={`${numberClass} min-w-0 break-words text-stone-100`} style={bodyTextStyle}>
                                {formatCurrency((stock.price || 0) * (stock.quantity || 0))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 현금 */}
                    <div className="min-w-0">
                      <h3 className="mb-2 flex items-center gap-2">
                        <Badge variant="outline" className="rounded-md border-stone-700 bg-stone-900/60 text-stone-300">현금</Badge>
                      </h3>
                      <div className="space-y-2">
                        {cashKrw > 0 && (
                          <div className="flex min-w-0 flex-col gap-1 rounded-md border border-stone-800/80 bg-[#080d0a] p-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                            <div className="text-sm font-medium text-stone-300">원화 (KRW)</div>
                            <div className={`${numberClass} break-words text-stone-100`} style={bodyTextStyle}>{formatCurrency(cashKrw)}</div>
                          </div>
                        )}
                        {cashUsd > 0 && (
                          <div className="flex min-w-0 flex-col gap-1 rounded-md border border-stone-800/80 bg-[#080d0a] p-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
                            <div className="text-sm font-medium text-stone-300">달러 (USD)</div>
                            <div className="min-w-0 min-[420px]:text-right">
                              <div className={`${numberClass} break-words text-stone-100`} style={bodyTextStyle}>
                                {formatCurrency(cashUsd * effectiveRate)}
                              </div>
                              <div className="font-mono text-xs tabular-nums text-stone-500" style={subTextStyle}>
                                ${formatNumber(cashUsd)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          </CardContent>
        )}
      </Card>

      {/* 🔥 심리 지표 섹션 추가 - 저장된 심리지표 정보 표시 */}
      {safeJournal.psychologyCheck && (
        <Card className={panelClass}>
          <CardHeader {...getPanelHeaderProps('psychology')}>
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
                    <div className={`mt-1 text-xs font-medium ${getFearGreedClassification(safeJournal.psychologyCheck.fearGreedIndex).color}`}>
                      {getFearGreedClassification(safeJournal.psychologyCheck.fearGreedIndex).text}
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

      {/* 매매내역 - 토스 스타일 */}
      {journal.trades && (
        <Card className={panelClass}>
          <CardHeader {...getPanelHeaderProps('trades')}>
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
              <div className={bodyPanelClass} style={bodyTextStyle}>{journal.trades}</div>
            </CardContent>
          )}
        </Card>
      )}

      {/* 체크리스트 - 토스 스타일: 미니멀 리스트, 색상 액센트 */}
      {(safeJournal.bullMarketChecklist.length > 0 || safeJournal.bearMarketChecklist.length > 0) && (
        <Card className={panelClass}>
          <CardHeader {...getPanelHeaderProps('checklists')}>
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
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-emerald-300">
                      <TrendingUp className="h-4 w-4" />
                      상승장 체크리스트
                    </h3>
                    <div className="space-y-1.5">
                      {safeJournal.bullMarketChecklist.map((item, index) => (
                        <div key={item.id || index} className="flex items-start gap-2 rounded-md border border-stone-800/70 bg-[#080d0a] px-3 py-2 text-stone-200" style={bodyTextStyle}>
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
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-rose-300">
                      <TrendingDown className="h-4 w-4" />
                      하락장 체크리스트
                    </h3>
                    <div className="space-y-1.5">
                      {safeJournal.bearMarketChecklist.map((item, index) => (
                        <div key={item.id || index} className="flex items-start gap-2 rounded-md border border-stone-800/70 bg-[#080d0a] px-3 py-2 text-stone-200" style={bodyTextStyle}>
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

      {/* 🔥 시장 이슈 및 메모 - 모든 삭제 버튼 제거 */}
      {(journal.marketIssues || memoText) && (
        <Card className={panelClass}>
          <CardHeader {...getPanelHeaderProps('memo')}>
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
                    <div className={bodyPanelClass} style={bodyTextStyle}>{journal.marketIssues}</div>
                  </div>
                )}

                {memoText && (
                  <div className="min-w-0">
                    <h3 className={`${kickerClass} mb-2`}>투자 메모</h3>
                    <div className={bodyPanelClass} style={bodyTextStyle}>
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

      {/* 플랜 추적 */}
      {(journal.planText || journal.executionText || journal.deviationReason) && (
        <Card className={panelClass}>
          <CardHeader {...getPanelHeaderProps('plan')}>
            <CardTitle className={panelTitleClass}>
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-emerald-400" />
                플랜 추적
              </div>
              <div className="flex items-center gap-2">
                {journal.planStatus && (
                  <Badge variant="outline" className={`rounded-md text-xs ${planStatusClasses[journal.planStatus] || ''}`}>
                    {planStatusLabels[journal.planStatus] || journal.planStatus}
                  </Badge>
                )}
                {expandedSections.plan ? <ChevronUp className="h-4 w-4 text-stone-500" /> : <ChevronDown className="h-4 w-4 text-stone-500" />}
              </div>
            </CardTitle>
          </CardHeader>
          {expandedSections.plan && (
            <CardContent className="space-y-3 p-3">
              {journal.planText && (
                <div>
                  <h3 className={`${kickerClass} mb-2`}>계획</h3>
                  <div className={bodyPanelClass} style={bodyTextStyle}>{journal.planText}</div>
                </div>
              )}
              {journal.executionText && (
                <div>
                  <h3 className={`${kickerClass} mb-2`}>실행</h3>
                  <div className={bodyPanelClass} style={bodyTextStyle}>{journal.executionText}</div>
                </div>
              )}
              {journal.deviationReason && (
                <div>
                  <h3 className={`${kickerClass} mb-2`}>이탈 사유</h3>
                  <div className={bodyPanelClass} style={bodyTextStyle}>{journal.deviationReason}</div>
                </div>
              )}
            </CardContent>
          )}
        </Card>
      )}

      <Card className={panelClass}>
        <CardHeader className="space-y-2 border-b border-stone-800/80 bg-[#101711] px-3 py-3 sm:px-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => setAiOpen((prev) => !prev)}
              className="flex items-center gap-2 text-left"
              aria-label={aiOpen ? 'AI 댓글 접기' : 'AI 댓글 펼치기'}
            >
              <CardTitle className="text-base font-semibold text-stone-100">AI 댓글 (찬성/반대)</CardTitle>
              {aiOpen ? <ChevronUp className="h-4 w-4 text-stone-500" /> : <ChevronDown className="h-4 w-4 text-stone-500" />}
            </button>
            {hasComments && !aiOpen && (
              <Badge variant="outline" className="w-fit rounded-md border-emerald-800 bg-emerald-950/30 font-mono text-emerald-300">
                {aiComments.length} comments
              </Badge>
            )}
          </div>
          <p className="text-stone-400" style={labelTextStyle}>최근 일지 기준으로 5개 찬성, 5개 반대 페르소나 댓글</p>
        </CardHeader>
        {aiOpen && (
          <CardContent className="space-y-3 p-3">
            {aiError && <p className="text-rose-300" style={labelTextStyle}>{aiError}</p>}
            {aiComments.length === 0 && (
              <div className="flex justify-end pb-1">
                <Button
                  onClick={handleGenerateComments}
                  disabled={!isOwner || aiLoading}
                  className="rounded-md border border-emerald-700 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-900/50"
                >
                  {aiLoading ? '생성 중...' : '댓글 생성'}
                </Button>
              </div>
            )}
            {aiComments.length === 0 && (
              <p className="text-stone-500" style={labelTextStyle}>아직 생성된 댓글이 없습니다.</p>
            )}
            {aiComments.length > 0 && (
              <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                {aiComments.map((comment) => (
                  <div key={comment.id} className="min-w-0 rounded-md border border-stone-800/80 bg-[#080d0a] p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={`rounded-md ${comment.sentiment === 'pro'
                          ? 'border-emerald-800 bg-emerald-950/30 text-emerald-300'
                          : 'border-rose-800 bg-rose-950/30 text-rose-300'
                        }`}
                      >
                        {comment.sentiment === 'pro' ? '찬성' : '반대'}
                      </Badge>
                      <span className="text-stone-400" style={labelTextStyle}>{comment.persona}</span>
                    </div>
                    <p className="break-words font-sans text-stone-200" style={bodyTextStyle}>{comment.content}</p>
                  </div>
                ))}
              </div>
            )}
            {aiComments.length > 0 && (
              <div className="flex justify-end pt-1">
                <Button
                  onClick={handleGenerateComments}
                  disabled={!isOwner || aiLoading}
                  variant="ghost"
                  size="sm"
                  className={actionButtonClass}
                >
                  {aiLoading ? '생성 중...' : '댓글 다시 생성'}
                </Button>
              </div>
            )}
          </CardContent>
        )}
      </Card>
    </div>
  );
};
