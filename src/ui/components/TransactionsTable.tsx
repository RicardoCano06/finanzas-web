import { useEffect, useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { Account, Category, Transaction, TransactionType } from '../../domain/types.ts';
import { Money } from './Money.tsx';
import { Button } from './Button.tsx';
import { useMediaQuery } from '../useMediaQuery.ts';
import { formatDatePY } from '../../domain/formatters.ts';

export const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Ingreso', expense: 'Gasto', transfer: 'Transferencia', savings_contribution: 'Ahorro a meta',
  receivable_outflow: 'Gasto compartido', receivable_repayment: 'Reembolso cobrado',
};

const PAGE_SIZE = 50;

function amountTone(type: TransactionType): string {
  if (type === 'income' || type === 'receivable_repayment') return 'text-[var(--semantic-positive)]';
  if (type === 'expense' || type === 'receivable_outflow') return 'text-[var(--semantic-negative)]';
  return 'text-[var(--ink-primary)]';
}

interface TransactionsTableProps {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  privacy: boolean;
  onEdit?: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
  ariaLabel?: string;
  emptyLabel?: string;
}

/** Tabla financiera densa en PC y tarjetas compactas en móvil. Pagina de a 50 filas. */
export function TransactionsTable({ transactions, accounts, categories, privacy, onEdit, onDelete, ariaLabel = 'Movimientos', emptyLabel = 'Sin movimientos.' }: TransactionsTableProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const hasActions = Boolean(onEdit || onDelete);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [transactions]);

  if (transactions.length === 0) {
    return <p className="rounded-md border border-dashed border-[var(--border-hairline)] px-3 py-8 text-center text-sm text-[var(--ink-secondary)]">{emptyLabel}</p>;
  }

  const visibleTransactions = transactions.slice(0, visibleCount);
  const hasMore = transactions.length > visibleTransactions.length;

  return (
    <>
      {isDesktop ? (
        <div className="overflow-x-auto" role="region" aria-label={ariaLabel} tabIndex={0}>
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <caption className="sr-only">{ariaLabel}</caption>
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-left text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <th scope="col" className="py-2 pl-1 pr-3 font-medium">Fecha</th>
                <th scope="col" className="px-3 py-2 font-medium">Concepto</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Monto</th>
                {hasActions ? <th scope="col" className="py-2 pl-3 font-medium"><span className="sr-only">Acciones</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {visibleTransactions.map((tx) => {
                const meta = [
                  tx.category_id ? (categoryNames.get(tx.category_id) ?? '—') : null,
                  (accountNames.get(tx.account_id) ?? '—') + (tx.destination_account_id ? ' → ' + (accountNames.get(tx.destination_account_id) ?? '—') : ''),
                  tx.tags.length ? tx.tags.map((tag) => '#' + tag).join(' ') : null,
                ].filter(Boolean).join(' · ');
                return (
                  <tr key={tx.id} className="border-b border-[var(--border-hairline)] transition-colors last:border-0 hover:bg-[var(--bg-elevated)]/50">
                    <td className="num whitespace-nowrap py-2.5 pl-1 pr-3 align-top text-xs text-[var(--ink-secondary)]">{formatDatePY(tx.occurred_on)}</td>
                    <th scope="row" className="min-w-[220px] px-3 py-2.5 text-left align-top font-normal">
                      <span className="block truncate font-medium text-[var(--ink-primary)]">{tx.note || TYPE_LABELS[tx.type]}</span>
                      <span className="block truncate text-xs text-[var(--ink-muted)]">{meta}</span>
                    </th>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right align-top">
                      <Money amount={tx.amount} masked={privacy} className={amountTone(tx.type)} signed={tx.type === 'income' || tx.type === 'receivable_repayment'} />
                    </td>
                    {hasActions ? (
                      <td className="py-1 pl-3 text-right align-top">
                        <div className="flex justify-end gap-0.5">
                          {onEdit ? <button type="button" onClick={() => onEdit(tx)} aria-label={'Editar ' + (tx.note || TYPE_LABELS[tx.type])} className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"><Pencil size={16} aria-hidden="true" /></button> : null}
                          {onDelete ? <button type="button" onClick={() => onDelete(tx)} aria-label={'Borrar ' + (tx.note || TYPE_LABELS[tx.type])} className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--tone-negative-soft)] hover:text-[var(--semantic-negative)]"><Trash2 size={16} aria-hidden="true" /></button> : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
          {visibleTransactions.map((tx) => {
            const meta = [
              TYPE_LABELS[tx.type],
              tx.category_id ? (categoryNames.get(tx.category_id) ?? '—') : null,
              accountNames.get(tx.account_id) ?? '—',
              tx.tags.length ? tx.tags.map((tag) => '#' + tag).join(' ') : null,
            ].filter(Boolean).join(' · ');
            return (
              <li key={tx.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{tx.note || TYPE_LABELS[tx.type]}</p>
                    <p className="num mt-0.5 truncate text-xs text-[var(--ink-muted)]">{formatDatePY(tx.occurred_on)} · {meta}</p>
                  </div>
                  <Money amount={tx.amount} masked={privacy} className={amountTone(tx.type)} signed={tx.type === 'income' || tx.type === 'receivable_repayment'} />
                </div>
                {hasActions ? (
                  <div className="mt-1 flex gap-1">
                    {onEdit ? <button type="button" onClick={() => onEdit(tx)} className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"><Pencil size={15} aria-hidden="true" /> Editar</button> : null}
                    {onDelete ? <button type="button" onClick={() => onDelete(tx)} className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-xs text-[var(--ink-secondary)] hover:text-[var(--semantic-negative)]"><Trash2 size={15} aria-hidden="true" /> Borrar</button> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {hasMore ? (
        <div className="mt-3 flex justify-center">
          <Button variant="ghost" size="sm" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>Mostrar 50 más</Button>
        </div>
      ) : null}
    </>
  );
}
