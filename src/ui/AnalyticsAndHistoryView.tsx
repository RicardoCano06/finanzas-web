import { useMemo, useState } from 'react';
import { Flame, Search, Pencil, Trash2, X } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { formatDatePY, formatMonthYearPY, formatPercent, todayAsuncionIso } from '../domain/formatters.ts';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { Money } from './components/Money.tsx';
import { TextField, SelectField } from './components/Inputs.tsx';
import { addMonths, computeMonthlyMetrics, isInMonth } from '../domain/ledger.ts';
import { evaluatePygExpression } from '../domain/currency.ts';
import { normalizeText } from '../domain/smartInput.ts';
import { ConfirmDialog } from './components/FormDialog.tsx';
import type { Transaction, TransactionType } from '../domain/types.ts';

const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Ingreso', expense: 'Gasto', transfer: 'Transferencia', savings_contribution: 'Ahorro a meta',
  receivable_outflow: 'Gasto compartido', receivable_repayment: 'Reembolso cobrado',
};

function todayIso(): string { return todayAsuncionIso(); }

export function AnalyticsAndHistoryView({ month, privacy }: { month: string; privacy: boolean }) {
  const { snapshot, userId, repository, reload } = useFinance();
  const today = todayIso();

  const accounts = snapshot.accounts.filter((a) => !a.is_archived);
  const categories = snapshot.categories.filter((c) => !c.is_archived);

  const [fAccount, setFAccount] = useState('');
  const [fCategory, setFCategory] = useState('');
  const [fType, setFType] = useState('');
  const [fTag, setFTag] = useState('');
  const [fSearch, setFSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const metrics = useMemo(() => computeMonthlyMetrics({ month, profile: snapshot.profile, transactions: snapshot.transactions, recurringExpenses: snapshot.recurring_expenses, receivables: snapshot.receivables, accounts: snapshot.accounts, today }), [month, snapshot, today]);
  const prevMetrics = useMemo(() => computeMonthlyMetrics({ month: addMonths(month, -1), profile: snapshot.profile, transactions: snapshot.transactions, recurringExpenses: snapshot.recurring_expenses, receivables: snapshot.receivables, accounts: snapshot.accounts, today }), [month, snapshot, today]);

  const threshold = snapshot.profile.ant_expense_threshold;
  const monthTxs = snapshot.transactions.filter((t) => isInMonth(t.occurred_on, month));

  // gastos hormiga
  const antTxs = monthTxs.filter((t) => t.type === 'expense' && t.amount < threshold);
  const antPct = metrics.monthExpenses > 0 ? (metrics.antExpensesTotal / metrics.monthExpenses) * 100 : 0;
  const repetitions = useMemo(() => {
    const map = new Map<string, { label: string; count: number; total: number }>();
    for (const t of antTxs) {
      const key = normalizeText(t.note ?? '') || (categories.find((c) => c.id === t.category_id)?.name ?? 'Sin detalle');
      const prev = map.get(key) ?? { label: key, count: 0, total: 0 };
      prev.count++; prev.total += t.amount; map.set(key, prev);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || b.total - a.total).slice(0, 5);
  }, [antTxs, categories]);

  const allTags = useMemo(() => [...new Set(monthTxs.flatMap((t) => t.tags))].sort(), [monthTxs]);

  const filtered = monthTxs.filter((t) => {
    if (fAccount && t.account_id !== fAccount && t.destination_account_id !== fAccount) return false;
    if (fCategory && t.category_id !== fCategory) return false;
    if (fType && t.type !== fType) return false;
    if (fTag && !t.tags.includes(fTag)) return false;
    if (fSearch) {
      const q = normalizeText(fSearch);
      const hay = normalizeText([t.note ?? '', t.tags.join(' '), accountName(t.account_id), catName(t.category_id)].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  function accountName(id: string): string { return snapshot.accounts.find((a) => a.id === id)?.name ?? ''; }
  function catName(id: string | null): string { return id ? (snapshot.categories.find((c) => c.id === id)?.name ?? '') : ''; }

  function startEdit(t: Transaction) { setEditingId(t.id); setEditAmount(String(t.amount)); setEditNote(t.note ?? ''); }
  async function saveEdit(t: Transaction) {
    const amount = evaluatePygExpression(editAmount);
    if (amount === null || amount <= 0) return;
    await repository.updateTransaction(userId, t.id, { amount, note: editNote.trim() || null });
    setEditingId(null); await reload();
  }
  async function remove() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await repository.deleteTransaction(userId, deleteTarget.id);
      setDeleteTarget(null);
      await reload();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'No se pudo borrar el movimiento.');
    } finally {
      setDeleteBusy(false);
    }
  }

  const expenseDelta = metrics.monthExpenses - prevMetrics.monthExpenses;
  const incomeDelta = metrics.monthIncome - prevMetrics.monthIncome;

  return (
    <div className="flex flex-col gap-4">
      {/* Gastos hormiga destacados */}
      <Card ariaLabel="Gastos hormiga del mes">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Flame size={20} aria-hidden="true" className="text-[var(--semantic-warning)]" /> Gastos hormiga</h2>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">Gastos individuales menores a <span className="num"><Money amount={threshold} masked={privacy} /></span></p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2"><p className="text-xs text-[var(--ink-secondary)]">Total</p><p className="num font-semibold"><Money amount={metrics.antExpensesTotal} masked={privacy} /></p></div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2"><p className="text-xs text-[var(--ink-secondary)]">% del gasto</p><p className="num font-semibold">{privacy ? '••' : formatPercent(antPct)}</p></div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2"><p className="text-xs text-[var(--ink-secondary)]">Movimientos</p><p className="num font-semibold">{metrics.antExpensesCount}</p></div>
        </div>
        {repetitions.length ? (
          <ul className="mt-3 flex flex-col gap-1.5 text-sm">
            {repetitions.map((r) => <li key={r.label} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-canvas)] px-2.5 py-1.5"><span className="truncate capitalize">{r.label}</span><span className="num shrink-0 text-[var(--ink-secondary)]">{r.count}× · <Money amount={r.total} masked={privacy} /></span></li>)}
          </ul>
        ) : <p className="mt-3 text-sm text-[var(--ink-secondary)]">Sin gastos hormiga este mes.</p>}
      </Card>

      {/* Comparativa mes anterior */}
      <Card ariaLabel="Comparativa frente al mes anterior">
        <h2 className="font-semibold">Comparativa frente al mes anterior</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"><p className="text-xs text-[var(--ink-secondary)]">Gastos</p><p className="num font-semibold"><Money amount={metrics.monthExpenses} masked={privacy} /></p><p className={`num text-xs ${expenseDelta > 0 ? 'text-[var(--semantic-negative)]' : 'text-[var(--semantic-positive)]'}`}>{expenseDelta >= 0 ? '+' : ''}<Money amount={expenseDelta} masked={privacy} /> vs. {formatMonthYearPY(addMonths(month, -1))}</p></div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"><p className="text-xs text-[var(--ink-secondary)]">Ingresos</p><p className="num font-semibold"><Money amount={metrics.monthIncome} masked={privacy} /></p><p className={`num text-xs ${incomeDelta >= 0 ? 'text-[var(--semantic-positive)]' : 'text-[var(--semantic-negative)]'}`}>{incomeDelta >= 0 ? '+' : ''}<Money amount={incomeDelta} masked={privacy} /> vs. {formatMonthYearPY(addMonths(month, -1))}</p></div>
        </div>
      </Card>

      {/* Filtros */}
      <Card ariaLabel="Filtros" as="search">
        <h2 className="mb-3 font-semibold">Filtros</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm"><span className="text-[var(--ink-secondary)] flex items-center gap-1.5"><Search size={15} aria-hidden="true" /> Buscar</span>
            <input type="search" name="q" value={fSearch} onChange={(e) => setFSearch(e.target.value)} placeholder="Nota, etiqueta, billetera…" className="touch min-h-[48px] rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-[var(--ink-primary)]" /></label>
          <SelectField label="Billetera" value={fAccount} onChange={setFAccount} options={[{ value: '', label: 'Todas' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]} />
          <SelectField label="Categoría" value={fCategory} onChange={setFCategory} options={[{ value: '', label: 'Todas' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
          <SelectField label="Tipo" value={fType} onChange={setFType} options={[{ value: '', label: 'Todos' }, ...(Object.keys(TYPE_LABELS) as TransactionType[]).map((t) => ({ value: t, label: TYPE_LABELS[t] }))]} />
          <SelectField label="#Etiqueta" value={fTag} onChange={setFTag} options={[{ value: '', label: 'Todas' }, ...allTags.map((t) => ({ value: t, label: '#' + t }))]} />
        </div>
        {(fAccount || fCategory || fType || fTag || fSearch) ? <Button variant="ghost" size="sm" className="mt-2" onClick={() => { setFAccount(''); setFCategory(''); setFType(''); setFTag(''); setFSearch(''); }}><X size={15} aria-hidden="true" /> Limpiar filtros</Button> : null}
      </Card>

      {/* Historial */}
      <Card ariaLabel="Historial de movimientos">
        <h2 className="mb-3 font-semibold">Movimientos <span className="num text-sm text-[var(--ink-secondary)]">({filtered.length})</span></h2>
        {filtered.length === 0 ? <p className="text-sm text-[var(--ink-secondary)]">Sin movimientos con estos filtros.</p> : (
          <ul className="flex flex-col gap-2">
            {filtered.map((t) => (
              <li key={t.id} className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5">
                {editingId === t.id ? (
                  <div className="flex flex-col gap-2">
                    <TextField label="Importe (₲)" value={editAmount} onChange={setEditAmount} inputMode="decimal" />
                    <TextField label="Nota" value={editNote} onChange={setEditNote} maxLength={160} />
                    <div className="flex gap-2"><Button size="sm" variant="primary" onClick={() => void saveEdit(t)}>Guardar</Button><Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancelar</Button></div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{t.note || TYPE_LABELS[t.type]}</p>
                      <p className="text-xs text-[var(--ink-secondary)]">{TYPE_LABELS[t.type]} · {formatDatePY(t.occurred_on)} · {accountName(t.account_id)}{t.destination_account_id ? ' → ' + accountName(t.destination_account_id) : ''}{catName(t.category_id) ? ' · ' + catName(t.category_id) : ''}</p>
                      {t.tags.length ? <p className="num mt-0.5 text-xs text-[var(--ink-muted)]">{t.tags.map((x) => '#' + x).join(' ')}</p> : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`num font-semibold ${t.type === 'income' || t.type === 'receivable_repayment' ? 'text-[var(--semantic-positive)]' : t.type === 'expense' || t.type === 'receivable_outflow' ? 'text-[var(--semantic-negative)]' : 'text-[var(--ink-primary)]'}`}><Money amount={t.amount} masked={privacy} /></span>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => startEdit(t)} aria-label={'Editar ' + (t.note || TYPE_LABELS[t.type])} className="touch grid size-9 place-items-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"><Pencil size={16} aria-hidden="true" /></button>
                        <button type="button" onClick={() => { setDeleteError(null); setDeleteTarget(t); }} aria-label={'Borrar ' + (t.note || TYPE_LABELS[t.type])} className="touch grid size-9 place-items-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--semantic-negative)]"><Trash2 size={16} aria-hidden="true" /></button>
                      </div>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Borrar movimiento"
        confirmLabel="Borrar"
        onClose={() => { if (!deleteBusy) setDeleteTarget(null); }}
        onConfirm={() => void remove()}
        busy={deleteBusy}
        error={deleteError}
        message={deleteTarget ? <p>Se va a borrar este movimiento por <span className="num font-medium text-[var(--ink-primary)]"><Money amount={deleteTarget.amount} masked={privacy} /></span>. No se puede deshacer.</p> : null}
      />
    </div>
  );
}
