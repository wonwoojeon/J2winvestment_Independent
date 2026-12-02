import { useState } from 'react';
import { CalendarDays, ChevronDown, Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { InvestmentJournal } from '@/types/investment';
import { getMemoPreview } from '@/utils/memo';

const PAGE_SIZE = 12;
const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const numberFormatter = new Intl.NumberFormat('ko-KR');
const assetFormatter = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 0,
});

export interface JournalListProps {
  journals: InvestmentJournal[];
  onJournalClick: (journal: InvestmentJournal) => void;
  onEdit: (journal: InvestmentJournal) => void;
  onDelete: (id: string) => void;
  onCreate: () => void;
  className?: string;
}

const formatDate = (date: string) => {
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime()) ? '날짜 미상' : dateFormatter.format(parsedDate);
};

const getHoldingCount = (journal: InvestmentJournal) =>
  (journal.foreignStocks?.length ?? 0) +
  (journal.domesticStocks?.length ?? 0) +
  (journal.cryptocurrency?.length ?? 0);

const getFearGreedStatus = (value: number) => {
  if (value <= 24) return { label: value <= 10 ? '극공포' : '공포', className: 'text-blue-400' };
  if (value >= 75) return { label: value >= 90 ? '극탐욕' : '탐욕', className: 'text-red-400' };
  return { label: '중립', className: 'text-zinc-300' };
};

function FearGreedValue({ journal }: { journal: InvestmentJournal }) {
  const value = journal.psychologyCheck?.fearGreedIndex;

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return <span className="text-zinc-600">—</span>;
  }

  const status = getFearGreedStatus(value);
  return (
    <span className={cn('inline-flex items-baseline gap-1.5 tabular-nums', status.className)}>
      <span className="font-medium">{numberFormatter.format(value)}</span>
      <span className="text-xs font-normal">{status.label}</span>
    </span>
  );
}

function JournalPreview({ journal }: { journal: InvestmentJournal }) {
  const memo = getMemoPreview(journal.memo, 120);
  const trades = journal.trades?.trim();

  if (!memo && !trades) return <span className="text-zinc-600">—</span>;

  return (
    <div className="min-w-0 space-y-1.5">
      {memo && (
        <p className="truncate break-words text-zinc-300" title={memo}>
          <span className="mr-1.5 text-zinc-500">메모</span>
          {memo}
        </p>
      )}
      {trades && (
        <p className="truncate break-words text-zinc-300" title={trades}>
          <span className="mr-1.5 text-zinc-500">매매</span>
          {trades}
        </p>
      )}
    </div>
  );
}

export function JournalList({
  journals,
  onJournalClick,
  onEdit,
  onDelete,
  onCreate,
  className,
}: JournalListProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const visibleJournals = journals.slice(0, visibleCount);
  const hasMore = visibleJournals.length < journals.length;

  if (journals.length === 0) {
    return (
      <section
        className={cn(
          'w-full min-w-0 rounded-lg border border-zinc-800 bg-[#0b0b0c] px-5 py-12 text-center font-sans text-zinc-100 sm:px-8',
          className,
        )}
      >
        <CalendarDays className="mx-auto h-10 w-10 text-green-400" aria-hidden="true" />
        <h2 className="mt-4 text-lg font-semibold">아직 작성된 일지가 없습니다</h2>
        <p className="mt-2 break-words text-sm leading-6 text-zinc-400">
          첫 투자 일지를 기록하고 자산과 심리 지표의 변화를 추적해 보세요.
        </p>
        <Button
          type="button"
          onClick={onCreate}
          className="mt-6 h-11 rounded-md bg-green-400 px-5 text-zinc-950 hover:bg-green-300 focus-visible:ring-green-400 focus-visible:ring-offset-[#0b0b0c]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          첫 일지 작성
        </Button>
      </section>
    );
  }

  return (
    <section className={cn('w-full min-w-0 max-w-full font-sans text-zinc-100', className)}>
      <div className="mb-4 flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold tracking-tight">투자 일지</h2>
          <p className="mt-1 text-xs tabular-nums text-zinc-500">총 {numberFormatter.format(journals.length)}개</p>
        </div>
        <Button
          type="button"
          onClick={onCreate}
          className="h-11 shrink-0 rounded-md bg-green-400 px-4 text-zinc-950 hover:bg-green-300 focus-visible:ring-green-400 focus-visible:ring-offset-[#0b0b0c]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          새 일지
        </Button>
      </div>

      <div className="space-y-3 md:hidden">
        {visibleJournals.map((journal) => {
          const dateLabel = formatDate(journal.date);
          const holdingCount = getHoldingCount(journal);
          const assetLabel = `${assetFormatter.format(journal.totalAssets)}원`;

          return (
            <article key={journal.id} className="min-w-0 overflow-hidden rounded-lg border border-zinc-800 bg-[#0b0b0c]">
              <button
                type="button"
                onClick={() => onJournalClick(journal)}
                aria-label={`${dateLabel} 일지 보기`}
                className="block min-h-11 w-full min-w-0 p-4 text-left transition-colors hover:bg-[#141416] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-green-400"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <time dateTime={journal.date} className="min-w-0 break-words text-sm font-medium tabular-nums text-zinc-100">
                    {dateLabel}
                  </time>
                  <Eye className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4">
                  <div className="col-span-2 min-w-0">
                    <dt className="text-xs text-zinc-500">총자산</dt>
                    <dd className="mt-1 truncate text-base font-semibold tabular-nums text-zinc-100" title={assetLabel}>
                      {assetLabel}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-zinc-500">Fear &amp; Greed</dt>
                    <dd className="mt-1 min-h-5 text-sm">
                      <FearGreedValue journal={journal} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-zinc-500">보유종목</dt>
                    <dd className="mt-1 text-sm font-medium tabular-nums text-zinc-200">
                      {numberFormatter.format(holdingCount)}개
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 min-w-0 border-t border-zinc-800 pt-3 text-xs leading-5">
                  <JournalPreview journal={journal} />
                </div>
              </button>

              <div className="grid grid-cols-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => onEdit(journal)}
                  aria-label={`${dateLabel} 일지 수정`}
                  className="inline-flex h-11 min-w-0 items-center justify-center gap-2 border-r border-zinc-800 text-sm text-zinc-300 transition-colors hover:bg-[#141416] hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-green-400"
                >
                  <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                  수정
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(journal.id)}
                  aria-label={`${dateLabel} 일지 삭제`}
                  className="inline-flex h-11 min-w-0 items-center justify-center gap-2 text-sm text-red-400 transition-colors hover:bg-[#1a1112] hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-400"
                >
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  삭제
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="hidden overflow-hidden rounded-lg border border-zinc-800 bg-[#0b0b0c] md:block">
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <caption className="sr-only">투자 일지 목록</caption>
          <colgroup>
            <col className="w-[16%]" />
            <col className="w-[18%]" />
            <col className="w-[13%]" />
            <col className="w-[11%]" />
            <col />
            <col className="w-[164px]" />
          </colgroup>
          <thead className="bg-[#141416] text-xs font-medium text-zinc-500">
            <tr className="border-b border-zinc-800">
              <th scope="col" className="px-4 py-3">날짜</th>
              <th scope="col" className="px-4 py-3 text-right">총자산</th>
              <th scope="col" className="px-4 py-3">F&amp;G</th>
              <th scope="col" className="px-4 py-3 text-right">보유종목</th>
              <th scope="col" className="px-4 py-3">메모 / 매매 미리보기</th>
              <th scope="col" className="px-4 py-3 text-center">작업</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {visibleJournals.map((journal) => {
              const dateLabel = formatDate(journal.date);
              const holdingCount = getHoldingCount(journal);
              const assetLabel = `${assetFormatter.format(journal.totalAssets)}원`;

              return (
                <tr key={journal.id} className="transition-colors hover:bg-[#111113]">
                  <td className="px-4 py-2 align-middle">
                    <button
                      type="button"
                      onClick={() => onJournalClick(journal)}
                      className="inline-flex min-h-11 max-w-full items-center rounded-md text-left font-medium text-zinc-200 hover:text-green-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-400"
                    >
                      <time dateTime={journal.date} className="truncate tabular-nums">{dateLabel}</time>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right align-middle tabular-nums text-zinc-200">
                    <span className="block truncate" title={assetLabel}>{assetLabel}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 align-middle">
                    <FearGreedValue journal={journal} />
                  </td>
                  <td className="px-4 py-3 text-right align-middle tabular-nums text-zinc-300">
                    {numberFormatter.format(holdingCount)}개
                  </td>
                  <td className="min-w-0 px-4 py-3 align-middle text-xs leading-5">
                    <JournalPreview journal={journal} />
                  </td>
                  <td className="px-3 py-2 align-middle">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onJournalClick(journal)}
                        aria-label={`${dateLabel} 일지 보기`}
                        title="일지 보기"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-[#1c1c1f] hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-400"
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(journal)}
                        aria-label={`${dateLabel} 일지 수정`}
                        title="일지 수정"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-[#1c1c1f] hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-400"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(journal.id)}
                        aria-label={`${dateLabel} 일지 삭제`}
                        title="일지 삭제"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-red-400 transition-colors hover:bg-[#1a1112] hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-5 flex flex-col items-center gap-3">
        <p className="text-xs tabular-nums text-zinc-500" aria-live="polite">
          {numberFormatter.format(visibleJournals.length)} / {numberFormatter.format(journals.length)}개 표시
        </p>
        {hasMore && (
          <Button
            type="button"
            variant="outline"
            onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            className="h-11 rounded-md border-zinc-700 bg-[#111113] px-5 text-zinc-200 hover:bg-[#1c1c1f] hover:text-zinc-100 focus-visible:ring-green-400 focus-visible:ring-offset-[#0b0b0c]"
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
            더 보기
          </Button>
        )}
      </div>
    </section>
  );
}
