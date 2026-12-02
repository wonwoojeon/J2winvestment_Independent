import { useEffect, useState } from 'react';
import type { InvestmentJournal } from '../types/investment';
import { deleteJournal as deleteStoredJournal, getJournals, saveJournal } from '../lib/storage';

export interface ChartData {
  date: string;
  totalAssets: number;
  monthlyInvestment: number;
}

/** Legacy local-storage adapter retained for older components. */
export const useInvestmentData = () => {
  const [journals, setJournals] = useState<InvestmentJournal[]>([]);
  const [chartData, setChartData] = useState<ChartData[]>([]);

  useEffect(() => {
    setJournals(getJournals());
  }, []);

  useEffect(() => {
    setChartData(
      [...journals]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((journal) => ({
          date: journal.date,
          totalAssets: journal.totalAssets,
          monthlyInvestment: 0,
        })),
    );
  }, [journals]);

  const save = (journal: InvestmentJournal) => {
    saveJournal(journal);
    setJournals(getJournals());
  };

  const remove = (id: string) => {
    deleteStoredJournal(id);
    setJournals(getJournals());
  };

  const getAssetDistribution = () => {
    const latest = journals[0];
    if (!latest) return [];
    return [
      ...latest.foreignStocks,
      ...latest.domesticStocks,
      ...latest.cryptocurrency,
    ].map((asset) => ({
      name: asset.symbol,
      value: asset.quantity * asset.price,
      percentage: 0,
    }));
  };

  return {
    journals,
    chartData,
    addJournal: save,
    updateJournal: save,
    deleteJournal: remove,
    getAssetDistribution,
    getTotalAssetValue: () => journals[0]?.totalAssets ?? 0,
  };
};
