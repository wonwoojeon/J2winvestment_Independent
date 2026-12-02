import React, { ReactNode } from 'react';

interface AppTopStackProps {
  header?: ReactNode;
  ticker: ReactNode;
  compact?: boolean;
  headerHidden?: boolean;
  tickerHidden?: boolean;
}

export const AppTopStack: React.FC<AppTopStackProps> = ({ header, ticker, tickerHidden = false }) => (
  <>
    {header}
    {tickerHidden ? null : (
      <div data-testid="floating-verse-ticker" className="verse-strip">
        <div className="mx-auto w-full max-w-[1440px] px-3 sm:px-6">{ticker}</div>
      </div>
    )}
  </>
);
