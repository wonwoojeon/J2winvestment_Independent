import type { IndicatorKey, PsychologyCheck } from '@/types/investment';

type ProvenanceMap = PsychologyCheck['indicatorProvenance'];

interface IndicatorProvenanceProps {
  indicatorKey: IndicatorKey;
  provenance?: ProvenanceMap;
  psychologyCheck?: PsychologyCheck;
  requestedDate: string;
  periodic?: boolean;
  valuePresent?: boolean;
}

export const IndicatorProvenance = ({
  indicatorKey,
  provenance,
  psychologyCheck,
  requestedDate,
  periodic = false,
  valuePresent = false,
}: IndicatorProvenanceProps) => {
  const indicatorProvenance = provenance?.[indicatorKey] ?? psychologyCheck?.indicatorProvenance?.[indicatorKey];

  if (!indicatorProvenance) {
    if (!valuePresent) return null;

    return (
      <div
        data-testid="indicator-provenance"
        className="mt-1 min-w-0 break-words font-mono text-[11px] leading-4 text-stone-500"
      >
        저장된 값 · 기준일 미기록
      </div>
    );
  }

  const { effectiveDate, source } = indicatorProvenance;
  if (effectiveDate > requestedDate) return null;

  const dateStatus = effectiveDate === requestedDate
    ? '기준일 데이터'
    : periodic
      ? '이전 발표'
      : '직전 거래일';

  return (
    <div
      data-testid="indicator-provenance"
      className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 break-words font-mono text-[11px] leading-4 text-stone-500"
    >
      <span className="min-w-0 break-words">{source} · 실제 기준일 {effectiveDate}</span>
      <span
        className={`inline-flex max-w-full shrink-0 items-center rounded border px-1.5 py-0.5 font-sans text-[10px] leading-3 ${
          dateStatus === '기준일 데이터'
            ? 'border-stone-700 bg-stone-900/60 text-stone-400'
            : 'border-emerald-900/70 bg-emerald-950/30 text-emerald-400'
        }`}
      >
        {dateStatus}
      </span>
    </div>
  );
};

export default IndicatorProvenance;
