import { useState, type FocusEvent } from 'react';
import { Pause, Play } from 'lucide-react';
import { SCRIPTURE_VERSES, type ScriptureVerse } from '@/lib/scriptureVerses';

type ScriptureTickerProps = {
  className?: string;
};

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }

  return shuffled;
}

function CrossIcon() {
  return (
    <svg
      className="h-4 w-3 shrink-0 text-[#79ff9f]"
      viewBox="0 0 20 26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="square"
      aria-hidden="true"
    >
      <path d="M10 1v24 M3 8h14" />
    </svg>
  );
}

function VerseGroup({ verses, ariaHidden = false }: { verses: ScriptureVerse[]; ariaHidden?: boolean }) {
  return (
    <div className="flex shrink-0 items-center" aria-hidden={ariaHidden || undefined}>
      {verses.map((verse) => (
        <span
          key={verse.reference}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap px-5 font-mono sm:px-7"
        >
          <CrossIcon />
          <span className="text-xs leading-none text-[#9dffb8] [text-shadow:0_0_7px_rgba(74,255,137,0.5)] sm:text-[13px]">
            {verse.text}
          </span>
          <cite className="text-xs not-italic leading-none text-[#4ee67e] [text-shadow:0_0_6px_rgba(74,255,137,0.4)] sm:text-[13px]">
            {verse.reference}
          </cite>
        </span>
      ))}
    </div>
  );
}

export function ScriptureTicker({ className = '' }: ScriptureTickerProps) {
  const [verses] = useState<ScriptureVerse[]>(() => fisherYatesShuffle(SCRIPTURE_VERSES));
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocusWithin, setHasFocusWithin] = useState(false);
  const isPaused = isManuallyPaused || isHovered || hasFocusWithin;

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setHasFocusWithin(false);
    }
  };

  return (
    <section
      data-testid="dashboard-verse-ticker"
      className={`flex min-h-11 items-center overflow-hidden border-y border-[#164c2a] bg-[#03130a] ${className}`}
      aria-label="성경구절 전광판"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setHasFocusWithin(true)}
      onBlur={handleBlur}
    >
      <div className="hidden h-11 shrink-0 items-center gap-2 border-r border-[#164c2a] px-4 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#79ff9f] sm:flex">
        <CrossIcon />
        <span>SCRIPTURE FEED</span>
      </div>

      <div className="scripture-ticker-viewport relative flex h-11 min-w-0 flex-1 items-center overflow-hidden">
        <div
          className={`scripture-ticker-track flex w-max items-center ${isPaused ? 'scripture-ticker-paused' : ''}`}
          style={{ animationDuration: '214.285714s' }}
        >
          <VerseGroup verses={verses} />
          <VerseGroup verses={verses} ariaHidden />
        </div>
      </div>

      <button
        type="button"
        className="flex h-11 min-h-11 w-11 min-w-11 shrink-0 items-center justify-center border-l border-[#164c2a] text-[#79ff9f] transition-colors hover:bg-[#0a2915] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#79ff9f]"
        aria-label={isManuallyPaused ? '성경구절 전광판 재생' : '성경구절 전광판 일시정지'}
        aria-pressed={isManuallyPaused}
        title={isManuallyPaused ? '재생' : '일시정지'}
        onClick={() => setIsManuallyPaused((paused) => !paused)}
      >
        {isManuallyPaused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
      </button>
    </section>
  );
}

export default ScriptureTicker;
