import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X, Sparkles, Paperclip, Loader2 } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Button } from './components/Button.tsx';
import { ConfirmDialog } from './components/FormDialog.tsx';
import { useModalFit } from './components/useModalFit.ts';
import { TextField, SelectField, MoneyInput } from './components/Inputs.tsx';
import { evaluatePygExpression } from '../domain/currency.ts';
import { formatGuarani, formatMonthYearPY, todayAsuncionIso } from '../domain/formatters.ts';
import { parseSmartEntry } from '../domain/smartInput.ts';
import { sanitizeTags } from '../domain/sanitize.ts';
import { formatDocumentSize, inspectFileSignature, isAllowedDocumentSize } from '../domain/fileValidation.ts';
import type { TransactionType } from '../domain/types.ts';

type TxKind = 'expense' | 'income' | 'savings_contribution' | 'transfer';

function parseTags(raw: string): string[] {
  return sanitizeTags(raw.split(/[\s,]+/).map((tag) => tag.toLowerCase()), 10);
}

export function QuickTransactionModal({ open, month, privacy, onClose }: { open: boolean; month: string; privacy: boolean; onClose: () => void }) {
  const attachInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useModalFit(open);
  const { snapshot, userId, repository, documents, reload } = useFinance();

  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);
  const expenseCats = useMemo(() => snapshot.categories.filter((c) => !c.is_archived && c.kind === 'expense'), [snapshot.categories]);
  const incomeCats = useMemo(() => snapshot.categories.filter((c) => !c.is_archived && c.kind === 'income'), [snapshot.categories]);
  const savingsAccounts = useMemo(() => accounts.filter((a) => a.kind === 'savings'), [accounts]);
  const activeGoals = useMemo(() => snapshot.savings_goals
    .filter((g) => g.status === 'active')
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary)), [snapshot.savings_goals]);
  const shortcuts = useMemo(() => {
    const expenseCategoryIds = new Set(snapshot.categories.filter((c) => c.kind === 'expense').map((c) => c.id));
    return [...snapshot.quick_shortcuts]
      .filter((sc) => expenseCategoryIds.has(sc.category_id))
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [snapshot.quick_shortcuts, snapshot.categories]);

  const [kind, setKind] = useState<TxKind>('expense');
  const [amountRaw, setAmountRaw] = useState('');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState(expenseCats[0]?.id ?? '');
  const [destinationAccountId, setDestinationAccountId] = useState(savingsAccounts[0]?.id ?? accounts[1]?.id ?? '');
  const [savingsGoalId, setSavingsGoalId] = useState(activeGoals[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [occurredOn, setOccurredOn] = useState(() => todayAsuncionIso());
  const [smartRaw, setSmartRaw] = useState('');
  // gasto compartido
  const [shared, setShared] = useState(false);
  const [ownShareRaw, setOwnShareRaw] = useState('');
  const [lentShareRaw, setLentShareRaw] = useState('');
  const [debtor, setDebtor] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // comprobante opcional
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachInfo, setAttachInfo] = useState<{ mime: string; size: number } | null>(null);
  const [attachErr, setAttachErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => { if (open) dialogRef.current?.showModal(); else dialogRef.current?.close(); }, [open]);

  // Al reabrir, limpiar errores y el archivo anterior: evita mostrar un fallo viejo
  // o cerrar sin guardar porque `saved` quedo en true.
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setSaved(false);
    setAttachment(null);
    setAttachInfo(null);
    setAttachErr(null);
    if (attachInputRef.current) attachInputRef.current.value = '';
  }, [open]);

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
    setAttachment(null); setAttachInfo(null); setAttachErr(null); setSaved(false);
    if (attachInputRef.current) attachInputRef.current.value = '';
  }

  // Descarte con datos sin guardar: confirmación antes de perder el formulario.
  const dirty = Boolean(amountRaw.trim() || note.trim() || tagsRaw.trim() || smartRaw.trim() || attachment
    || shared || ownShareRaw.trim() || lentShareRaw.trim() || debtor.trim());
  function requestClose() {
    if (dirty && !saved && !busy) { setConfirmDiscard(true); return; }
    onClose();
  }

  function clearAttachment() {
    setAttachment(null); setAttachInfo(null); setAttachErr(null);
    if (attachInputRef.current) attachInputRef.current.value = '';
  }

  async function onAttachmentChange(file: File | null | undefined) {
    setAttachErr(null);
    if (!file) { setAttachment(null); setAttachInfo(null); return; }
    if (!isAllowedDocumentSize(file.size)) {
      clearAttachment();
      setAttachErr('El archivo debe pesar entre 1 byte y 5 MB.');
      return;
    }
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const signature = inspectFileSignature(head);
    if (!signature) {
      clearAttachment();
      setAttachErr('Formato no válido. Subí un PDF o una imagen JPG, PNG o WebP.');
      return;
    }
    setAttachment(file);
    setAttachInfo({ mime: signature.mime_type, size: file.size });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (saved) { onClose(); return; }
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
      let createdId: string | null = null;
      if (kind === 'transfer') {
        if (!destinationAccountId) { setErr('Elegí billetera destino.'); setBusy(false); return; }
        if (destinationAccountId === accountId) { setErr('Origen y destino no pueden ser iguales.'); setBusy(false); return; }
        const tx = await repository.createTransfer(userId, { account_id: accountId, destination_account_id: destinationAccountId, amount, occurred_on: occurredOn, note: note.trim() || null });
        createdId = tx.id;
      } else if (kind === 'savings_contribution') {
        if (!savingsGoalId) { setErr('Elegí una meta.'); setBusy(false); return; }
        const dest = destinationAccountId || savingsAccounts[0]?.id || '';
        if (!dest) { setErr('No hay billetera de ahorro.'); setBusy(false); return; }
        if (dest === accountId) { setErr('La billetera destino no puede ser la misma.'); setBusy(false); return; }
        const tx = await repository.createSavingsContribution(userId, { account_id: accountId, destination_account_id: dest, savings_goal_id: savingsGoalId, amount, occurred_on: occurredOn, note: note.trim() || null });
        createdId = tx.id;
      } else {
        const type: TransactionType = kind;
        if (!categoryId) { setErr('Elegí una categoría.'); setBusy(false); return; }
        const tx = await repository.createTransaction(userId, {
          type, amount, occurred_on: occurredOn, account_id: accountId, category_id: categoryId,
          destination_account_id: null, savings_goal_id: null, recurring_expense_id: null, receivable_id: null,
          note: note.trim() || null, tags, is_monthly_salary: false,
        });
        createdId = tx.id;
      }

      if (attachment && createdId) {
        try {
          await documents.upload(userId, attachment, {
            doc_type: 'receipt',
            title: (note.trim() || 'Comprobante').slice(0, 120),
            document_date: occurredOn,
            total_amount: amount,
            transaction_id: createdId,
          });
        } catch (e2) {
          setSaved(true);
          await reload();
          setErr('Movimiento guardado, pero el comprobante no se pudo adjuntar: ' + (e2 instanceof Error ? e2.message : 'error desconocido'));
          return;
        }
      }

      await reload(); reset(); onClose();
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : 'No se pudo registrar.'); }
    finally { setBusy(false); }
  }

  const kindLabel: Record<TxKind, string> = { expense: 'Gasto', income: 'Ingreso', savings_contribution: 'Ahorro a meta', transfer: 'Transferencia' };

  return (
    <dialog ref={dialogRef} onClose={onClose} onCancel={(e) => { if (dirty && !saved && !busy) { e.preventDefault(); setConfirmDiscard(true); } }} aria-labelledby="qt-title" className="m-auto w-[calc(100%-16px)] max-w-lg">
      <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--border-hairline)] p-4">
          <h1 id="qt-title" className="text-lg font-semibold">Nuevo movimiento</h1>
          <button type="button" onClick={requestClose} aria-label="Cerrar" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"><X size={22} aria-hidden="true" /></button>
        </header>

        <div data-modal-body className="min-h-0 flex-1 overflow-y-auto p-4">
          {/* Carga rápida */}
          <div className="mb-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
            <label htmlFor="smart" className="mb-1 flex items-center gap-1.5 text-sm font-medium text-[var(--ink-secondary)]"><Sparkles size={16} aria-hidden="true" /> Carga rápida</label>
            <div className="flex gap-2">
              <input id="smart" name="smart" type="text" value={smartRaw} onChange={(e) => setSmartRaw(e.target.value)} placeholder="Ej: 28.000 almuerzo qr #oficina…" autoComplete="off" spellCheck={false}
                className="touch min-h-[48px] flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]" />
              <Button type="button" onClick={applySmart} variant="secondary">Completar</Button>
            </div>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">Montos con puntos de miles (28.000) o abreviaturas (28 mil); billetera (QR, banco, efectivo), categoría y #etiquetas.</p>
          </div>

          {/* atajos rápidos */}
          {shortcuts.length ? (
            <div className="mb-4">
              <p className="mb-1.5 text-sm font-medium text-[var(--ink-secondary)]">Atajos rápidos</p>
              <div className="flex flex-wrap gap-2">
                {shortcuts.map((sc) => (
                  <button key={sc.id} type="button" onClick={() => applyShortcut(sc)} className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-sm hover:border-[var(--border-strong)]">
                    {sc.title}{sc.amount !== null ? <span className="num text-[var(--ink-secondary)]">· {formatGuarani(sc.amount, { privacy })}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* tipo */}
          <fieldset className="mb-4">
            <legend className="mb-1.5 text-sm font-medium text-[var(--ink-secondary)]">Tipo</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group">
              {(Object.keys(kindLabel) as TxKind[]).map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                  className={`touch min-h-[48px] rounded-lg border px-2 text-sm ${kind === k ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]' : 'border-[var(--border-hairline)] text-[var(--ink-secondary)]'}`}>
                  {kindLabel[k]}
                </button>
              ))}
            </div>
          </fieldset>

          {/* monto */}
          {kind === 'expense' && shared ? null : (
            <div className="mb-4"><MoneyInput label="Importe (₲)" raw={amountRaw} onRawChange={setAmountRaw} /></div>
          )}

          {/* gasto compartido */}
          {kind === 'expense' ? (
            <fieldset className="mb-4 rounded-lg border border-[var(--border-hairline)] p-3">
              <legend className="px-1 text-sm font-medium">Gasto compartido</legend>
              <label className="flex min-h-[44px] items-center gap-2 text-sm">
                <input type="checkbox" checked={shared} onChange={(e) => { setShared(e.target.checked); if (e.target.checked) clearAttachment(); }} className="size-5 accent-[var(--ink-primary)]" />
                Me deben una parte
              </label>
              {shared ? (
                <div className="mt-3 flex flex-col gap-3">
                  <MoneyInput label="Mi parte (₲)" raw={ownShareRaw} onRawChange={setOwnShareRaw} />
                  <MoneyInput label="Parte prestada (₲)" raw={lentShareRaw} onRawChange={setLentShareRaw} />
                  <TextField label="Quién debe" value={debtor} onChange={setDebtor} name="debtor" maxLength={80} required />
                  <p className="num text-xs text-[var(--ink-secondary)]">Total pagado: {formatGuarani(ownEval + lentEval, { privacy })} · a tu cargo {formatGuarani(ownEval, { privacy })} · por cobrar {formatGuarani(lentEval, { privacy })}</p>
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
          <div className="mb-4"><TextField label="#Etiquetas (separadas por espacio)" name="tags" value={tagsRaw} onChange={setTagsRaw} placeholder="#oficina #viaje" maxLength={260} /></div>
          <div className="mb-2"><TextField label="Nota" name="note" value={note} onChange={setNote} maxLength={240} placeholder="Ej: almuerzo con clientes…" /></div>

          {!(kind === 'expense' && shared) ? (
            <fieldset className="mb-3 rounded-lg border border-[var(--border-hairline)] p-3">
              <legend className="px-1 text-sm font-medium">Comprobante (opcional)</legend>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="qt-attachment" className="touch inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 text-sm hover:border-[var(--border-strong)] focus-within:border-[var(--border-strong)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-canvas)]">
                  <input
                    ref={attachInputRef}
                    id="qt-attachment"
                    name="attachment"
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="sr-only"
                    aria-describedby={attachErr ? 'qt-attachment-error' : undefined}
                    aria-invalid={attachErr ? true : undefined}
                    onChange={(e) => void onAttachmentChange(e.target.files?.[0])}
                  />
                  <Paperclip size={16} aria-hidden="true" /> {attachment ? 'Cambiar archivo' : 'Adjuntar PDF o imagen'}
                </label>
                {attachment && attachInfo ? (
                  <span className="min-w-0 truncate text-xs text-[var(--ink-secondary)]">{attachment.name} · {formatDocumentSize(attachInfo.size)} · {attachInfo.mime === 'application/pdf' ? 'PDF' : 'Imagen'}</span>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">Formatos: PDF, JPG, PNG o WebP. Hasta 5 MB.</span>
                )}
                {attachment ? <button type="button" onClick={clearAttachment} className="touch min-h-[44px] px-2 text-xs text-[var(--semantic-negative)]">Quitar</button> : null}
              </div>
              {attachErr ? <p id="qt-attachment-error" role="alert" className="mt-2 text-xs font-medium text-[var(--semantic-negative)]">{attachErr}</p> : null}
              <p className="mt-1 text-xs text-[var(--ink-muted)]">Se guarda en tu archivo privado de comprobantes y queda vinculado al movimiento.</p>
            </fieldset>
          ) : null}

          {err ? <p role="alert" className="mt-2 rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{err}</p> : null}
          <p className="sr-only">Mes actual: {formatMonthYearPY(month)}</p>
        </div>

        <footer className="flex gap-2 border-t border-[var(--border-hairline)] p-4">
          <Button type="button" variant="ghost" onClick={requestClose} className="flex-1">Cancelar</Button>
          <Button type="submit" variant="primary" size="lg" className="flex-1" disabled={busy}>{saved ? 'Cerrar' : busy ? <><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Guardando…</> : 'Guardar'}</Button>
        </footer>
      </form>
      <ConfirmDialog
        open={confirmDiscard}
        title="Descartar movimiento"
        confirmLabel="Descartar"
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); onClose(); }}
        message={<p>Hay datos escritos que se pierden si cerrás ahora.</p>}
      />
    </dialog>
  );
}
