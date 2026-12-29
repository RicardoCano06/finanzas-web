import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Filter, Pencil, Search, X } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { Money } from './components/Money.tsx';
import { TextField, SelectField } from './components/Inputs.tsx';
import { TransactionsTable, TYPE_LABELS } from './components/TransactionsTable.tsx';
import { ConfirmDialog } from './components/FormDialog.tsx';
import { EmptyState } from './components/EmptyState.tsx';
import { evaluatePygExpression } from '../domain/currency.ts';
import { isInMonth } from '../domain/ledger.ts';
import { normalizeText } from '../domain/smartInput.ts';
import { formatMonthYearPY, todayAsuncionIso } from '../domain/formatters.ts';
import { buildMonthNarrative } from '../domain/narrative.ts';
import { addMonths } from '../domain/ledger.ts';
import type { Transaction, TransactionType } from '../domain/types.ts';
import { readUrlParam, replaceUrlParams } from './urlState.ts';

export function HistoryView({ month, privacy, onOpenTransaction }: { month: string; privacy: boolean; onOpenTransaction?: () => void }) {
  const { snapshot, userId, repository, reload } = useFinance();

  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);
  const categories = useMemo(() => snapshot.categories.filter((c) => !c.is_archived), [snapshot.categories]);

  const [fAccount, setFAccount] = useState('');
  const [fCategory, setFCategory] = useState(() => readUrlParam('categoria') ?? '');
  const [fType, setFType] = useState(() => readUrlParam('tipo') ?? '');
  const [fTag, setFTag] = useState('');
  const [fSearch, setFSearch] = useState('');
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const monthTxs = useMemo(() => snapshot.transactions
    .filter((t) => isInMonth(t.occurred_on, month))
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at)), [snapshot.transactions, month]);

  const allTags = useMemo(() => [...new Set(monthTxs.flatMap((t) => t.tags))].sort(), [monthTxs]);

  const accountNames = useMemo(() => new Map(snapshot.accounts.map((a) => [a.id, a.name])), [snapshot.accounts]);
  const categoryNames = useMemo(() => new Map(snapshot.categories.map((c) => [c.id, c.name])), [snapshot.categories]);

  const filtered = useMemo(() => monthTxs.filter((t) => {
    if (fAccount && t.account_id !== fAccount && t.destination_account_id !== fAccount) return false;
    if (fCategory && t.category_id !== fCategory) return false;
    if (fType && t.type !== fType) return false;
    if (fTag && !t.tags.includes(fTag)) return false;
    if (fSearch) {
      const q = normalizeText(fSearch);
      const hay = normalizeText([t.note ?? '', t.tags.join(' '), accountNames.get(t.account_id) ?? '', categoryNames.get(t.category_id ?? '') ?? ''].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  }), [monthTxs, fAccount, fCategory, fType, fTag, fSearch, accountNames, categoryNames]);

  useEffect(() => {
    replaceUrlParams({ tipo: fType || null, categoria: fCategory || null });
  }, [fType, fCategory]);

  const hasFilters = Boolean(fAccount || fCategory || fType || fTag || fSearch);
  const filteredIncome = filtered.reduce((acc, t) => acc + (t.type === 'income' || t.type === 'receivable_repayment' ? t.amount : 0), 0);
  const filteredExpense = filtered.reduce((acc, t) => acc + (t.type === 'expense' || t.type === 'receivable_outflow' ? t.amount : 0), 0);

  const monthExpense = monthTxs.reduce((acc, t) => acc + (t.type === 'expense' || t.type === 'receivable_outflow' ? t.amount : 0), 0);
  const prevMonthExpense = snapshot.transactions
    .filter((t) => isInMonth(t.occurred_on, addMonths(month, -1)) && (t.type === 'expense' || t.type === 'receivable_outflow'))
    .reduce((acc, t) => acc + t.amount, 0);
  const narrative = buildMonthNarrative({
    monthLabel: formatMonthYearPY(month),
    previousLabel: formatMonthYearPY(addMonths(month, -1)),
    closed: month !== todayAsuncionIso().slice(0, 7),
    expense: monthExpense,
    previousExpense: prevMonthExpense,
    count: monthTxs.length,
  });

  function clearFilters() { setFAccount(''); setFCategory(''); setFType(''); setFTag(''); setFSearch(''); }

  function startEdit(t: Transaction) {
    setEditing(t);
    setEditAmount(String(t.amount));
    setEditNote(t.note ?? '');
    setEditDate(t.occurred_on);
    setEditError(null);
  }

  async function saveEdit() {
    if (!editing || busy) return;
    const amount = evaluatePygExpression(editAmount);
    if (amount === null || amount <= 0) { setEditError('Ingresá un importe válido mayor a cero.'); return; }
    setBusy(true);
    try {
      await repository.updateTransaction(userId, editing.id, { amount, note: editNote.trim() || null, occurred_on: editDate });
      setEditing(null);
      await reload();
    } catch (e) { setEditError(e instanceof Error ? e.message : 'No se pudo guardar el cambio.'); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await repository.deleteTransaction(userId, deleteTarget.id);
      if (editing?.id === deleteTarget.id) setEditing(null);
      setDeleteTarget(null);
      await reload();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'No se pudo borrar el movimiento.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="enter flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Historial</h1>
          <p className="num mt-1 text-sm text-[var(--ink-secondary)]">{monthTxs.length} movimientos en {formatMonthYearPY(month)} · mostrando {filtered.length}</p>
          <p className="num mt-1.5 text-sm font-medium text-[var(--ink-primary)]">{narrative}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge badge-positive"><ArrowUpRight size={13} aria-hidden="true" /><span className="num"><Money amount={filteredIncome} masked={privacy} /></span></span>
          <span className="badge badge-negative"><ArrowDownRight size={13} aria-hidden="true" /><span className="num"><Money amount={filteredExpense} masked={privacy} /></span></span>
        </div>
      </header>

      {editing ? (
        <Card ariaLabel={'Editar ' + (editing.note || TYPE_LABELS[editing.type])} className="enter border-[var(--border-strong)]">
          <form
            aria-labelledby="history-edit-title"
            noValidate
            onSubmit={(event) => { event.preventDefault(); void saveEdit(); }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="history-edit-title" className="flex items-center gap-2 font-semibold"><Pencil size={16} aria-hidden="true" /> Editar movimiento</h2>
              <button type="button" onClick={() => setEditing(null)} aria-label="Cancelar edición" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"><X size={18} aria-hidden="true" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField label="Importe (₲)" value={editAmount} onChange={setEditAmount} inputMode="decimal" error={editError ?? undefined} />
              <TextField label="Nota" value={editNote} onChange={setEditNote} maxLength={240} />
              <TextField label="Fecha" type="date" value={editDate} onChange={setEditDate} />
            </div>
            <div className="mt-3 flex gap-2">
              <Button type="submit" variant="primary" size="sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancelar</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card ariaLabel="Filtros del historial" as="search" className="enter-1">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold"><Filter size={16} aria-hidden="true" /> Filtros</h2>
          {hasFilters ? <Button variant="ghost" size="sm" onClick={clearFilters}><X size={15} aria-hidden="true" /> Limpiar</Button> : null}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="flex items-center gap-1.5 text-[var(--ink-secondary)]"><Search size={15} aria-hidden="true" /> Buscar</span>
            <input id="history-search" type="search" name="q" value={fSearch} onChange={(e) => setFSearch(e.target.value)} placeholder="Nota, etiqueta, billetera…" enterKeyHint="search"
              className="touch min-h-[48px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-[var(--ink-primary)] transition-colors placeholder:text-[var(--ink-secondary)] focus:border-[var(--border-strong)]" />
          </label>
          <SelectField label="Billetera" value={fAccount} onChange={setFAccount} options={[{ value: '', label: 'Todas' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]} />
          <SelectField label="Categoría" value={fCategory} onChange={setFCategory} options={[{ value: '', label: 'Todas' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
          <SelectField label="Tipo" value={fType} onChange={setFType} options={[{ value: '', label: 'Todos' }, ...(Object.keys(TYPE_LABELS) as TransactionType[]).map((t) => ({ value: t, label: TYPE_LABELS[t] }))]} />
          <SelectField label="#Etiqueta" value={fTag} onChange={setFTag} options={[{ value: '', label: 'Todas' }, ...allTags.map((t) => ({ value: t, label: '#' + t }))]} />
        </div>
      </Card>

      <Card ariaLabel="Movimientos del mes" className="enter-2">
        {filtered.length === 0 ? (
          hasFilters ? (
            <EmptyState
              title="Ningún movimiento con estos filtros"
              description="Probá aflojar alguno: cada filtro que agregás acota el mes. La información sigue acá, solo está escondida."
              action={<Button variant="secondary" onClick={clearFilters}>Limpiar filtros</Button>}
            />
          ) : (
            <EmptyState
              title="Un mes en blanco y a tu favor"
              description="No hay nada registrado en este mes. El primer movimiento tarda segundos y el mes empieza a contar solo."
              action={onOpenTransaction ? <Button variant="primary" onClick={onOpenTransaction}>Registrar el primero</Button> : undefined}
            />
          )
        ) : (
          <TransactionsTable transactions={filtered} accounts={snapshot.accounts} categories={snapshot.categories} privacy={privacy}
            onEdit={startEdit} onDelete={(t) => { setDeleteError(null); setDeleteTarget(t); }} ariaLabel="Movimientos del mes" emptyLabel="Sin movimientos con estos filtros." />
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
        message={deleteTarget ? (
          <div className="flex flex-col gap-2">
            <p>Se va a borrar este movimiento por <span className="num font-medium text-[var(--ink-primary)]"><Money amount={deleteTarget.amount} masked={privacy} /></span>.</p>
            <p>No se puede deshacer.</p>
          </div>
        ) : null}
      />
    </div>
  );
}
