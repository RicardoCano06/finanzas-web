import { createContext, use, type ReactNode } from 'react';
import type { FinanceSnapshot, Uuid } from '../domain/types.ts';
import type { FinanceRepositoryPort } from './ports.ts';

export interface FinanceContextValue {
  snapshot: FinanceSnapshot;
  userId: Uuid;
  repository: FinanceRepositoryPort;
  reload: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ value, children }: { value: FinanceContextValue; children: ReactNode }) {
  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

/** React 19: use() en lugar de useContext. */
export function useFinance(): FinanceContextValue {
  const v = use(FinanceContext);
  if (!v) throw new Error('useFinance debe usarse dentro de <FinanceProvider>');
  return v;
}
