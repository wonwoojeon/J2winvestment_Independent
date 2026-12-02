export const parseNumberInputValue = (value: string): number => {
  const trimmed = value.trim();
  if (!trimmed) return 0;

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const formatZeroableNumberInput = (value: number | null | undefined): string => {
  if (value == null || Number.isNaN(value) || value === 0) {
    return '';
  }

  return String(value);
};

export const journalFormTone = {
  pageShell: 'min-h-screen bg-transparent pb-28 text-stone-200 sm:pb-20',
  stickyHeader: 'border-b border-stone-800 bg-[#10110f]/95 backdrop-blur-md',
  panel: 'rounded-lg border border-stone-800 bg-[#171815] text-stone-100 shadow-none',
  subPanel: 'min-w-0 overflow-hidden rounded-lg border border-stone-800 bg-[#171815]',
  input:
    'min-h-11 rounded-md border-stone-700 bg-[#10110f] text-base text-stone-100 placeholder:text-stone-500 focus-visible:border-amber-400 focus-visible:ring-amber-400/20',
  readOnlyInput: 'min-h-11 rounded-md border-stone-800 bg-[#10110f] font-mono font-semibold text-amber-300',
  label: 'text-xs font-medium text-stone-400',
  sectionTitle: 'text-stone-100',
  helperText: 'text-sm text-stone-400',
  checklistInput:
    'min-h-11 rounded-none border-0 border-b border-stone-700 bg-transparent px-0 text-base text-stone-100 placeholder:text-stone-500 focus:ring-0',
  assetValue: 'rounded bg-[#10110f] px-2 py-2 text-right font-mono text-sm text-stone-100',
  outlineButton:
    'min-h-11 rounded-md border-stone-700 text-stone-300 hover:bg-stone-800 hover:text-amber-300',
  checkbox: 'h-5 w-5 rounded border-stone-600 bg-[#10110f]',
} as const;
