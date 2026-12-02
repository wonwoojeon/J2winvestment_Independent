import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { LoaderCircle, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { searchKoreanStocks, type KoreanStockSearchResult } from '@/lib/api';

interface KoreanStockSearchProps {
  id: string;
  name: string;
  value: string;
  placeholder?: string;
  className?: string;
  onValueChange: (value: string) => void;
  onSelect: (result: KoreanStockSearchResult) => void;
  onBlur: () => void;
}

export function KoreanStockSearch({
  id,
  name,
  value,
  placeholder = '종목명 또는 코드 (예: 삼성전자)',
  className = '',
  onValueChange,
  onSelect,
  onBlur,
}: KoreanStockSearchProps) {
  const listboxId = `${id}-results`;
  const optionIdPrefix = useId();
  const abortRef = useRef<AbortController | null>(null);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<KoreanStockSearchResult[]>([]);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    abortRef.current?.abort();
    const query = value.trim();
    if (!focused || !open || !query) {
      setLoading(false);
      setError('');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const items = await searchKoreanStocks(query, controller.signal);
        if (controller.signal.aborted) return;
        setResults(items);
        setActiveIndex(items.length > 0 ? 0 : -1);
      } catch (caught) {
        if (controller.signal.aborted) return;
        setResults([]);
        setError(caught instanceof Error ? caught.message : '종목 검색에 실패했습니다.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [focused, open, value]);

  const choose = (result: KoreanStockSearchResult) => {
    onSelect(result);
    setResults([]);
    setOpen(false);
    setActiveIndex(-1);
    setError('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (results.length === 0) return;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((current) => (current + direction + results.length) % results.length);
      return;
    }
    if (event.key === 'Enter' && open && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
      return;
    }
    if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className="relative min-w-0">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" aria-hidden="true" />
      <Input
        id={id}
        name={name}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && activeIndex >= 0 ? `${optionIdPrefix}-${activeIndex}` : undefined}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onValueChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => {
          setFocused(true);
          if (value.trim()) setOpen(true);
        }}
        onBlur={() => {
          setFocused(false);
          setOpen(false);
          setActiveIndex(-1);
          onBlur();
        }}
        onKeyDown={handleKeyDown}
        className={`${className} pl-9`}
        spellCheck={false}
      />
      {open && value.trim() ? (
        <div className="absolute left-0 right-0 top-[calc(100%+0.375rem)] z-40 overflow-hidden rounded-md border border-emerald-900/80 bg-[#08110b] shadow-2xl">
          <div className="flex min-h-8 items-center justify-between border-b border-stone-800 px-3 py-1.5 font-mono text-[11px] text-emerald-500">
            <span>KRX / 종목 검색</span>
            {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-label="검색 중" /> : <span>{results.length}개</span>}
          </div>
          <div id={listboxId} role="listbox" aria-label="한국 주식 검색 결과" className="max-h-72 overflow-y-auto overscroll-contain">
            {results.map((result, index) => (
              <button
                key={`${result.market}-${result.code}`}
                id={`${optionIdPrefix}-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={`flex min-h-14 w-full items-center justify-between gap-3 border-b border-stone-800/70 px-3 py-2 text-left last:border-0 ${
                  index === activeIndex ? 'bg-emerald-950/60 text-emerald-200' : 'text-stone-200 hover:bg-emerald-950/30'
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(result)}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{result.name}</span>
                  <span className="mt-0.5 block font-mono text-xs text-emerald-500">{result.code}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-stone-500">{result.market}</span>
              </button>
            ))}
            {!loading && !error && results.length === 0 ? (
              <div className="px-3 py-4 text-sm text-stone-400">검색 결과가 없습니다. 회사명이나 6자리 코드를 확인해 주세요.</div>
            ) : null}
            {error ? <div className="px-3 py-4 text-sm text-rose-300" role="alert">{error}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default KoreanStockSearch;
