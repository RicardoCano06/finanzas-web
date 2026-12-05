import { useMemo, useState } from 'react';
import { Filter, Pencil, Search, X } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { Money } from './components/Money.tsx';
import { TextField, SelectField } from './components/Inputs.tsx';
import { TransactionsTable, TYPE_LABELS } from './components/TransactionsTable.tsx';
import { evaluatePygExpression } from '../domain/currency.ts';
import { isInMonth } from '../domain/ledger.ts';
import { normalizeText } from '../domain/smartInput.ts';
import type { Transaction, TransactionType } from '../domain/types.ts';

export function HistoryView({ month, privacy }: { month: string; privacy: boolean }) {
  const { snapshot, userId, repository, reload } = useFinance();

  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);
  const categories = useMemo(() => snapshot.categories.filter((c) => !c.is_archived), [snapshot.categories]);

  const [fAccount, setFAccount] = useState('');
  const [fCategory, setFCategory] = useState('');
  const [fType, setFType] = useState('');
  const [fTag, setFTag] = useState('');
  const [fSearch, setFSearch] = useState('');
  const [editing, setEditing] = useState<Transaction | null>(null);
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

  const hasFilters = Boolean(fAccount || fCategory || fType || fTag || fSearch);
  const filteredIncome = filtered.reduce((acc, t) => acc + (t.type === 'income' || t.type === 'receivable_repayment' ? t.amount : 0), 0);
  const filteredExpense = filtered.reduce((acc, t) => acc + (t.type === 'expense' || t.type === 'receivable_outflow' ? t.amount : 0), 0);

  function clearFilters() { setFAccount(''); setFCategory(''); setFType(''); setFTag(''); setFSearch(''); }

  function startEdit(t: Transaction) {
    setEditing(t);
    setEditAmount(String(t.amount));
    setEditNote(t.note ?? '');
    setEditDate(t.occurred_on);
    setEditError(null);
  }

  async function saveEdit() {
    if (!editing) return;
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

  async function remove(t: Transaction) {
    if (!window.confirm('¿Borrar este movimiento? No se puede deshacer.')) return;
    await repository.deleteTransaction(userId, t.id);
    if (editing?.id === t.id) setEditing(null);
    await reload();
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Historial</h1>
          <p className="num text-sm text-[var(--ink-muted)]">{monthTxs.length} movimientos en el mes · mostrando {filtered.length}</p>
        </div>
        <div className="num flex items-center gap-3 text-xs">
          <span className="text-[var(--emerald)]">+<Money amount={filteredIncome} masked={privacy} /></span>
          <span className="text-[var(--coral)]">−<Money amount={filteredExpense} masked={privacy} /></span>
        </div>
      </header>

      {editing ? (
        <Card ariaLabel={'Editar ' + (editing.note || TYPE_LABELS[editing.type])} className="border-[var(--emerald)]/40">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Pencil size={16} aria-hidden="true" /> Editar movimiento</h2>
            <button type="button" onClick={() => setEditing(null)} aria-label="Cancelar edición" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)]"><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label="Importe (₲)" value={editAmount} onChange={setEditAmount} inputMode="decimal" error={editError ?? undefined} />
            <TextField label="Nota" value={editNote} onChange={setEditNote} maxLength={160} />
            <TextField label="Fecha" type="date" value={editDate} onChange={setEditDate} />
          </div>
          <div className="mt-3 flex gap-2">
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void saveEdit()}>{busy ? 'Guardando…' : 'Guardar cambios'}</Button>
            <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancelar</Button>
          </div>
        </Card>
      ) : null}

      <Card ariaLabel="Filtros del historial" as="search">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold"><Filter size={16} aria-hidden="true" /> Filtros</h2>
          {hasFilters ? <Button variant="ghost" size="sm" onClick={clearFilters}><X size={15} aria-hidden="true" /> Limpiar</Button> : null}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="flex items-center gap-1.5 text-[var(--ink-muted)]"><Search size={15} aria-hidden="true" /> Buscar</span>
            <input id="history-search" type="search" name="q" value={fSearch} onChange={(e) => setFSearch(e.target.value)} placeholder="Nota, etiqueta, billetera…" enterKeyHint="search"
              className="touch min-h-[48px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--ink)] placeholder:text-[var(--ink-subtle)]" />
          </label>
          <SelectField label="Billetera" value={fAccount} onChange={setFAccount} options={[{ value: '', label: 'Todas' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]} />
          <SelectField label="Categoría" value={fCategory} onChange={setFCategory} options={[{ value: '', label: 'Todas' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
          <SelectField label="Tipo" value={fType} onChange={setFType} options={[{ value: '', label: 'Todos' }, ...(Object.keys(TYPE_LABELS) as TransactionType[]).map((t) => ({ value: t, label: TYPE_LABELS[t] }))]} />
          <SelectField label="#Tag" value={fTag} onChange={setFTag} options={[{ value: '', label: 'Todas' }, ...allTags.map((t) => ({ value: t, label: '#' + t }))]} />
        </div>
      </Card>

      <Card ariaLabel="Movimientos del mes">
        <TransactionsTable transactions={filtered} accounts={snapshot.accounts} categories={snapshot.categories} privacy={privacy}
          onEdit={startEdit} onDelete={(t) => void remove(t)} ariaLabel="Movimientos del mes" emptyLabel="Sin movimientos con estos filtros." />
      </Card>
    </div>
  );
}
