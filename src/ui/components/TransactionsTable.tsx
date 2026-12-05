import { useMemo } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { Account, Category, Transaction, TransactionType } from '../../domain/types.ts';
import { Money } from './Money.tsx';

export const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Ingreso', expense: 'Gasto', transfer: 'Transferencia', savings_contribution: 'Ahorro a meta',
  receivable_outflow: 'Gasto compartido', receivable_repayment: 'Reembolso cobrado',
};

function amountTone(type: TransactionType): string {
  if (type === 'income' || type === 'receivable_repayment') return 'text-[var(--emerald)]';
  if (type === 'expense' || type === 'receivable_outflow') return 'text-[var(--coral)]';
  return 'text-[var(--ink)]';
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

/** Tabla financiera densa en PC y tarjetas compactas en móvil. Montos alineados a la derecha y tabulares. */
export function TransactionsTable({ transactions, accounts, categories, privacy, onEdit, onDelete, ariaLabel = 'Movimientos', emptyLabel = 'Sin movimientos.' }: TransactionsTableProps) {
  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const categoryNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const hasActions = Boolean(onEdit || onDelete);

  if (transactions.length === 0) {
    return <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-8 text-center text-sm text-[var(--ink-muted)]">{emptyLabel}</p>;
  }

  return (
    <>
      <div className="hidden overflow-x-auto lg:block" role="region" aria-label={ariaLabel} tabIndex={0}>
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">{ariaLabel}</caption>
          <thead>
            <tr className="border-b border-[var(--border)] text-left text-[11px] uppercase tracking-[0.06em] text-[var(--ink-subtle)]">
              <th scope="col" className="px-2 py-2 font-medium">Fecha</th>
              <th scope="col" className="px-2 py-2 font-medium">Descripción</th>
              <th scope="col" className="px-2 py-2 font-medium">Categoría</th>
              <th scope="col" className="px-2 py-2 font-medium">Billetera</th>
              <th scope="col" className="px-2 py-2 font-medium">#Tags</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Monto</th>
              {hasActions ? <th scope="col" className="px-2 py-2 text-right font-medium"><span className="sr-only">Acciones</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr key={tx.id} className="border-b border-[var(--border)]/60 transition-colors hover:bg-[var(--surface-2)]/60">
                <td className="num whitespace-nowrap px-2 py-2 text-[var(--ink-muted)]">{tx.occurred_on}</td>
                <th scope="row" className="max-w-[240px] truncate px-2 py-2 text-left font-medium">{tx.note || TYPE_LABELS[tx.type]}</th>
                <td className="max-w-[140px] truncate px-2 py-2 text-[var(--ink-muted)]">{tx.category_id ? (categoryNames.get(tx.category_id) ?? '—') : '—'}</td>
                <td className="max-w-[150px] truncate px-2 py-2 text-[var(--ink-muted)]">
                  {accountNames.get(tx.account_id) ?? '—'}{tx.destination_account_id ? ' → ' + (accountNames.get(tx.destination_account_id) ?? '—') : ''}
                </td>
                <td className="max-w-[150px] truncate px-2 py-2 text-xs text-[var(--ink-subtle)]">{tx.tags.length ? tx.tags.map((tag) => '#' + tag).join(' ') : '—'}</td>
                <td className="px-2 py-2 text-right"><Money amount={tx.amount} masked={privacy} className={amountTone(tx.type)} signed={tx.type === 'income' || tx.type === 'receivable_repayment'} /></td>
                {hasActions ? (
                  <td className="px-2 py-2">
                    <div className="flex justify-end gap-1">
                      {onEdit ? <button type="button" onClick={() => onEdit(tx)} aria-label={'Editar ' + (tx.note || TYPE_LABELS[tx.type])} className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Pencil size={16} aria-hidden="true" /></button> : null}
                      {onDelete ? <button type="button" onClick={() => onDelete(tx)} aria-label={'Borrar ' + (tx.note || TYPE_LABELS[tx.type])} className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--coral)]/10 hover:text-[var(--coral)]"><Trash2 size={16} aria-hidden="true" /></button> : null}
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-2 lg:hidden">
        {transactions.map((tx) => (
          <li key={tx.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{tx.note || TYPE_LABELS[tx.type]}</p>
                <p className="num mt-0.5 text-xs text-[var(--ink-muted)]">{tx.occurred_on} · {accountNames.get(tx.account_id) ?? '—'}</p>
              </div>
              <Money amount={tx.amount} masked={privacy} className={amountTone(tx.type)} signed={tx.type === 'income' || tx.type === 'receivable_repayment'} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ink-subtle)]">
              <span>{TYPE_LABELS[tx.type]}</span>
              {tx.category_id ? <span>· {categoryNames.get(tx.category_id) ?? '—'}</span> : null}
              {tx.tags.length ? <span className="num">· {tx.tags.map((tag) => '#' + tag).join(' ')}</span> : null}
            </div>
            {hasActions ? (
              <div className="mt-2 flex gap-1">
                {onEdit ? <button type="button" onClick={() => onEdit(tx)} className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"><Pencil size={15} aria-hidden="true" /> Editar</button> : null}
                {onDelete ? <button type="button" onClick={() => onDelete(tx)} className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-xs text-[var(--ink-muted)] hover:text-[var(--coral)]"><Trash2 size={15} aria-hidden="true" /> Borrar</button> : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
