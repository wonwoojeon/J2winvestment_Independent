import React, { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import Index from './pages/Index.tsx';

const MarketAnalysisPage = lazy(() => import('./pages/MarketAnalysisPage.tsx'));
const AuthCallback = lazy(() => import('./pages/AuthCallback.tsx'));
const NotFound = lazy(() => import('./pages/NotFound.tsx'));

const RouteFallback = () => (
  <div className="flex min-h-screen items-center justify-center bg-[#10110f] text-stone-300" role="status" aria-live="polite">
    <div className="text-center">
      <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-stone-700 border-t-amber-400" aria-hidden="true" />
      <p className="font-mono text-sm">LOADING TERMINAL…</p>
    </div>
  </div>
);

function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/market-analysis" element={<MarketAnalysisPage />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

export default App;
