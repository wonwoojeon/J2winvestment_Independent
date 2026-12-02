import React, { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { DashboardTodoList } from '@/components/DashboardTodoList';
import { ArrowLeft, User, Calendar, Eye } from 'lucide-react';
import { InvestmentJournal } from '@/types/investment';
import { supabase } from '@/lib/supabase';
import AssetChangeChart from './AssetChangeChart';
import { RiskSnapshot } from './RiskSnapshot';
import { ScenarioTracker } from './ScenarioTracker';

interface UserAssetChartProps {
  userProfile: any;
  onJournalClick: (journal: InvestmentJournal) => void;
  onBack: () => void;
}

const mapJournal = (item: any): InvestmentJournal => ({
  id: item.id,
  user_id: item.user_id,
  date: item.date,
  totalAssets: item.total_assets || 0,
  evaluation: item.evaluation || 0,
  exchangeRate: item.exchange_rate ? Number(item.exchange_rate) : undefined,
  foreignStocks: item.foreign_stocks || [],
  domesticStocks: item.domestic_stocks || [],
  cash: item.cash || { krw: 0, usd: 0 },
  cryptocurrency: item.cryptocurrency || [],
  trades: item.trades || '',
  psychologyCheck: item.psychology_check || { fearGreedIndex: 50 },
  bullMarketChecklist: item.bull_market_checklist || [],
  bearMarketChecklist: item.bear_market_checklist || [],
  marketIssues: item.market_issues || '',
  memo: item.memo ?? '',
  planText: item.plan_text || '',
  executionText: item.execution_text || '',
  deviationReason: item.deviation_reason || '',
  planStatus: item.plan_status || 'planned'
});

export const UserAssetChart: React.FC<UserAssetChartProps> = ({
  userProfile,
  onJournalClick,
  onBack
}) => {
  const [latestJournal, setLatestJournal] = useState<InvestmentJournal | null>(null);
  const [journals, setJournals] = useState<InvestmentJournal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingJournals, setLoadingJournals] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hideAssetAmounts = Boolean(userProfile?.hide_asset_amounts);

  useEffect(() => {
    if (userProfile?.user_id) {
      loadLatestJournal();
      loadJournals();
    }
  }, [userProfile?.user_id]);

  const loadLatestJournal = async () => {
    try {
      setLoading(true);
      setError(null);
      const { data, error } = await supabase
        .from('investment_journals')
        .select('*')
        .eq('user_id', userProfile.user_id)
        .order('date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      setLatestJournal(data ? mapJournal(data) : null);
    } catch (err) {
      console.error('❌ 최신 일지 로드 실패:', err);
      setError('일지를 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const loadJournals = async () => {
    if (!userProfile?.user_id) return;
    try {
      setLoadingJournals(true);
      const { data, error } = await supabase
        .from('investment_journals')
        .select('*')
        .eq('user_id', userProfile.user_id)
        .order('date', { ascending: false });
      if (error) throw error;
      const mapped = (data || []).map((item) => mapJournal(item));
      setJournals(mapped);
    } catch (err) {
      console.error('❌ 공개 사용자 일지 목록 로드 실패:', err);
      setJournals([]);
    } finally {
      setLoadingJournals(false);
    }
  };

  const formatDate = (dateStr: string) => new Date(dateStr).toLocaleDateString('ko-KR');
  const formatCurrency = (value: number) => (hideAssetAmounts ? '비공개' : `${Math.floor(value).toLocaleString()}원`);
  const shortUserId = userProfile?.user_id ? `${String(userProfile.user_id).slice(0, 8)}...` : 'N/A';

  const handlePointClick = async (date: string) => {
    if (!userProfile?.user_id) return;
    try {
      setLoadingDetail(true);
      const { data, error } = await supabase
        .from('investment_journals')
        .select('*')
        .eq('user_id', userProfile.user_id)
        .eq('date', date)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        onJournalClick(mapJournal(data));
      } else {
        alert('해당 날짜의 일지를 찾을 수 없습니다.');
      }
    } catch (err) {
      console.error('❌ 공개 일지 상세 로드 실패:', err);
      alert('일지 불러오기에 실패했습니다.');
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080c09] font-sans text-stone-100">
      <div className="container mx-auto max-w-6xl px-3 sm:px-4 space-y-4 sm:space-y-6">
        <div className="terminal-panel border-stone-800 bg-[#0c120e] px-3 py-3 sm:px-4">
          <div className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:items-start min-[420px]:justify-between">
            <div className="space-y-2">
              <Button
                onClick={onBack}
                variant="ghost"
                size="sm"
                className="h-10 w-fit rounded-md border border-stone-700 bg-[#101711] px-3 text-stone-100 shadow-none hover:border-emerald-700 hover:bg-[#142019] hover:text-emerald-200"
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                돌아가기
              </Button>
              <div className="flex items-center gap-2 text-sm text-stone-200">
                <User className="h-4 w-4 text-emerald-300" />
                <span className="font-semibold">{userProfile?.nickname || '공개 사용자'}</span>
              </div>
              <p className="text-xs sm:text-sm text-stone-300/70">
                공개 계정의 투두, 리스크 스냅샷, 최근 일지를 확인할 수 있습니다.
              </p>
            </div>
            <div className="flex flex-col items-start gap-1 min-[420px]:items-end">
              <Badge variant="outline" className="border-emerald-300/40 text-emerald-200 bg-emerald-500/10">
                @{userProfile?.nickname || 'public'}
              </Badge>
              <span className="font-mono text-[11px] tabular-nums text-stone-400 sm:text-xs">ID {shortUserId}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)] gap-4 sm:gap-6 lg:items-start">
          <DashboardTodoList userId={userProfile?.user_id} readOnly />
          <div className="terminal-panel space-y-3 border-stone-800 bg-[#0c120e] px-3 py-3">
            <div className="text-xs uppercase tracking-[0.3em] text-emerald-200/70">Public Profile</div>
            <div className="text-base font-semibold text-stone-100">
              {userProfile?.nickname || '공개 사용자'}
            </div>
            <div className="space-y-2 text-sm text-stone-300/80">
              <div className="flex items-center justify-between">
                <span>일지 수</span>
                <span className="font-mono font-medium tabular-nums text-emerald-300">{journals.length}개</span>
              </div>
              <div className="flex items-center justify-between">
                <span>최근 자산</span>
                <span className="font-mono font-medium tabular-nums text-emerald-300">
                  {formatCurrency((latestJournal?.totalAssets || userProfile?.latest_assets || 0))}
                </span>
              </div>
            </div>
          </div>
        </div>

        {error && (
          <Card className="rounded-lg border border-stone-800 bg-[#0c120e] shadow-none">
            <CardContent className="p-4 text-sm text-rose-400">{error}</CardContent>
          </Card>
        )}

        {!loading && latestJournal && (
          <RiskSnapshot
            journal={latestJournal}
            exchangeRate={1300}
            hideAssetAmounts={hideAssetAmounts}
          />
        )}

        <AssetChangeChart
          userId={userProfile?.user_id}
          hideAssetAmounts={hideAssetAmounts}
          onPointClick={handlePointClick}
        />

        <ScenarioTracker userId={userProfile?.user_id} readOnly />

        {loadingDetail && (
          <div className="text-xs text-stone-500 text-center">상세 일지를 불러오는 중...</div>
        )}

        <div className="space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-stone-100">
              <Calendar className="h-5 w-5 text-emerald-300" />
              최근 투자일지
            </h2>
            <Badge variant="secondary" className="rounded-md border border-stone-700 bg-stone-900/60 font-sans text-stone-300">
              총 <span className="font-mono tabular-nums text-emerald-300">{journals.length}</span>개
            </Badge>
          </div>

          {loadingJournals ? (
            <Card className="rounded-lg border border-stone-800 bg-[#0c120e] shadow-none">
              <CardContent className="py-8 text-center text-sm text-stone-400">일지 불러오는 중...</CardContent>
            </Card>
          ) : journals.length === 0 ? (
            <Card className="rounded-lg border border-dashed border-stone-700 bg-[#0c120e] shadow-none">
              <CardContent className="py-10 text-center text-sm text-stone-300/70">공개된 일지가 없습니다.</CardContent>
            </Card>
          ) : (
            <ScrollArea className="h-[420px] rounded-lg border border-stone-800 bg-[#0c120e] p-3">
              <div className="space-y-3">
                {journals.map((journal) => (
                  <div
                    key={journal.id}
                    onClick={() => onJournalClick(journal)}
                    className="group relative cursor-pointer overflow-hidden rounded-md border border-stone-800 bg-[#080d0a] p-3 transition-colors hover:border-emerald-700 hover:bg-[#101711]"
                  >
                    <div className="absolute left-0 top-0 h-full w-0.5 bg-emerald-500 opacity-0 transition-opacity group-hover:opacity-100" />
                    <div className="flex flex-col sm:flex-row gap-3 justify-between">
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-base font-semibold tabular-nums text-emerald-300">
                            {formatDate(journal.date)}
                          </span>
                          {journal.psychologyCheck && (
                            <Badge variant="outline" className={`text-xs ${
                              journal.psychologyCheck.fearGreedIndex > 75 ? 'border-red-500/50 text-red-400' :
                              journal.psychologyCheck.fearGreedIndex < 25 ? 'border-blue-500/50 text-blue-400' :
                              'border-stone-400/50 text-stone-300'
                            }`}>
                              F&G: {journal.psychologyCheck.fearGreedIndex}
                            </Badge>
                          )}
                        </div>
                        <div className="text-sm text-stone-300">
                          총자산: <span className="font-mono text-base tabular-nums text-stone-200">{formatCurrency(journal.totalAssets || 0)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-stone-200/70 hover:text-emerald-300 hover:bg-emerald-500/10"
                        >
                          <Eye className="h-4 w-4 mr-2" />
                          보기
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </div>
      </div>
    </div>
  );
};
