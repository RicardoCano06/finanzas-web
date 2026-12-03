import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X, Sparkles } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Button } from './components/Button.tsx';
import { TextField, SelectField, MoneyInput } from './components/Inputs.tsx';
import { evaluatePygExpression, formatPyg } from '../domain/currency.ts';
import { parseSmartEntry } from '../domain/smartInput.ts';
import type { TransactionType } from '../domain/types.ts';

type TxKind = 'expense' | 'income' | 'savings_contribution' | 'transfer';

function parseTags(raw: string): string[] {
  return [...new Set(raw.split(/[\s,]+/).map((t) => t.replace(/^#/, '').toLowerCase().trim()).filter(Boolean))].slice(0, 8);
}

export function QuickTransactionModal({ open, month, privacy, onClose }: { open: boolean; month: string; privacy: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { snapshot, userId, repository, reload } = useFinance();

  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);
  const expenseCats = useMemo(() => snapshot.categories.filter((c) => !c.is_archived && c.kind === 'expense'), [snapshot.categories]);
  const incomeCats = useMemo(() => snapshot.categories.filter((c) => !c.is_archived && c.kind === 'income'), [snapshot.categories]);
  const savingsAccounts = useMemo(() => accounts.filter((a) => a.kind === 'savings'), [accounts]);
  const activeGoals = useMemo(() => snapshot.savings_goals.filter((g) => g.status === 'active'), [snapshot.savings_goals]);
  const shortcuts = useMemo(() => [...snapshot.quick_shortcuts].sort((a, b) => a.sort_order - b.sort_order), [snapshot.quick_shortcuts]);

  const [kind, setKind] = useState<TxKind>('expense');
  const [amountRaw, setAmountRaw] = useState('');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id ?? '');
  const [destinationAccountId, setDestinationAccountId] = useState(savingsAccounts[0]?.id ?? accounts[1]?.id ?? '');
  const [savingsGoalId, setSavingsGoalId] = useState(activeGoals[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [occurredOn, setOccurredOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [smartRaw, setSmartRaw] = useState('');
  // gasto compartido
  const [shared, setShared] = useState(false);
  const [ownShareRaw, setOwnShareRaw] = useState('');
  const [lentShareRaw, setLentShareRaw] = useState('');
  const [debtor, setDebtor] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (open) dialogRef.current?.showModal(); else dialogRef.current?.close(); }, [open]);

  useEffect(() => {
    if (accounts.length && !accounts.some((a) => a.id === accountId)) setAccountId(accounts[0]?.id ?? '');
  }, [accounts, accountId]);

  const catOptions = kind === 'income' ? incomeCats : expenseCats;
  useEffect(() => { if (catOptions.length && !catOptions.some((c) => c.id === categoryId)) setCategoryId(catOptions[0]?.id ?? ''); }, [catOptions, categoryId]);

  const evaluated = amountRaw.trim() === '' ? null : evaluatePygExpression(amountRaw);
  const ownEval = ownShareRaw.trim() === '' ? 0 : (evaluatePygExpression(ownShareRaw) ?? 0);
  const lentEval = lentShareRaw.trim() === '' ? 0 : (evaluatePygExpression(lentShareRaw) ?? 0);

  function applySmart() {
    const r = parseSmartEntry(smartRaw, snapshot.categories, accounts);
    if (r.amount !== null) setAmountRaw(String(r.amount));
    if (r.accountId) setAccountId(r.accountId);
    if (r.categoryId) { setCategoryId(r.categoryId); }
    setKind(r.type === 'income' ? 'income' : 'expense');
    if (r.note) setNote(r.note);
    if (r.tags.length) setTagsRaw(r.tags.map((t) => '#' + t).join(' '));
  }

  function applyShortcut(sc: { title: string; amount: number | null; account_id: string; category_id: string; note: string | null; tags: string[] }) {
    setKind('expense');
    if (sc.amount !== null) setAmountRaw(String(sc.amount));
    setAccountId(sc.account_id);
    setCategoryId(sc.category_id);
    if (sc.note) setNote(sc.note); else setNote(sc.title);
    if (sc.tags.length) setTagsRaw(sc.tags.map((t) => '#' + t).join(' '));
  }

  function reset() {
    setAmountRaw(''); setNote(''); setTagsRaw(''); setSmartRaw(''); setShared(false); setOwnShareRaw(''); setLentShareRaw(''); setDebtor('');
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!accountId) { setErr('Elegí una billetera.'); return; }
    const tags = parseTags(tagsRaw);

    // gasto compartido
    if (kind === 'expense' && shared) {
      if (ownEval + lentEval <= 0) { setErr('Indicá mi parte y/o la parte prestada.'); return; }
      if (lentEval <= 0) { setErr('La parte prestada debe ser mayor a cero.'); return; }
      if (!categoryId) { setErr('Elegí una categoría.'); return; }
      if (!debtor.trim()) { setErr('Indicá quién debe.'); return; }
      setBusy(true);
      try {
        await repository.createSharedExpense(userId, {
          account_id: accountId, category_id: categoryId, occurred_on: occurredOn,
          own_share: ownEval, lent_share: lentEval, debtor_name: debtor.trim(),
          description: note.trim() || 'Gasto compartido', note: note.trim() || null, tags,
        });
        await reload(); reset(); onClose();
      } catch (e2) { setErr(e2 instanceof Error ? e2.message : 'No se pudo registrar el gasto compartido.'); }
      finally { setBusy(false); }
      return;
    }

    const amount = evaluated;
    if (amount === null || amount <= 0) { setErr('Ingresá un importe válido mayor a cero.'); return; }

    setBusy(true);
    try {
      if (kind === 'transfer') {
        if (!destinationAccountId) { setErr('Elegí billetera destino.'); setBusy(false); return; }
        if (destinationAccountId === accountId) { setErr('Origen y destino no pueden ser iguales.'); setBusy(false); return; }
        await repository.createTransfer(userId, { account_id: accountId, destination_account_id: destinationAccountId, amount, occurred_on: occurredOn, note: note.trim() || null });
      } else if (kind === 'savings_contribution') {
        if (!savingsGoalId) { setErr('Elegí una meta.'); setBusy(false); return; }
        const dest = destinationAccountId || savingsAccounts[0]?.id || '';
        if (!dest) { setErr('No hay billetera de ahorro.'); setBusy(false); return; }
        if (dest === accountId) { setErr('La billetera destino no puede ser la misma.'); setBusy(false); return; }
        await repository.createSavingsContribution(userId, { account_id: accountId, destination_account_id: dest, savings_goal_id: savingsGoalId, amount, occurred_on: occurredOn, note: note.trim() || null });
      } else {
        const type: TransactionType = kind;
        if (!categoryId) { setErr('Elegí una categoría.'); setBusy(false); return; }
        await repository.createTransaction(userId, {
          type, amount, occurred_on: occurredOn, account_id: accountId, category_id: categoryId,
          destination_account_id: null, savings_goal_id: null, recurring_expense_id: null, receivable_id: null,
          note: note.trim() || null, tags, is_monthly_salary: false,
        });
      }
      await reload(); reset(); onClose();
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : 'No se pudo registrar.'); }
    finally { setBusy(false); }
  }

  const kindLabel: Record<TxKind, string> = { expense: 'Gasto', income: 'Ingreso', savings_contribution: 'Ahorro a meta', transfer: 'Transferencia' };

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="qt-title" className="m-auto w-[calc(100%-16px)] max-w-lg">
      <form onSubmit={onSubmit} className="flex max-h-[92dvh] flex-col">
        <header className="flex items-center justify-between border-b border-[var(--border)] p-4">
          <h1 id="qt-title" className="text-lg font-semibold">Nuevo movimiento</h1>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)]"><X size={22} aria-hidden="true" /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-4">
          {/* Smart input */}
          <div className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
            <label htmlFor="smart" className="mb-1 flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)]"><Sparkles size={16} aria-hidden="true" /> Smart input</label>
            <div className="flex gap-2">
              <input id="smart" name="smart" type="text" value={smartRaw} onChange={(e) => setSmartRaw(e.target.value)} placeholder='28k almuerzo qr #oficina' autoComplete="off" spellCheck={false}
                className="touch min-h-[48px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--ink)] placeholder:text-[var(--ink-subtle)]" />
              <Button type="button" onClick={applySmart} variant="secondary">Interpretar</Button>
            </div>
            <p className="mt-1 text-xs text-[var(--ink-subtle)]">Montos con k/m o puntos de miles, billetera (qr/banco/efectivo), categoría sin acentos y #tags.</p>
          </div>

          {/* atajos rápidos */}
          {shortcuts.length ? (
            <div className="mb-4">
              <p className="mb-1.5 text-sm font-medium text-[var(--ink-muted)]">Atajos rápidos</p>
              <div className="flex flex-wrap gap-2">
                {shortcuts.map((sc) => (
                  <button key={sc.id} type="button" onClick={() => applyShortcut(sc)} className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm hover:border-[var(--border-strong)]">
                    {sc.title}{sc.amount !== null ? <span className="num text-[var(--ink-muted)]">· {privacy ? '₲ ••••••' : formatPyg(sc.amount)}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* tipo */}
          <fieldset className="mb-4">
            <legend className="mb-1.5 text-sm font-medium text-[var(--ink-muted)]">Tipo</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group">
              {(Object.keys(kindLabel) as TxKind[]).map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                  className={`touch min-h-[48px] rounded-lg border px-2 text-sm ${kind === k ? 'border-[var(--emerald)] bg-[var(--emerald)]/10 text-[var(--emerald)]' : 'border-[var(--border)] text-[var(--ink-muted)]'}`}>
                  {kindLabel[k]}
                </button>
              ))}
            </div>
          </fieldset>

          {/* monto */}
          {kind === 'expense' && shared ? null : (
            <div className="mb-4"><MoneyInput label="Importe (₲)" raw={amountRaw} onRawChange={setAmountRaw} autoFocus /></div>
          )}

          {/* gasto compartido */}
          {kind === 'expense' ? (
            <fieldset className="mb-4 rounded-lg border border-[var(--border)] p-3">
              <legend className="px-1 text-sm font-medium">Gasto compartido</legend>
              <label className="flex min-h-[44px] items-center gap-2 text-sm">
                <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="size-5 accent-[var(--emerald)]" />
                Me deben una parte
              </label>
              {shared ? (
                <div className="mt-3 flex flex-col gap-3">
                  <MoneyInput label="Mi parte (₲)" raw={ownShareRaw} onRawChange={setOwnShareRaw} />
                  <MoneyInput label="Parte prestada (₲)" raw={lentShareRaw} onRawChange={setLentShareRaw} />
                  <TextField label="Quién debe" value={debtor} onChange={setDebtor} name="debtor" maxLength={60} required />
                  <p className="num text-xs text-[var(--ink-muted)]">Total pagado: {privacy ? '₲ ••••••' : formatPyg(ownEval + lentEval)} · a tu cargo {privacy ? '₲ ••••••' : formatPyg(ownEval)} · por cobrar {privacy ? '₲ ••••••' : formatPyg(lentEval)}</p>
                </div>
              ) : null}
            </fieldset>
          ) : null}

          {/* billetera */}
          <div className="mb-4"><SelectField label="Billetera" value={accountId} onChange={setAccountId} name="account" required options={accounts.map((a) => ({ value: a.id, label: a.name }))} /></div>

          {/* destino / meta */}
          {kind === 'transfer' ? <div className="mb-4"><SelectField label="Billetera destino" value={destinationAccountId} onChange={setDestinationAccountId} name="destination" required options={accounts.filter((a) => a.id !== accountId).map((a) => ({ value: a.id, label: a.name }))} /></div> : null}
          {kind === 'savings_contribution' ? (
            <>
              <div className="mb-4"><SelectField label="Billetera destino" value={destinationAccountId || (savingsAccounts[0]?.id ?? '')} onChange={setDestinationAccountId} name="destination" required options={accounts.filter((a) => a.id !== accountId).map((a) => ({ value: a.id, label: a.name }))} /></div>
              <div className="mb-4"><SelectField label="Meta" value={savingsGoalId} onChange={setSavingsGoalId} name="goal" required options={activeGoals.map((g) => ({ value: g.id, label: g.title }))} /></div>
            </>
          ) : null}

          {/* categoría */}
          {kind === 'expense' || kind === 'income' ? <div className="mb-4"><SelectField label="Categoría" value={categoryId} onChange={setCategoryId} name="category" required options={catOptions.map((c) => ({ value: c.id, label: c.name }))} /></div> : null}

          {/* fecha */}
          <div className="mb-4"><TextField label="Fecha" type="date" name="date" value={occurredOn} onChange={setOccurredOn} required /></div>

          {/* tags + nota */}
          <div className="mb-4"><TextField label="#Tags (separados por espacio)" name="tags" value={tagsRaw} onChange={setTagsRaw} placeholder="#oficina #viaje" maxLength={160} /></div>
          <div className="mb-2"><TextField label="Nota" name="note" value={note} onChange={setNote} maxLength={160} placeholder="Detalle opcional" /></div>
          {err ? <p role="alert" className="mt-2 rounded-lg border border-[var(--coral)] bg-[var(--coral)]/10 p-3 text-sm text-[var(--coral)]">{err}</p> : null}
          <p className="sr-only">Mes actual: {month}</p>
        </div>

        <footer className="flex gap-2 border-t border-[var(--border)] p-4">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancelar</Button>
          <Button type="submit" variant="primary" size="lg" className="flex-1" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</Button>
        </footer>
      </form>
    </dialog>
  );
}
