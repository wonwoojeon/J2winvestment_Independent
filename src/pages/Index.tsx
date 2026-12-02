import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import JournalForm from '../components/JournalForm';
import { JournalDetail } from '../components/JournalDetail';
import { JournalList } from '../components/JournalList';
import { UserProfile } from '../components/UserProfile';
import { PublicJournalSearch } from '../components/PublicJournalSearch';
import { PublicJournalDetail } from '../components/PublicJournalDetail';
import { MemoList } from '../components/MemoList';
import { DashboardTodoList } from '@/components/DashboardTodoList';

const AssetChangeChart = lazy(() => import('../components/AssetChangeChart'));
const UserAssetChart = lazy(() => import('../components/UserAssetChart').then((module) => ({ default: module.UserAssetChart })));
const RiskSnapshot = lazy(() => import('../components/RiskSnapshot').then((module) => ({ default: module.RiskSnapshot })));
const ScenarioTracker = lazy(() => import('../components/ScenarioTracker').then((module) => ({ default: module.ScenarioTracker })));
import { AppTopStack } from '@/components/layout/AppTopStack';
import { InvestmentJournal, PublicJournalSearchResult, UserProfile as UserProfileData } from '../types/investment';
import type { User } from '@supabase/supabase-js';
import { getImportantMemoTag, getMemoText, hasImportantMemo, normalizeMemoEntries } from '@/utils/memo';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { callOpenAiProxy } from '@/lib/llm';
import { getJournalExchangeRate } from '@/utils/exchangeRate';
import {
  Settings,
  Search,
  LogOut,
  PlusCircle,
  TrendingUp,
  Menu,
  X,
  Cross,
  Activity,
  Wallet,
  Layers,
  ShieldCheck,
} from 'lucide-react';

type DetailBackTarget = 'list' | 'userChart' | 'publicSearch';
type DetailHistoryState = {
  __j2wView?: 'detail';
  __j2wJournalId?: string;
  __j2wBackTarget?: DetailBackTarget;
};

type PublicUserProfile = {
  user_id: string;
  nickname: string;
  bio: string;
  avatar_url: string;
  is_public: boolean;
  hide_asset_amounts?: boolean;
  latest_assets: number;
  journal_count: number;
  total_return: number;
};

// 통화 포맷팅
const numberFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

const formatKoreanCurrency = (amount: number): string => {
  if (!Number.isFinite(amount) || amount === 0) return '0원';
  const absolute = Math.abs(Math.round(amount));
  const eok = Math.floor(absolute / 100_000_000);
  const man = Math.floor((absolute % 100_000_000) / 10_000);
  const remainder = absolute % 10_000;
  const parts: string[] = [];
  if (eok > 0) parts.push(`${numberFormatter.format(eok)}억`);
  if (man > 0) parts.push(`${numberFormatter.format(man)}만`);
  if (remainder > 0 || parts.length === 0) parts.push(numberFormatter.format(remainder));
  return `${amount < 0 ? '-' : ''}${parts.join(' ')}원`;
};

const formatSimpleCurrency = (amount: number): string => numberFormatter.format(Math.round(amount));

const buildStockLine = (
  label: string,
  stocks: { symbol?: string; price?: number; quantity?: number }[] | undefined,
  exchangeRate: number,
  priceInUsd: boolean
): string => {
  if (!stocks || stocks.length === 0) return `${label}: 없음`;
  const items = stocks
    .map((stock) => {
      const price = Number(stock?.price) || 0;
      const quantity = Number(stock?.quantity) || 0;
      const value = price * quantity * (priceInUsd ? exchangeRate : 1);
      return {
        value,
        text: `${stock?.symbol || 'N/A'} ${formatKoreanCurrency(value)} (${quantity}주 x ${priceInUsd ? '$' : ''}${formatSimpleCurrency(price)})`
      };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 3);
  return `${label}: ${items.map((item) => item.text).join(' | ')}`;
};

const buildAssetPromptDetails = (journal: InvestmentJournal | null, exchangeRate: number): string => {
  if (!journal) return '자산 정보 없음';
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

  const totals = `자산 합계: 해외주식 ${formatKoreanCurrency(foreignTotal)}, 국내주식 ${formatKoreanCurrency(domesticTotal)}, 크립토 ${formatKoreanCurrency(cryptoTotal)}, 현금 ${formatKoreanCurrency(cashTotal)}`;
  const cashLine = `현금 상세: KRW ${formatKoreanCurrency(cashKrw)} / USD ${formatSimpleCurrency(cashUsd)} (원화환산 ${formatKoreanCurrency(cashUsd * effectiveRate)})`;
  const foreignLine = buildStockLine('해외주식 상위', journal.foreignStocks || [], effectiveRate, true);
  const domesticLine = buildStockLine('국내주식 상위', journal.domesticStocks || [], effectiveRate, false);
  const cryptoLine = buildStockLine('크립토 상위', journal.cryptocurrency || [], effectiveRate, true);

  return [totals, cashLine, foreignLine, domesticLine, cryptoLine].join('\n');
};

const hashString = (value: string): string => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
};

const readCachedText = (key: string | null): string | null => {
  if (!key || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.content === 'string' ? parsed.content : null;
  } catch {
    return null;
  }
};

const writeCachedText = (key: string | null, content: string): void => {
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({ content, savedAt: new Date().toISOString() })
    );
  } catch {
    // ignore cache failures
  }
};

type AiCacheType = 'summary' | 'reflection';

const BIBLE_VERSES = [
    "그러므로 이렇게 기도하라 - 마태복음 6:9-13",
    "여호와는 나의 목자시니 내게 부족함이 없으리로다 - 시편 23:1",
    "복 있는 사람은 악인들의 꾀를 따르지 아니하며 - 시편 1:1",
    "범사에 감사하라 이것이 그리스도 예수 안에서 너희를 향하신 하나님의 뜻이니라 - 데살로니가전서 5:18",
    "항상 기뻐하라 쉬지 말고 기도하라 범사에 감사하라 - 데살로니가전서 5:16-18",
    "내가 산을 향하여 눈을 들리라 나의 도움이 어디서 올까 - 시편 121:1",
    "수고하고 무거운 짐 진 자들아 다 내게로 오라 내가 너희를 쉬게 하리라 - 마태복음 11:28",
    "내 은혜가 네게 족하도다 이는 내 능력이 약한 데서 온전하여짐이라 - 고린도후서 12:9",
    "모든 것을 할 수 있느니라 나를 능하게 하시는 자 안에서니라 - 빌립보서 4:13",
    "너는 마음을 다하여 여호와를 신뢰하고 네 명철을 의지하지 말라 - 잠언 3:5",
    "너는 마음을 다하여 여호와를 신뢰하고 그를 인정하라 - 잠언 3:5-6",
    "여호와를 경외하는 것이 지혜의 근본이라 - 잠언 9:10",
    "여호와께서 너를 지키시며 여호와께서 네 우편에서 네 그늘이 되시나니 - 시편 121:5",
    "평안을 너희에게 끼치노니 곧 나의 평안을 너희에게 주노라 - 요한복음 14:27",
    "사랑하는 자들아 우리가 서로 사랑하자 사랑은 하나님께 속한 것이니라 - 요한일서 4:7",
    "하나님이 세상을 이처럼 사랑하사 독생자를 주셨으니 - 요한복음 3:16",
    "염려를 다 주께 맡기라 이는 그가 너희를 돌보심이라 - 베드로전서 5:7",
    "무릇 더러운 말은 너희 입 밖에도 내지 말라 - 에베소서 4:29",
    "의인의 길은 돋는 해 빛 같아서 크게 빛나 한낮의 광명에 이르거니와 - 잠언 4:18",
    "여호와는 나의 힘이요 나의 방패시라 내 마음이 그를 의지하여 도움을 얻었도다 - 시편 28:7",
    "하나님께서 모든 것을 합력하여 선을 이루게 하시느니라 - 로마서 8:28",
    "주의 말씀은 내 발에 등이요 내 길에 빛이니이다 - 시편 119:105",
    "너희는 먼저 그의 나라와 그의 의를 구하라 - 마태복음 6:33",
    "사람이 마음으로 자기의 길을 계획할지라도 그의 걸음을 인도하시는 이는 여호와시니라 - 잠언 16:9",
    "기뻐하는 자들과 함께 기뻐하고 우는 자들과 함께 울라 - 로마서 12:15",
    "선을 행하되 낙심하지 말지니 포기하지 아니하면 때가 이르매 거두리라 - 갈라디아서 6:9",
    "주 안에서 항상 기뻐하라 내가 다시 말하노니 기뻐하라 - 빌립보서 4:4",
    "내 아들아 나의 법을 잊지 말고 네 마음으로 나의 명령을 지키라 - 잠언 3:1",
    "여호와의 이름은 견고한 망대라 의인은 그리로 달려가서 안전함을 얻느니라 - 잠언 18:10",
    "그런즉 믿음은 들음에서 나며 들음은 그리스도의 말씀으로 말미암았느니라 - 로마서 10:17",
    "새 힘을 얻으리니 독수리가 날개치며 올라감 같을 것이요 - 이사야 40:31",
    "여호와께서 내 편이시라 내가 두려워하지 아니하리니 사람이 내게 어찌할꼬 - 시편 118:6",
    "태초에 말씀이 계시니라 만물이 그로 말미암아 지은 바 되었으니 - 요한복음 1:1-3",
    "그가 찔림은 우리의 허물 때문이요 그가 상함은 우리의 죄악 때문이라 - 이사야 53:5",
    "그러므로 누구든지 그리스도 안에 있으면 새로운 피조물이라 - 고린도후서 5:17",
    "예수께서 이르시되 너희 믿음대로 되라 하시니 - 마태복음 9:29",
    "야베스가 이스라엘 하나님께 아뢰어 이르되 주께서 내게 복을 주시려거든 나의 지역을 넓히시고 - 역대상 4:10",
    "너희 중에 누구든지 지혜가 부족하거든 모든 사람에게 후히 주시고 꾸짖지 아니하시는 하나님께 구하라 - 야고보서 1:5",
    "그들이 부르기 전에 내가 응답하겠고 그들이 말을 마치기 전에 내가 들으리라 - 이사야 65:24",
    "기도할 때에 무엇이든지 믿고 구하는 것은 다 받으리라 하시니라 - 마태복음 21:22",
    "주 예수 그리스도의 은혜와 하나님의 사랑과 성령의 교통하심이 너희 무리와 함께 있을지어다 - 고린도후서 13:14",
    "입법자와 재판관은 오직 한 분이시니 - 야고보서 4:12",
    "두려워하지 말라 내가 너와 함께함이라 - 이사야 41:10",
    "분을 그치고 노를 버리며 불평하지 말라 - 시편 37:8",
    "돈을 사랑함이 일만 악의 뿌리가 되나니 - 디모데전서 6:10",
    "돈을 사랑하지 말고 있는 바를 족한 줄로 알라 - 히브리서 13:5",
    "너희가 하나님과 재물을 겸하여 섬기지 못하느니라 - 마태복음 6:24",
    "사람의 생명이 그 소유의 넉넉한 데 있지 아니하니라 - 누가복음 12:15",
    "사람이 온 천하를 얻고도 자기 목숨을 잃으면 무엇이 유익하리요 - 마가복음 8:36",
    "자기의 재물을 의지하는 자는 패하리라 - 잠언 11:28",
    "망령되이 얻은 재물은 줄어가고 손으로 모은 것은 늘어가느니라 - 잠언 13:11",
    "속이는 저울은 여호와께서 미워하시나 공정한 추는 그가 기뻐하시느니라 - 잠언 11:1",
    "주는 것이 받는 것보다 복이 있다 하심을 기억하라 - 사도행전 20:35",
    "하나님은 즐겨 내는 자를 사랑하시느니라 - 고린도후서 9:7",
    "가난한 자를 불쌍히 여기는 것은 여호와께 꾸이는 것이니 - 잠언 19:17",
    "오직 너희를 위하여 보물을 하늘에 쌓아 두라 - 마태복음 6:20",
    "지극히 작은 것에 충성된 자는 큰 것에도 충성되고 - 누가복음 16:10",
    "네 재물과 네 소산물의 처음 익은 열매로 여호와를 공경하라 - 잠언 3:9",
    "착하고 충성된 종아 네가 작은 일에 충성하였으매 - 마태복음 25:21",
    "너희는 먼저 그의 나라와 그의 의를 구하라 - 마태복음 6:33",
    "욕심이 잉태한즉 죄를 낳고 죄가 장성한즉 사망을 낳느니라 - 야고보서 1:15",
    "탐을 내는 자는 자기 집을 해롭게 하나 - 잠언 15:27",
    "부자는 가난한 자를 주관하고 빚진 자는 채주의 종이 되느니라 - 잠언 22:7",
    "무릇 이익을 탐하는 자의 길은 다 이러하여 자기의 생명을 잃게 하느니라 - 잠언 1:19",
    "사랑하는 자여 네 영혼이 잘됨 같이 네가 범사에 잘되고 강건하기를 - 요한삼서 1:2"
];

const DashboardBibleVerseTicker: React.FC<{ className?: string; compact?: boolean }> = ({ className = '' }) => {
  const dayIndex = Math.floor(Date.now() / 86_400_000) % BIBLE_VERSES.length;
  const verse = BIBLE_VERSES[dayIndex];

  return (
    <div data-testid="dashboard-verse-ticker" className={`flex min-h-12 items-center gap-3 py-2 ${className}`}>
      <Cross className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      <span className="terminal-kicker hidden shrink-0 sm:inline">DAILY WORD</span>
      <p className="line-clamp-2 text-xs leading-5 text-stone-300 sm:line-clamp-1 sm:text-sm">{verse}</p>
    </div>
  );
};

const BackgroundDecor: React.FC = () => <div className="terminal-backdrop" aria-hidden="true" />;

type PageShellProps = {
  children: React.ReactNode;
  header?: React.ReactNode;
  contentTopClass?: string;
  contentTopExtra?: number;
  tickerCompact?: boolean;
  hasHeader?: boolean;
  headerHidden?: boolean;
  tickerHidden?: boolean;
};

const PageShell: React.FC<PageShellProps> = ({ children, header, tickerHidden = false }) => (
  <div className="relative min-h-screen font-sans text-stone-100">
    {header ? <a href="#main-content" className="fixed left-3 top-3 z-50 -translate-y-24 rounded-md bg-amber-400 px-4 py-2 font-semibold text-stone-950 transition-transform focus:translate-y-0">본문으로 건너뛰기</a> : null}
    <BackgroundDecor />
    <AppTopStack
      header={header}
      tickerHidden={tickerHidden}
      ticker={<DashboardBibleVerseTicker />}
    />
    <div className="relative z-10 pb-20">{children}</div>
  </div>
);

const INVESTOR_QUOTES = [
  { name: '워렌 버핏', quote: '규칙 1: 돈을 잃지 말라. 규칙 2: 규칙 1을 잊지 말라.' },
  { name: '레이 달리오', quote: '원칙은 고통스러운 경험을 비용으로 얻는 보상이다.' },
  { name: '피터 린치', quote: '이해할 수 없는 것에 투자하지 마라.' },
  { name: '벤저민 그레이엄', quote: '투자는 철저한 분석에 기반해야 한다.' },
  { name: '찰리 멍거', quote: '훌륭한 회사를 합리적인 가격에 사라.' },
  { name: '존 템플턴', quote: '가장 비관적일 때가 최고의 매수 시점이다.' },
  { name: '하워드 막스', quote: '리스크를 이해하지 못하면 수익도 이해할 수 없다.' },
  { name: '폴 튜더 존스', quote: '손실은 빠르게, 이익은 길게.' },
  { name: '제시 리버모어', quote: '돈은 기다림으로 만들어진다.' },
  { name: '조지 소로스', quote: '틀렸음을 인정하고 수정하는 것이 핵심이다.' },
  { name: '스탠 드러켄밀러', quote: '큰 돈은 기다리고 오래 보유하는 데서 나온다.' },
  { name: '고레카와 긴조', quote: '시장은 비관 속에서 태어나고 회의 속에서 자라며 낙관 속에서 성숙하고 도취 속에서 죽는다.' }
];

type StanceInfo = {
  stance: string;
  desc: string;
  tone: 'positive' | 'neutral' | 'warning';
};

type MacroEvent = {
  name: string;
  date: string; // YYYY-MM-DD
  type: 'FOMC' | 'CPI' | 'EARNINGS' | 'OTHER';
};

// 간단한 이벤트 캘린더 (필요 시 갱신)
const macroEvents: MacroEvent[] = [
  { name: 'FOMC 회의', date: '2026-01-29', type: 'FOMC' },
  { name: '미국 CPI 발표', date: '2026-02-13', type: 'CPI' },
  { name: '실적 시즌 피크', date: '2026-02-07', type: 'EARNINGS' }
];

const computeAssetSnapshot = (journal: InvestmentJournal | null, exchangeRate: number) => {
  if (!journal) return { total: 0, cash: 0, concentration: 0, topBucket: 'N/A' };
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
  const buckets = [
    { label: '해외주식', value: foreignTotal },
    { label: '국내주식', value: domesticTotal },
    { label: '크립토', value: cryptoTotal },
    { label: '현금', value: cashTotal }
  ];
  const topBucket = buckets.reduce((max, item) => (item.value > max.value ? item : max), buckets[0]);
  const concentration = totalAssets > 0 ? (topBucket.value / totalAssets) * 100 : 0;
  return { total: totalAssets, cash: cashTotal, concentration, topBucket: topBucket.label };
};

const deriveStance = (journal: InvestmentJournal | null, exchangeRate: number): StanceInfo | null => {
  if (!journal) return null;
  const fg = journal.psychologyCheck?.fearGreedIndex ?? 50;
  const vix = journal.psychologyCheck?.vixIndex ? Number(journal.psychologyCheck?.vixIndex) : null;
  const { cash, total, concentration } = computeAssetSnapshot(journal, exchangeRate);
  const cashRatio = total > 0 ? (cash / total) * 100 : 0;

  if (fg <= 25) {
    return {
      stance: '공격',
      desc: '극공포 구간: 역행 매수/포지션 확대 기회. 단, 분할 매수와 손절선 점검.',
      tone: 'positive'
    };
  }
  if (fg >= 75 || concentration > 45) {
    return {
      stance: '관망/보수',
      desc: '시장 탐욕 또는 포지션 편중↑: 현금 비중 확대로 리스크 관리, 급락 대비.',
      tone: 'warning'
    };
  }
  if (cashRatio > 40 && fg < 60) {
    return {
      stance: '보수',
      desc: '현금 여유 확보 상태. 신호 확인 후 선택적 진입.',
      tone: 'neutral'
    };
  }
  if (vix !== null && vix > 20) {
    return {
      stance: '보수',
      desc: '변동성 상승(VIX>20). 진입은 분할, 익절/손절폭 축소.',
      tone: 'neutral'
    };
  }
  return {
    stance: '중립',
    desc: '균형 구간. 핵심 시나리오 점검 후 크기 조절.',
    tone: 'neutral'
  };
};

function Index() {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentView, setCurrentView] = useState<'list' | 'form' | 'detail' | 'profile' | 'publicSearch' | 'publicDetail' | 'userChart' | 'memoList'>('list');
  const [selectedJournal, setSelectedJournal] = useState<InvestmentJournal | null>(null);
  const [publicJournalResult, setPublicJournalResult] = useState<PublicJournalSearchResult | null>(null);
  const [selectedUserProfile, setSelectedUserProfile] = useState<PublicUserProfile | null>(null);
  const [journals, setJournals] = useState<InvestmentJournal[]>([]);
  const [exchangeRate] = useState(1300);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [stanceCard, setStanceCard] = useState<StanceInfo | null>(null);
  const [coreAlerts, setCoreAlerts] = useState<string[]>([]);
  const [summaryText, setSummaryText] = useState<string>('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [reflectionText, setReflectionText] = useState<string>('');
  const [reflectionLoading, setReflectionLoading] = useState(false);
  const tickerCompact = false;
  const headerHidden = false;

  const getDetailBackTarget = (): DetailBackTarget => {
    if (selectedUserProfile) return 'userChart';
    return user ? 'list' : 'publicSearch';
  };

  const handleGoToMarketAnalysis = () => {
    setMobileMenuOpen(false);
    navigate('/market-analysis');
  };

  const openJournalDetail = (journal: InvestmentJournal) => {
    if (typeof window !== 'undefined') {
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      const backTarget = getDetailBackTarget();
      // Mark the current history entry with the screen we should return to.
      window.history.replaceState({ ...currentState, __j2wBackTarget: backTarget }, '');
      const nextState: DetailHistoryState = {
        __j2wView: 'detail',
        __j2wJournalId: journal.id,
        __j2wBackTarget: backTarget
      };
      window.history.pushState({ ...currentState, ...nextState }, '');
    }
    setSelectedJournal(journal);
    setCurrentView('detail');
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
      if (session?.user) {
        loadJournals();
        loadUserProfile(session.user.id);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
      if (session?.user) {
        loadJournals();
        loadUserProfile(session.user.id);
      } else {
        setUserProfile(null);
        setJournals([]);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (currentView !== 'list') setMobileMenuOpen(false);
  }, [currentView]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const state = (event.state ?? {}) as DetailHistoryState;

      // Forward navigation support: reopen the journal detail when the history entry is a detail view.
      if (state.__j2wView === 'detail' && state.__j2wJournalId) {
        const target = journals.find((journal) => journal.id === state.__j2wJournalId);
        if (target) {
          setSelectedJournal(target);
          setCurrentView('detail');
        }
        return;
      }

      // Back navigation from detail: stay in-app and return to the logical previous screen.
      if (currentView === 'detail') {
        const backTarget = state.__j2wBackTarget;
        if (backTarget === 'userChart' && selectedUserProfile) {
          setCurrentView('userChart');
        } else if (backTarget === 'publicSearch') {
          setCurrentView('publicSearch');
        } else if (!backTarget && selectedUserProfile) {
          setCurrentView('userChart');
        } else {
          setCurrentView(user ? 'list' : 'publicSearch');
        }
        setSelectedJournal(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentView, journals, selectedUserProfile, user]);

  const loadUserProfile = async (userId: string) => {
    try {
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('user_id', userId)
        .single();
      
      setUserProfile(profile);
    } catch (error) {
      console.error('❌ 사용자 프로필 로드 실패:', error);
    }
  };

  const loadJournals = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from('investment_journals')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false });

      if (error) throw error;
      
      const convertedJournals = (data || []).map(journal => ({
        id: journal.id,
        user_id: journal.user_id,
        date: journal.date || new Date().toISOString().split('T')[0],
        totalAssets: journal.total_assets || 0,
        evaluation: journal.evaluation || 0,
        exchangeRate: journal.exchange_rate ? Number(journal.exchange_rate) : undefined,
        foreignStocks: Array.isArray(journal.foreign_stocks) ? journal.foreign_stocks : [],
        domesticStocks: Array.isArray(journal.domestic_stocks) ? journal.domestic_stocks : [],
        cash: journal.cash || { krw: 0, usd: 0 },
        cryptocurrency: Array.isArray(journal.cryptocurrency) ? journal.cryptocurrency : [],
        trades: journal.trades || '',
        psychologyCheck: journal.psychology_check || { fearGreedIndex: 50 },
        bullMarketChecklist: Array.isArray(journal.bull_market_checklist) ? journal.bull_market_checklist : [],
        bearMarketChecklist: Array.isArray(journal.bear_market_checklist) ? journal.bear_market_checklist : [],
        marketIssues: journal.market_issues || '',
        memo: journal.memo ?? '',
        planText: journal.plan_text || '',
        executionText: journal.execution_text || '',
        deviationReason: journal.deviation_reason || '',
        planStatus: journal.plan_status || 'planned'
      }));
      
      setJournals(convertedJournals);
    } catch (error) {
      console.error('❌ 일지 로드 실패:', error);
    }
  };

  const signInWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ 
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`
      }
    });
    if (error) console.error('로그인 오류:', error);
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) console.error('로그아웃 오류:', error);
    setCurrentView('list');
    setMobileMenuOpen(false);
  };

  const handleChartPointClick = (date: string) => {
    const journal = journals.find(j => j.date === date);
    if (journal) {
      openJournalDetail(journal);
    } else {
      alert(`${date}에 작성된 일지가 없습니다.`);
    }
  };

  const handleJournalClick = (journal: InvestmentJournal) => {
    openJournalDetail(journal);
  };

  const handleJournalDelete = async (journalId: string) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase
        .from('investment_journals')
        .delete()
        .eq('id', journalId)
        .eq('user_id', user.id);

      if (error) throw error;

      await loadJournals();
      setCurrentView('list');
      setSelectedJournal(null);
      alert('일지가 성공적으로 삭제되었습니다.');
    } catch (error) {
      console.error('❌ 일지 삭제 실패:', error);
      alert('일지 삭제에 실패했습니다.');
    }
  };

  const handleMemoDelete = async (journalId: string) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await supabase
        .from('investment_journals')
        .update({ 
          memo: [],
          has_important_memo: false,
          important_tag: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', journalId)
        .eq('user_id', user.id);

      if (error) throw error;

      await loadJournals();
      
      if (selectedJournal && selectedJournal.id === journalId) {
        setSelectedJournal(prev => prev ? { ...prev, memo: [] } : null);
      }
      
      alert('메모가 성공적으로 삭제되었습니다.');
    } catch (error) {
      console.error('❌ 메모 삭제 실패:', error);
      alert('메모 삭제에 실패했습니다.');
    }
  };

  const handleJournalSubmit = async (journal: InvestmentJournal) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const memoEntries = normalizeMemoEntries(journal.memo);
      const journalData = {
        user_id: user.id,
        date: journal.date,
        total_assets: Math.floor(journal.totalAssets || 0),
        evaluation: Math.floor(journal.evaluation || 0),
        foreign_stocks: journal.foreignStocks || [],
        domestic_stocks: journal.domesticStocks || [],
        cash: journal.cash || { krw: 0, usd: 0 },
        cryptocurrency: journal.cryptocurrency || [],
        trades: journal.trades || '',
        psychology_check: journal.psychologyCheck || {},
        bull_market_checklist: journal.bullMarketChecklist || [],
        bear_market_checklist: journal.bearMarketChecklist || [],
        market_issues: journal.marketIssues || '',
        memo: memoEntries,
        plan_text: journal.planText || '',
        execution_text: journal.executionText || '',
        deviation_reason: journal.deviationReason || '',
        plan_status: journal.planStatus || 'planned',
        exchange_rate: journal.exchangeRate ?? null,
        has_important_memo: hasImportantMemo(memoEntries),
        important_tag: getImportantMemoTag(memoEntries) || null,
        updated_at: new Date().toISOString()
      };

      if (selectedJournal?.id) {
        const { error } = await supabase
          .from('investment_journals')
          .update(journalData)
          .eq('id', selectedJournal.id)
          .eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('investment_journals')
          .insert({ ...journalData, is_public: false });
        if (error) throw error;
      }

      await loadJournals();
      setCurrentView('list');
      setSelectedJournal(null);
      alert('일지가 성공적으로 저장되었습니다!');
    } catch (error) {
      console.error('❌ 일지 저장 실패:', error);
      alert('저장에 실패했습니다.');
    }
  };

  const handlePublicJournalView = (result: PublicJournalSearchResult) => {
    setPublicJournalResult(result);
    setCurrentView('publicDetail');
  };

  const handleUserChartView = (userProfile: PublicUserProfile) => {
    setSelectedUserProfile(userProfile);
    setCurrentView('userChart');
  };

  const handleUserChartJournalClick = (journal: InvestmentJournal) => {
    openJournalDetail(journal);
  };

  const handleGoToPublicSearch = () => {
    setCurrentView('publicSearch');
    setMobileMenuOpen(false);
  };

  const handleClosePublicSearch = () => {
    setCurrentView('list');
    setPublicJournalResult(null);
  };

  const latestJournal = journals[0] || null;
  const assetSnapshot = computeAssetSnapshot(latestJournal, exchangeRate);
  const previousJournal = journals[1] || null;
  const assetDelta = latestJournal && previousJournal
    ? (latestJournal.totalAssets || 0) - (previousJournal.totalAssets || 0)
    : 0;
  const cashRatio = assetSnapshot.total > 0 ? (assetSnapshot.cash / assetSnapshot.total) * 100 : 0;
  const holdingsCount = latestJournal
    ? (latestJournal.foreignStocks?.length || 0) + (latestJournal.domesticStocks?.length || 0) + (latestJournal.cryptocurrency?.length || 0)
    : 0;
  const sessionDate = new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).format(new Date());

  useEffect(() => {
    const stance = deriveStance(latestJournal, exchangeRate);
    setStanceCard(stance);

    const alerts: string[] = [];
    const fg = latestJournal?.psychologyCheck?.fearGreedIndex;
    if (fg !== undefined) {
      if (fg >= 75) alerts.push('시장 탐욕 구간: 포지션 축소/현금 비중 확인');
      if (fg <= 25) alerts.push('극공포: 분할 매수 기회, 손절선 점검');
    }
    const vix = latestJournal?.psychologyCheck?.vixIndex ? Number(latestJournal.psychologyCheck.vixIndex) : null;
    if (vix && vix > 20) alerts.push(`VIX ${vix.toFixed(1)}: 변동성↑, 진입시 분할/스탑 타이트`);
    const dxy = latestJournal?.psychologyCheck?.dxyIndex ? Number(latestJournal.psychologyCheck.dxyIndex) : null;
    if (dxy && dxy > 105) alerts.push(`DXY ${dxy.toFixed(1)}: 달러 강세, 위험자산 압박 주의`);

    // 이벤트 캘린더 알림 (향후 14일 이내)
    const today = new Date();
    const soonEvents = macroEvents.filter((ev) => {
      const evDate = new Date(ev.date);
      const diff = (evDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= 14;
    });
    soonEvents.forEach((ev) => {
      alerts.push(`${ev.name} D-${Math.max(0, Math.ceil((new Date(ev.date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)))}: 변동성 주의`);
    });

    setCoreAlerts(alerts);
  }, [latestJournal, exchangeRate]);

  const buildRecentJournalsSummary = (days: number) => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const selected = journals.filter((j) => new Date(j.date) >= cutoff);
    if (!selected.length) return '최근 기간에 일지가 없습니다.';
    return selected
      .slice(0, 15)
      .map((j) => {
        const memoText = getMemoText(j.memo);
        return `- 날짜 ${j.date}, 총자산 ${j.totalAssets}, F&G ${j.psychologyCheck?.fearGreedIndex ?? '-'}, 메모 ${memoText || '없음'}`;
      })
      .join('\n');
  };

  const recentJournalsSummary = useMemo(() => buildRecentJournalsSummary(30), [journals]);
  const latestAssetDetails = useMemo(
    () => buildAssetPromptDetails(latestJournal, exchangeRate),
    [latestJournal, exchangeRate]
  );
  const todaySignal = useMemo(() => {
    const pick = INVESTOR_QUOTES[Math.floor(Math.random() * INVESTOR_QUOTES.length)];
    return pick || { name: '투자 철학', quote: '데이터는 말하고 감정은 속삭인다.' };
  }, []);

  const fetchAiCache = async (cacheKey: string | null, cacheType: AiCacheType) => {
    if (!cacheKey || !user?.id) return null;
    try {
      const { data, error } = await supabase
        .from('journal_ai_cache')
        .select('content')
        .eq('user_id', user.id)
        .eq('cache_key', cacheKey)
        .eq('cache_type', cacheType)
        .maybeSingle();

      if (error) {
        console.error('❌ AI 캐시 로드 실패:', error);
        return null;
      }

      return data?.content ?? null;
    } catch (error) {
      console.error('❌ AI 캐시 로드 실패:', error);
      return null;
    }
  };

  const saveAiCache = async (
    cacheKey: string | null,
    cacheType: AiCacheType,
    sourceHash: string,
    content: string
  ) => {
    if (!cacheKey || !user?.id) return;
    try {
      const payload = {
        user_id: user.id,
        cache_key: cacheKey,
        cache_type: cacheType,
        source_hash: sourceHash,
        content,
        updated_at: new Date().toISOString()
      };

      const { error } = await supabase
        .from('journal_ai_cache')
        .upsert(payload, { onConflict: 'user_id,cache_key' });

      if (error) {
        console.error('❌ AI 캐시 저장 실패:', error);
      }
    } catch (error) {
      console.error('❌ AI 캐시 저장 실패:', error);
    }
  };

  const summaryCacheKey = useMemo(() => {
    if (!user?.id || !latestJournal) return null;
    const memoText = getMemoText(latestJournal.memo);
    const payload = JSON.stringify({
      id: latestJournal.id,
      date: latestJournal.date,
      totalAssets: latestJournal.totalAssets,
      psychology: latestJournal.psychologyCheck ?? {},
      memo: memoText || '',
      stance: stanceCard?.stance || '',
      assets: latestAssetDetails
    });
    return `j2w_ai_summary_${user.id}_${hashString(payload)}`;
  }, [user?.id, latestJournal, stanceCard?.stance, latestAssetDetails]);

  const summarySourceHash = useMemo(() => {
    if (!latestJournal) return '';
    const memoText = getMemoText(latestJournal.memo);
    const payload = JSON.stringify({
      id: latestJournal.id,
      date: latestJournal.date,
      totalAssets: latestJournal.totalAssets,
      psychology: latestJournal.psychologyCheck ?? {},
      memo: memoText || '',
      stance: stanceCard?.stance || '',
      assets: latestAssetDetails
    });
    return hashString(payload);
  }, [latestJournal, stanceCard?.stance, latestAssetDetails]);

  const reflectionCacheKey = useMemo(() => {
    if (!user?.id || journals.length === 0) return null;
    const payload = `${recentJournalsSummary}|${stanceCard?.stance || ''}|${latestAssetDetails}`;
    return `j2w_ai_reflection_${user.id}_${hashString(payload)}`;
  }, [user?.id, journals.length, recentJournalsSummary, stanceCard?.stance, latestAssetDetails]);

  const reflectionSourceHash = useMemo(() => {
    const payload = `${recentJournalsSummary}|${stanceCard?.stance || ''}|${latestAssetDetails}`;
    return hashString(payload);
  }, [recentJournalsSummary, stanceCard?.stance, latestAssetDetails]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!summaryCacheKey) {
        setSummaryText('');
        return;
      }
      const cached = readCachedText(summaryCacheKey);
      if (cached) {
        setSummaryText(cached);
        return;
      }
      const remoteCached = await fetchAiCache(summaryCacheKey, 'summary');
      if (!active) return;
      if (remoteCached) {
        setSummaryText(remoteCached);
        writeCachedText(summaryCacheKey, remoteCached);
      } else {
        setSummaryText('');
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [summaryCacheKey]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!reflectionCacheKey) {
        setReflectionText('');
        return;
      }
      const cached = readCachedText(reflectionCacheKey);
      if (cached) {
        setReflectionText(cached);
        return;
      }
      const remoteCached = await fetchAiCache(reflectionCacheKey, 'reflection');
      if (!active) return;
      if (remoteCached) {
        setReflectionText(remoteCached);
        writeCachedText(reflectionCacheKey, remoteCached);
      } else {
        setReflectionText('');
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [reflectionCacheKey]);

  const stanceAndReflectionCards = (
    <>
      {stanceCard && (
        <Card className="bg-slate-950/40 border-white/10">
          <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm text-slate-400">스탠스</div>
              <div className="text-xl font-bold text-slate-100">
                {stanceCard.stance}
              </div>
              <div className="text-sm text-slate-300 mt-1">{stanceCard.desc}</div>
            </div>
            {coreAlerts.length > 0 && (
              <div className="space-y-1 text-sm text-slate-200">
                {coreAlerts.map((alert, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Badge variant="outline" className="border-amber-500/40 text-amber-400">알림</Badge>
                    <span>{alert}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="bg-slate-950/40 border-white/10">
        <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm text-slate-400">GPT 요약 (4줄)</div>
              <div className="text-lg font-semibold text-slate-100">핵심 전략 · 위험 · 심리</div>
            </div>
            <Button
              type="button"
              onClick={async () => {
                if (!latestJournal) return;
                const cached = readCachedText(summaryCacheKey);
                if (cached) {
                  setSummaryText(cached);
                  return;
                }
                if (summaryCacheKey) {
                  const remoteCached = await fetchAiCache(summaryCacheKey, 'summary');
                  if (remoteCached) {
                    setSummaryText(remoteCached);
                    writeCachedText(summaryCacheKey, remoteCached);
                    return;
                  }
                }
                setSummaryLoading(true);
                try {
                  const memoText = getMemoText(latestJournal.memo);
                  const stance = stanceCard?.stance || '중립';
                  const messages = [
                    {
                      role: 'system' as const,
                      content:
                        '너는 투자 일지 요약 봇이다. 아래 형식으로만 한국어 4줄로 답해라.\n[전략] 한 줄\n[위험] 한 줄\n[심리] 대중 심리와 내 심리를 분리해 한 줄\n[개선] 실행 가능한 개선 1줄\n입력에 없는 정보는 추정하지 말고 "데이터 없음"으로 표시하라.'
                    },
                    {
                      role: 'user' as const,
                      content: `최근 일지: 날짜 ${latestJournal.date}, 총자산 ${latestJournal.totalAssets}, Fear&Greed ${latestJournal.psychologyCheck?.fearGreedIndex ?? '-'}, VIX ${latestJournal.psychologyCheck?.vixIndex ?? '-'}, DXY ${latestJournal.psychologyCheck?.dxyIndex ?? '-'}, 10Y ${latestJournal.psychologyCheck?.us10yYield ?? '-'}, 스탠스 ${stance}, 메모 ${memoText || '없음'}\n자산 상세:\n${latestAssetDetails}`
                    }
                  ];
                  const res = await callOpenAiProxy(messages, {
                    model: 'gpt-4o-mini',
                    temperature: 0.2,
                    max_tokens: 220
                  });
                  const content = res?.choices?.[0]?.message?.content || '요약을 생성하지 못했습니다.';
                  setSummaryText(content);
                  writeCachedText(summaryCacheKey, content);
                  await saveAiCache(summaryCacheKey, 'summary', summarySourceHash, content);
                } catch (error) {
                  console.error('요약 생성 실패:', error);
                  setSummaryText('요약 생성 실패. 잠시 후 다시 시도해주세요.');
                } finally {
                  setSummaryLoading(false);
                }
              }}
              disabled={!latestJournal || summaryLoading}
              className="bg-blue-900/80 hover:bg-blue-800/80"
            >
              {summaryLoading ? '생성 중...' : '요약 생성'}
            </Button>
          </div>
          <div className="text-sm text-slate-300 whitespace-pre-wrap min-h-[60px]">
            {summaryText || '버튼을 눌러 최신 일지 기반 요약을 생성하세요.'}
          </div>
        </CardContent>
      </Card>

      <Card className="bg-slate-950/40 border-white/10">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm text-slate-400">월간 리플렉션 (최근 30일)</div>
              <div className="text-lg font-semibold text-slate-100">착오 TOP3 / 개선 포인트</div>
            </div>
            <Button
              type="button"
              onClick={async () => {
                const cached = readCachedText(reflectionCacheKey);
                if (cached) {
                  setReflectionText(cached);
                  return;
                }
                if (reflectionCacheKey) {
                  const remoteCached = await fetchAiCache(reflectionCacheKey, 'reflection');
                  if (remoteCached) {
                    setReflectionText(remoteCached);
                    writeCachedText(reflectionCacheKey, remoteCached);
                    return;
                  }
                }
                setReflectionLoading(true);
                try {
                  const stance = stanceCard?.stance || '중립';
                  const messages = [
                    {
                      role: 'system' as const,
                      content:
                        '너는 투자 리플렉션 코치다. 아래 형식으로만 한국어로 답하라.\n착오 Top3:\n- 항목 1\n- 항목 2\n- 항목 3\n심리/과몰입 점검:\n- 한 줄\n다음 달 액션 3가지:\n- 액션 1\n- 액션 2\n- 액션 3\n입력에 없는 정보는 추정하지 말고 "데이터 없음"으로 표시하라.'
                    },
                    {
                      role: 'user' as const,
                      content: `최근 30일 일지 요약:\n${recentJournalsSummary}\n현재 스탠스: ${stance}\n최근 일지 자산 상세:\n${latestAssetDetails}`
                    }
                  ];
                  const res = await callOpenAiProxy(messages, {
                    model: 'gpt-4o',
                    temperature: 0.2,
                    max_tokens: 360
                  });
                  const content = res?.choices?.[0]?.message?.content || '리플렉션을 생성하지 못했습니다.';
                  setReflectionText(content);
                  writeCachedText(reflectionCacheKey, content);
                  await saveAiCache(reflectionCacheKey, 'reflection', reflectionSourceHash, content);
                } catch (error) {
                  console.error('리플렉션 생성 실패:', error);
                  setReflectionText('리플렉션 생성 실패. 잠시 후 다시 시도해주세요.');
                } finally {
                  setReflectionLoading(false);
                }
              }}
              disabled={reflectionLoading || journals.length === 0}
              className="bg-blue-900/80 hover:bg-blue-800/80"
            >
              {reflectionLoading ? '생성 중...' : '리플렉션 생성'}
            </Button>
          </div>
          <div className="text-sm text-slate-300 whitespace-pre-wrap min-h-[80px]">
            {reflectionText || '최근 30일 일지를 바탕으로 월간 리플렉션을 생성합니다.'}
          </div>
        </CardContent>
      </Card>
    </>
  );

  if (loading) {
    return (
      <PageShell tickerCompact={tickerCompact}>
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center glass-panel px-8 py-8">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-cyan-300 mx-auto mb-4" />
            <p className="text-slate-200/80">로딩 중...</p>
          </div>
        </div>
      </PageShell>
    );
  }

  if (currentView === 'publicSearch') {
    return (
      <PageShell tickerCompact={tickerCompact} contentTopExtra={24}>
        <div className="min-h-screen">
          <PublicJournalSearch
            onJournalSelect={handlePublicJournalView}
            onClose={handleClosePublicSearch}
            onUserChartView={handleUserChartView}
          />
        </div>
      </PageShell>
    );
  }

  if (currentView === 'publicDetail' && publicJournalResult) {
    return (
      <PageShell tickerCompact={tickerCompact} contentTopExtra={24}>
        <div className="min-h-screen">
          <PublicJournalDetail
            result={publicJournalResult}
            onBack={handleClosePublicSearch}
            exchangeRate={exchangeRate}
          />
        </div>
      </PageShell>
    );
  }

  if (currentView === 'userChart' && selectedUserProfile) {
    return (
      <PageShell tickerCompact={tickerCompact} contentTopExtra={20}>
        <UserAssetChart
          userProfile={selectedUserProfile}
          onJournalClick={handleUserChartJournalClick}
          onBack={() => {
            setMobileMenuOpen(false);
            setCurrentView('publicSearch');
          }}
        />
      </PageShell>
    );
  }

  if (currentView === 'detail' && selectedJournal) {
    const isPublicDetail = Boolean(selectedUserProfile);
    const backTarget = isPublicDetail ? 'userChart' : user ? 'list' : 'publicSearch';
    return (
      <PageShell tickerCompact={tickerCompact} contentTopExtra={40}>
        <JournalDetail
          journal={selectedJournal}
          onBack={() => {
            const state = (window.history.state ?? {}) as DetailHistoryState;
            if (state.__j2wView === 'detail') {
              window.history.back();
              return;
            }
            setCurrentView(backTarget);
            setSelectedJournal(null);
          }}
          onEdit={() => setCurrentView('form')}
          onDelete={handleJournalDelete}
          exchangeRate={exchangeRate}
          hideAssetAmounts={isPublicDetail ? selectedUserProfile?.hide_asset_amounts : false}
        />
      </PageShell>
    );
  }

  if (!user) {
    return (
      <PageShell tickerCompact={tickerCompact}>
        <main className="mx-auto grid min-h-[calc(100dvh-49px)] w-full max-w-6xl items-center gap-10 px-5 py-12 lg:grid-cols-[1.15fr_0.85fr] lg:px-8">
          <section className="min-w-0">
            <div className="terminal-kicker mb-5 flex items-center gap-2 text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
              SYSTEM ONLINE / SEOUL
            </div>
            <h1 className="max-w-xl text-balance font-display text-4xl font-bold leading-tight text-stone-100 sm:text-5xl">
              기록이 쌓이면<br />판단은 선명해집니다.
            </h1>
            <p className="mt-6 max-w-lg text-pretty text-base leading-7 text-stone-400 sm:text-lg">
              자산과 매매, 시장 심리, 실행 복기를 하나의 비공개 투자 터미널에서 관리하세요.
            </p>
            <div className="mt-8 max-w-lg border-y border-stone-800 py-4 font-mono text-sm text-stone-400">
              <span className="mr-3 text-amber-400">$</span>j2w journal --record --reflect
            </div>
          </section>

          <section className="terminal-panel p-6 sm:p-8" aria-labelledby="login-title">
            <div className="mb-8">
              <div className="terminal-kicker">ACCESS / PRIVATE LEDGER</div>
              <h2 id="login-title" className="mt-2 text-2xl font-semibold text-stone-100">빛의경제 투자 매매일지</h2>
              <p className="mt-2 text-sm text-stone-400">Google 계정으로 안전하게 이어서 기록하세요.</p>
            </div>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="flex min-h-12 w-full items-center justify-center gap-3 rounded-md bg-amber-400 px-5 font-semibold text-stone-950 transition-colors hover:bg-amber-300"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Google로 시작하기
              </button>
              <button
                type="button"
                onClick={handleGoToMarketAnalysis}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md border border-stone-700 bg-stone-900 px-5 font-medium text-stone-200 transition-colors hover:border-amber-400/60 hover:text-amber-300"
              >
                <Activity className="h-4 w-4" aria-hidden="true" />
                오늘의 시장분석
              </button>
              <button
                type="button"
                onClick={handleGoToPublicSearch}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md px-5 text-sm text-stone-400 transition-colors hover:bg-stone-900 hover:text-stone-100"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                공개 일지 검색
              </button>
            </div>
            <p className="mt-6 border-t border-stone-800 pt-5 text-xs leading-5 text-stone-500">
              로그인 후 포트폴리오, 시세 자동 입력, 수량 기억, 자산 추적 기능을 사용할 수 있습니다.
            </p>
          </section>
        </main>
      </PageShell>
    );
  }

  if (currentView === 'profile') {
    return (
      <PageShell tickerCompact={tickerCompact}>
        <UserProfile onClose={() => setCurrentView('list')} />
      </PageShell>
    );
  }

  if (currentView === 'form') {
    return (
      <PageShell tickerCompact={tickerCompact}>
        <JournalForm
          key={selectedJournal ? selectedJournal.id : 'new'} // 🔥 키를 추가하여 컴포넌트 재생성 강제
          onSubmit={handleJournalSubmit}
          initialData={selectedJournal}
          journalHistory={journals}
          onCancel={() => {
            setCurrentView('list');
            setSelectedJournal(null);
          }}
        />
      </PageShell>
    );
  }

  if (currentView === 'memoList') {
    return (
      <PageShell tickerCompact={tickerCompact}>
        <MemoList
          journals={journals}
          onBack={() => setCurrentView('list')}
          onJournalClick={handleJournalClick}
        />
      </PageShell>
    );
  }

  return (
      <PageShell
      header={(
      <header className="terminal-header sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6">
          <button type="button" className="flex min-w-0 items-center gap-3 rounded-md text-left" onClick={() => setCurrentView('list')} aria-label="투자 일지 대시보드로 이동">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-400 text-stone-950">
              <TrendingUp className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-mono text-sm font-semibold tracking-tight text-stone-100">J2W INVESTMENT</span>
              <span className="hidden text-xs text-stone-500 sm:block">빛의경제 투자 매매일지</span>
            </span>
          </button>

          <Button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11 text-stone-300 hover:bg-stone-800 md:hidden"
            aria-label={mobileMenuOpen ? '메뉴 닫기' : '메뉴 열기'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </Button>

          <nav className="hidden items-center gap-1 md:flex" aria-label="주요 메뉴">
            <Button type="button" onClick={handleGoToPublicSearch} variant="ghost" className="min-h-11 text-stone-400 hover:bg-stone-800 hover:text-stone-100">
              <Search className="mr-2 h-4 w-4" aria-hidden="true" />사용자 검색
            </Button>
            <Button type="button" onClick={handleGoToMarketAnalysis} variant="ghost" className="min-h-11 text-stone-400 hover:bg-stone-800 hover:text-stone-100">
              시장분석
            </Button>
            <Button type="button" onClick={() => setCurrentView('profile')} variant="ghost" size="icon" className="min-h-11 min-w-11 text-stone-400 hover:bg-stone-800 hover:text-stone-100" aria-label="프로필 설정">
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="mx-2 hidden max-w-40 truncate text-xs text-stone-500 lg:inline">{userProfile?.nickname || user.email}</span>
            <Button type="button" onClick={() => void signOut()} variant="ghost" size="icon" className="min-h-11 min-w-11 text-stone-500 hover:bg-rose-950/40 hover:text-rose-300" aria-label="로그아웃">
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button type="button" onClick={() => { setSelectedJournal(null); setCurrentView('form'); }} className="ml-2 min-h-11 rounded-md bg-amber-400 px-4 font-semibold text-stone-950 hover:bg-amber-300">
              <PlusCircle className="mr-2 h-4 w-4" aria-hidden="true" />새 일지 작성
            </Button>
          </nav>
        </div>

        {mobileMenuOpen ? (
          <nav id="mobile-navigation" className="absolute left-0 w-full border-t border-stone-800 bg-[#10110f] p-3 shadow-2xl md:hidden" aria-label="모바일 메뉴">
            <div className="mb-2 truncate px-3 py-2 text-xs text-stone-500">{userProfile?.nickname || user.email}</div>
            <div className="grid gap-1">
              <Button type="button" onClick={() => { setSelectedJournal(null); setCurrentView('form'); setMobileMenuOpen(false); }} className="min-h-11 justify-start rounded-md bg-amber-400 font-semibold text-stone-950 hover:bg-amber-300">
                <PlusCircle className="mr-2 h-4 w-4" aria-hidden="true" />새 일지 작성
              </Button>
              <Button type="button" onClick={handleGoToMarketAnalysis} variant="ghost" className="min-h-11 justify-start text-stone-300 hover:bg-stone-800">오늘의 시장분석</Button>
              <Button type="button" onClick={handleGoToPublicSearch} variant="ghost" className="min-h-11 justify-start text-stone-300 hover:bg-stone-800"><Search className="mr-2 h-4 w-4" aria-hidden="true" />사용자 검색</Button>
              <Button type="button" onClick={() => { setCurrentView('profile'); setMobileMenuOpen(false); }} variant="ghost" className="min-h-11 justify-start text-stone-300 hover:bg-stone-800"><Settings className="mr-2 h-4 w-4" aria-hidden="true" />프로필 설정</Button>
              <Button type="button" onClick={() => void signOut()} variant="ghost" className="min-h-11 justify-start text-rose-300 hover:bg-rose-950/40"><LogOut className="mr-2 h-4 w-4" aria-hidden="true" />로그아웃</Button>
            </div>
          </nav>
        ) : null}
      </header>
      )}
      tickerCompact={tickerCompact}
      hasHeader
      headerHidden={headerHidden}
      tickerHidden={mobileMenuOpen}
    >
      
      <main id="main-content" className="mx-auto w-full max-w-[1440px] space-y-6 px-3 py-5 sm:px-6 sm:py-8">
        <Suspense fallback={<div className="terminal-panel flex min-h-64 items-center justify-center font-mono text-sm text-stone-400" role="status">LOADING DASHBOARD…</div>}>
        <section className="terminal-panel overflow-hidden" aria-label="계정 자산 요약">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div>
              <div className="terminal-kicker">PORTFOLIO / LIVE LEDGER</div>
              <h1 className="mt-1 text-lg font-semibold text-stone-100">투자 대시보드</h1>
            </div>
            <div className="flex items-center gap-3 font-mono text-xs text-stone-500">
              <span>{sessionDate}</span>
              <span className="flex items-center gap-1.5 text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />SYNCED</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-px border-t border-stone-800 bg-stone-800 md:grid-cols-3 xl:grid-cols-6">
            <div className="bg-[#171815] p-4">
              <div className="flex items-center gap-1.5 text-xs text-stone-500"><Wallet className="h-3.5 w-3.5" aria-hidden="true" />총 자산</div>
              <div className="terminal-number mt-2 truncate text-lg font-semibold text-stone-100" title={formatKoreanCurrency(assetSnapshot.total)}>{formatKoreanCurrency(assetSnapshot.total)}</div>
            </div>
            <div className="bg-[#171815] p-4">
              <div className="text-xs text-stone-500">직전 일지 대비</div>
              <div className={`terminal-number mt-2 text-lg font-semibold ${assetDelta > 0 ? 'text-red-300' : assetDelta < 0 ? 'text-blue-300' : 'text-stone-300'}`}>
                {previousJournal ? `${assetDelta > 0 ? '+' : ''}${formatKoreanCurrency(assetDelta)}` : '—'}
              </div>
            </div>
            <div className="bg-[#171815] p-4">
              <div className="text-xs text-stone-500">현금 비중</div>
              <div className="terminal-number mt-2 text-lg font-semibold text-stone-100">{cashRatio.toFixed(1)}%</div>
            </div>
            <div className="bg-[#171815] p-4">
              <div className="flex items-center gap-1.5 text-xs text-stone-500"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />최대 자산군</div>
              <div className="mt-2 truncate text-sm font-semibold text-stone-100">{assetSnapshot.topBucket} <span className="terminal-number text-stone-400">{assetSnapshot.concentration.toFixed(1)}%</span></div>
            </div>
            <div className="bg-[#171815] p-4">
              <div className="text-xs text-stone-500">FEAR & GREED</div>
              <div className="terminal-number mt-2 text-lg font-semibold text-amber-300">{latestJournal?.psychologyCheck?.fearGreedIndex ?? '—'}</div>
            </div>
            <div className="bg-[#171815] p-4">
              <div className="flex items-center gap-1.5 text-xs text-stone-500"><Layers className="h-3.5 w-3.5" aria-hidden="true" />보유 종목</div>
              <div className="terminal-number mt-2 text-lg font-semibold text-stone-100">{holdingsCount}<span className="ml-1 text-xs font-normal text-stone-500">POSITIONS</span></div>
            </div>
          </div>
          <div className="border-t border-stone-800 px-4 py-2 font-mono text-[11px] text-stone-500">
            LAST ENTRY / {latestJournal?.date || 'NO DATA'} · {journals.length} JOURNALS
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
          <div className="min-w-0">
            <AssetChangeChart onPointClick={handleChartPointClick} onViewMemos={() => setCurrentView('memoList')} />
          </div>
          <aside className="min-w-0 space-y-4">
            <DashboardTodoList userId={user?.id} />
            <div className="terminal-panel p-4">
              <div className="terminal-kicker">TODAY SIGNAL / PRINCIPLE</div>
              <div className="mt-3 text-sm font-semibold text-amber-300">{todaySignal.name}</div>
              <p className="mt-2 text-sm leading-6 text-stone-400">{todaySignal.quote}</p>
            </div>
          </aside>
        </div>

        <RiskSnapshot journal={latestJournal} exchangeRate={exchangeRate} extraContent={stanceAndReflectionCards} />
        <ScenarioTracker />
        <JournalList
          journals={journals}
          onJournalClick={handleJournalClick}
          onEdit={(journal) => { setSelectedJournal(journal); setCurrentView('form'); }}
          onDelete={(id) => {
            if (window.confirm('정말로 이 일지를 삭제하시겠습니까?')) void handleJournalDelete(id);
          }}
          onCreate={() => { setSelectedJournal(null); setCurrentView('form'); }}
        />
        </Suspense>
      </main>
    </PageShell>
  );
}

export default Index;
