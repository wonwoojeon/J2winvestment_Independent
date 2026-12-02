import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { MessageSquare, ArrowLeft, Calendar, Quote } from 'lucide-react';
import { InvestmentJournal } from '../types/investment';
import { getImportantMemoTag, getMemoText } from '@/utils/memo';

interface MemoListProps {
  journals: InvestmentJournal[];
  onBack: () => void;
  onJournalClick: (journal: InvestmentJournal) => void;
}

export const MemoList: React.FC<MemoListProps> = ({ journals, onBack, onJournalClick }) => {
  // 메모나 시장 이슈가 있는 일지만 필터링
  const memoJournals = journals.filter(j => getMemoText(j.memo) || j.marketIssues);

  return (
    <div className="container mx-auto max-w-4xl p-2 sm:p-4">
      <Button 
        variant="ghost" 
        onClick={onBack}
        className="mb-3 pl-0 text-stone-400 hover:bg-emerald-950/30 hover:text-emerald-200"
      >
        <ArrowLeft className="h-4 w-4 mr-2" />
        돌아가기
      </Button>

      <Card className="rounded-lg border border-stone-800 bg-[#0c120e] shadow-none">
        <CardHeader className="border-b border-stone-800 bg-[#101711] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base text-stone-100">
              <MessageSquare className="h-5 w-5 text-emerald-500" />
              투자 메모 전체보기
            </CardTitle>
            <span className="text-sm text-stone-500">
              총 <span className="font-mono tabular-nums text-emerald-300">{memoJournals.length}</span>개의 기록
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <ScrollArea className="h-[calc(100vh-250px)]">
            <div className="divide-y divide-stone-800">
              {memoJournals.length === 0 ? (
                <div className="py-20 text-center text-stone-500 flex flex-col items-center gap-4">
                  <div className="flex h-16 w-16 items-center justify-center rounded-md border border-stone-800 bg-[#080d0a]">
                    <MessageSquare className="h-8 w-8 opacity-20" />
                  </div>
                  <p>작성된 메모가 없습니다.</p>
                </div>
              ) : (
                memoJournals.map((journal) => {
                  const memoText = getMemoText(journal.memo);
                  const importantTag = getImportantMemoTag(journal.memo);
                  return (
                  <div 
                    key={journal.id} 
                    className="group cursor-pointer p-3 transition-colors hover:bg-[#101711] sm:p-4"
                    onClick={() => onJournalClick(journal)}
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <div className="flex items-center gap-2 rounded-md border border-stone-700 bg-[#080d0a] px-3 py-1">
                        <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-stone-300 font-mono text-sm">
                          {new Date(journal.date).toLocaleDateString('ko-KR', { 
                            year: 'numeric', 
                            month: 'long', 
                            day: 'numeric', 
                            weekday: 'long' 
                          })}
                        </span>
                      </div>
                      <div className="flex-1 h-px bg-stone-800/50 group-hover:bg-stone-700/50 transition-colors" />
                    </div>
                    
                    <div className="grid gap-4 md:grid-cols-2">
                      {memoText && (
                        <div className={`rounded-md border border-stone-800 bg-[#080d0a] p-3 hover:border-emerald-700 transition-colors ${!journal.marketIssues ? 'md:col-span-2' : ''}`}>
                          <div className="flex items-center gap-2 mb-3">
                            <Quote className="h-4 w-4 text-emerald-500 opacity-50" />
                            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">My Memo</span>
                          </div>
                          {importantTag && (
                            <div className="text-emerald-300 text-xs font-semibold mb-2">#{importantTag}</div>
                          )}
                          <p className="whitespace-pre-wrap break-words text-base leading-7 text-stone-300">
                            {memoText}
                          </p>
                        </div>
                      )}
                      
                      {journal.marketIssues && (
                        <div className={`rounded-md border border-stone-800 bg-[#080d0a] p-3 hover:border-emerald-700 transition-colors ${!memoText ? 'md:col-span-2' : ''}`}>
                          <div className="flex items-center gap-2 mb-3">
                            <Quote className="h-4 w-4 text-emerald-500 opacity-50" />
                            <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Market Issues</span>
                          </div>
                          <p className="whitespace-pre-wrap break-words text-base leading-7 text-stone-300">
                            {journal.marketIssues}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
};
