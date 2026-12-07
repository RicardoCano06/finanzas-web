import { useEffect, useId, useState } from 'react';
import { FormDialog } from './FormDialog.tsx';
import { MoneyInput, SelectField, TextField } from './Inputs.tsx';
import { useFinance } from '../FinanceContext.tsx';
import { evaluatePygExpression } from '../../domain/currency.ts';
import type { Account, Category, QuickShortcut, Receivable, RecurringExpense, SavingsGoal } from '../../domain/types.ts';
import type { AccountInput, CategoryInput, QuickShortcutInput, ReceivableUpdateInput, RecurringExpenseInput, SavingsGoalInput } from '../../domain/schemas.ts';

function positiveAmount(raw: string): number | null {
  const value = evaluatePygExpression(raw);
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  return Math.trunc(value);
}

function nonNegativeAmount(raw: string): number | null {
  const value = evaluatePygExpression(raw);
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  return Math.trunc(value);
}

function optionalPositiveAmount(raw: string): number | null | undefined {
  if (!raw.trim()) return null;
  const value = evaluatePygExpression(raw);
  if (value === null || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.trunc(value);
}

function CheckField({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <label htmlFor={id} className={'flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-sm ' + (disabled ? 'opacity-60' : '')}>
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} disabled={disabled} className="size-5 shrink-0 accent-[var(--ink-primary)]" />
      <span>{label}</span>
    </label>
  );
}

// ---------- Metas ----------

export function GoalDialog({ open, goal, onClose }: { open: boolean; goal: SavingsGoal | null; onClose: () => void }) {
  const { snapshot, userId, repository, reload } = useFinance();
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState('');
  const [primary, setPrimary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(goal?.title ?? '');
    setTarget(goal ? String(goal.target_amount) : '');
    setDate(goal?.target_date ?? '');
    setPrimary(goal?.is_primary ?? !snapshot.savings_goals.some((item) => item.status === 'active' && item.is_primary));
    setError(null);
    setBusy(false);
  }, [open, goal, snapshot.savings_goals]);

  async function submit() {
    const amount = positiveAmount(target);
    if (!title.trim()) { setError('Escribí un título para la meta.'); return; }
    if (amount === null) { setError('El objetivo debe ser un importe mayor a ₲ 0.'); return; }
    setBusy(true);
    setError(null);
    const input: SavingsGoalInput = { title: title.trim(), target_amount: amount, target_date: date || null, is_primary: primary };
    try {
      if (goal) await repository.updateGoal(userId, goal.id, input);
      else await repository.createGoal(userId, input);
      await reload();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la meta.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open={open} title={goal ? 'Editar meta' : 'Nueva meta'} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} submitLabel={goal ? 'Guardar cambios' : 'Crear meta'}>
      <div className="flex flex-col gap-4">
        <TextField label="Título" value={title} onChange={setTitle} maxLength={80} required autoFocus placeholder="Ej.: Xiaomi POCO F8 Pro…" />
        <MoneyInput label="Objetivo (₲)" raw={target} onRawChange={setTarget} autoFocus={false} />
        <TextField label="Fecha objetivo (opcional)" type="date" value={date} onChange={setDate} />
        <div>
          <CheckField label="Marcar como meta principal" checked={primary} onChange={setPrimary} disabled={Boolean(goal?.is_primary)} />
          <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
            {goal?.is_primary ? 'Para cambiar la principal, usá “Hacer principal” en otra meta.' : 'La meta principal recibe los aportes rapidos del inicio.'}
          </p>
        </div>
        {goal ? <p className="text-xs text-[var(--ink-muted)]">Si archivás esta meta, el saldo acumulado sigue en tu billetera de ahorro y los aportes históricos no se borran.</p> : null}
      </div>
    </FormDialog>
  );
}

// ---------- Gastos fijos ----------

export function RecurringDialog({ open, recurring, onClose }: { open: boolean; recurring: RecurringExpense | null; onClose: () => void }) {
  const { snapshot, userId, repository, reload } = useFinance();
  const accounts = snapshot.accounts.filter((account) => !account.is_archived);
  const categories = snapshot.categories.filter((category) => !category.is_archived && category.kind === 'expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('1');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(recurring?.title ?? '');
    setAmount(recurring ? String(recurring.amount) : '');
    setDueDay(String(recurring?.due_day ?? 1));
    setAccountId(recurring?.account_id ?? accounts[0]?.id ?? '');
    setCategoryId(recurring?.category_id ?? categories[0]?.id ?? '');
    setActive(recurring?.is_active ?? true);
    setError(null);
    setBusy(false);
  }, [open, recurring, snapshot.accounts, snapshot.categories]);

  async function submit() {
    const value = positiveAmount(amount);
    const day = Math.trunc(Number(dueDay));
    if (!title.trim()) { setError('Escribí un título para el gasto fijo.'); return; }
    if (value === null) { setError('El importe debe ser mayor a ₲ 0.'); return; }
    if (!Number.isInteger(day) || day < 1 || day > 31) { setError('El día de vencimiento debe estar entre 1 y 31.'); return; }
    if (!accountId || !categoryId) { setError('Elegí una billetera y una categoría de gasto.'); return; }
    setBusy(true);
    setError(null);
    const input: RecurringExpenseInput = { title: title.trim(), amount: value, due_day: day, account_id: accountId, category_id: categoryId, active };
    try {
      if (recurring) await repository.updateRecurringExpense(userId, recurring.id, input);
      else await repository.createRecurringExpense(userId, input);
      await reload();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el gasto fijo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open={open} title={recurring ? 'Editar gasto fijo' : 'Nuevo gasto fijo'} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} submitLabel={recurring ? 'Guardar cambios' : 'Crear gasto fijo'}>
      <div className="flex flex-col gap-4">
        <TextField label="Título" value={title} onChange={setTitle} maxLength={80} required autoFocus placeholder="Ej.: Alquiler…" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MoneyInput label="Importe (₲)" raw={amount} onRawChange={setAmount} />
          <TextField label="Día de vencimiento" type="number" value={dueDay} onChange={setDueDay} min={1} max={31} inputMode="numeric" required />
        </div>
        {accounts.length === 0 || categories.length === 0 ? (
          <p role="alert" className="rounded-md border border-[var(--semantic-warning)] bg-[var(--semantic-warning)]/10 p-3 text-sm text-[var(--semantic-warning)]">
            Necesitás al menos una billetera y una categoría de gasto para crear un gasto fijo.
          </p>
        ) : null}
        <SelectField label="Billetera" value={accountId} onChange={setAccountId} options={accounts.map((account) => ({ value: account.id, label: account.name }))} />
        <SelectField label="Categoría" value={categoryId} onChange={setCategoryId} options={categories.map((category) => ({ value: category.id, label: category.name }))} />
        <CheckField label="Activo este mes en adelante" checked={active} onChange={setActive} />
        <p className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
          Los cambios aplican a los próximos meses; los pagos ya registrados no se modifican.
        </p>
      </div>
    </FormDialog>
  );
}

// ---------- Por cobrar ----------

export function ReceivableDialog({ open, receivable, onClose }: { open: boolean; receivable: Receivable | null; onClose: () => void }) {
  const { userId, repository, reload } = useFinance();
  const [debtor, setDebtor] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const settled = receivable?.status === 'settled';

  useEffect(() => {
    if (!open || !receivable) return;
    setDebtor(receivable.debtor_name);
    setAmount(String(receivable.amount));
    setNote(receivable.description);
    setError(null);
    setBusy(false);
  }, [open, receivable]);

  async function submit() {
    if (!receivable) return;
    const value = positiveAmount(amount);
    if (!debtor.trim()) { setError('Escribí el nombre de la persona.'); return; }
    if (value === null) { setError('El monto debe ser mayor a ₲ 0.'); return; }
    setBusy(true);
    setError(null);
    const input: ReceivableUpdateInput = { debtor_name: debtor.trim(), amount: value, note: note.trim() || null };
    try {
      await repository.updateReceivable(userId, receivable.id, input);
      await reload();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la deuda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open={open} title="Editar deuda por cobrar" onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} submitLabel="Guardar cambios">
      <div className="flex flex-col gap-4">
        {settled ? (
          <p role="status" className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 text-sm text-[var(--ink-secondary)]">
            Esta deuda ya fue cobrada. Solo podés editar la nota; el monto y la persona quedan bloqueados.
          </p>
        ) : null}
        <TextField label="Persona" value={debtor} onChange={setDebtor} maxLength={80} required disabled={settled} />
        <MoneyInput label="Monto (₲)" raw={amount} onRawChange={setAmount} />
        <TextField label="Nota" value={note} onChange={setNote} maxLength={240} placeholder="Motivo o detalle de la deuda…" />
        <p className="text-xs text-[var(--ink-muted)]">El monto pendiente se descuenta de tu presupuesto hasta que lo cobres.</p>
      </div>
    </FormDialog>
  );
}

// ---------- Billeteras ----------

export function AccountDialog({ open, account, onClose }: { open: boolean; account: Account | null; onClose: () => void }) {
  const { userId, repository, reload } = useFinance();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Account['kind']>('bank_qr');
  const [balance, setBalance] = useState('0');
  const [color, setColor] = useState('#10b981');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const colorId = useId();

  useEffect(() => {
    if (!open) return;
    setName(account?.name ?? '');
    setKind(account?.kind ?? 'bank_qr');
    setBalance(String(account?.initial_balance ?? 0));
    setColor(account?.color ?? '#10b981');
    setError(null);
    setBusy(false);
  }, [open, account]);

  async function submit() {
    const initial = nonNegativeAmount(balance);
    if (!name.trim()) { setError('Escribí un nombre para la billetera.'); return; }
    if (initial === null) { setError('El saldo inicial debe ser un importe mayor o igual a ₲ 0.'); return; }
    setBusy(true);
    setError(null);
    const input: AccountInput = { name: name.trim(), kind, initial_balance: initial, color };
    try {
      if (account) await repository.updateAccount(userId, account.id, input);
      else await repository.createAccount(userId, input);
      await reload();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la billetera.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open={open} title={account ? 'Editar billetera' : 'Nueva billetera'} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} submitLabel={account ? 'Guardar cambios' : 'Crear billetera'}>
      <div className="flex flex-col gap-4">
        <TextField label="Nombre" value={name} onChange={setName} maxLength={50} required autoFocus placeholder="Ej.: Banco Atlas…" />
        <SelectField label="Tipo" value={kind} onChange={(value) => setKind(value as Account['kind'])} options={[
          { value: 'bank_qr', label: 'Banco / QR' },
          { value: 'cash', label: 'Efectivo' },
          { value: 'savings', label: 'Alcancía' },
        ]} />
        <MoneyInput label="Saldo inicial (₲)" raw={balance} onRawChange={setBalance} hint="El saldo actual se calcula con los movimientos." />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={colorId} className="text-sm font-medium text-[var(--ink-secondary)]">Color</label>
          <div className="flex items-center gap-3">
            <input id={colorId} type="color" name="color" value={color} onChange={(event) => setColor(event.target.value)} className="touch h-11 w-14 cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1" />
            <span className="num text-sm text-[var(--ink-secondary)]">{color}</span>
          </div>
        </div>
      </div>
    </FormDialog>
  );
}

// ---------- Categorías ----------

export function CategoryDialog({ open, category, onClose }: { open: boolean; category: Category | null; onClose: () => void }) {
  const { userId, repository, reload } = useFinance();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Category['kind']>('expense');
  const [color, setColor] = useState('#64748b');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const colorId = useId();

  useEffect(() => {
    if (!open) return;
    setName(category?.name ?? '');
    setKind(category?.kind ?? 'expense');
    setColor(category?.color ?? '#64748b');
    setError(null);
    setBusy(false);
  }, [open, category]);

  async function submit() {
    if (!name.trim()) { setError('Escribí un nombre para la categoría.'); return; }
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) { setError('Elegí un color válido.'); return; }
    setBusy(true);
    setError(null);
    const input: CategoryInput = { name: name.trim(), kind, color };
    try {
      if (category) await repository.updateCategory(userId, category.id, input);
      else await repository.createCategory(userId, input);
      await reload();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la categoría.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open={open} title={category ? 'Editar categoría' : 'Nueva categoría'} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} submitLabel={category ? 'Guardar cambios' : 'Crear categoría'}>
      <div className="flex flex-col gap-4">
        <TextField label="Nombre" value={name} onChange={setName} maxLength={50} required autoFocus placeholder="Ej.: Supermercado…" />
        <SelectField label="Tipo" value={kind} onChange={(value) => setKind(value as Category['kind'])} options={[
          { value: 'expense', label: 'Gasto' },
          { value: 'income', label: 'Ingreso' },
        ]} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={colorId} className="text-sm font-medium text-[var(--ink-secondary)]">Color</label>
          <div className="flex items-center gap-3">
            <input id={colorId} type="color" name="color" value={color} onChange={(event) => setColor(event.target.value)} className="touch h-11 w-14 cursor-pointer rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1" />
            <span className="num text-sm text-[var(--ink-secondary)]">{color}</span>
          </div>
        </div>
        <p className="text-xs text-[var(--ink-muted)]">El nombre debe ser único dentro del mismo tipo.</p>
      </div>
    </FormDialog>
  );
}

// ---------- Atajos rápidos ----------

export function ShortcutDialog({ open, shortcut, onClose }: { open: boolean; shortcut: QuickShortcut | null; onClose: () => void }) {
  const { snapshot, userId, repository, reload } = useFinance();
  const accounts = snapshot.accounts.filter((account) => !account.is_archived);
  const categories = snapshot.categories.filter((category) => !category.is_archived && (category.kind === 'expense' || category.id === shortcut?.category_id));
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(shortcut?.title ?? '');
    setAmount(shortcut?.amount === null || shortcut?.amount === undefined ? '' : String(shortcut.amount));
    setAccountId(shortcut?.account_id ?? accounts[0]?.id ?? '');
    setCategoryId(shortcut?.category_id ?? categories[0]?.id ?? '');
    setNote(shortcut?.note ?? '');
    setError(null);
    setBusy(false);
  }, [open, shortcut, snapshot.accounts, snapshot.categories]);

  async function submit() {
    const value = optionalPositiveAmount(amount);
    if (!title.trim()) { setError('Escribí un título para el atajo.'); return; }
    if (value === undefined) { setError('El monto sugerido debe ser mayor a ₲ 0 o quedar vacío.'); return; }
    if (!accountId || !categoryId) { setError('Elegí una billetera y una categoría.'); return; }
    setBusy(true);
    setError(null);
    const input: QuickShortcutInput = { title: title.trim(), amount: value, account_id: accountId, category_id: categoryId, note: note.trim() || null };
    try {
      if (shortcut) await repository.updateShortcut(userId, shortcut.id, input);
      else await repository.createShortcut(userId, input);
      await reload();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el atajo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open={open} title={shortcut ? 'Editar atajo' : 'Nuevo atajo'} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} submitLabel={shortcut ? 'Guardar cambios' : 'Crear atajo'}>
      <div className="flex flex-col gap-4">
        <TextField label="Título" value={title} onChange={setTitle} maxLength={50} required autoFocus placeholder="Ej.: Almuerzo…" />
        <MoneyInput label="Monto sugerido (opcional)" raw={amount} onRawChange={setAmount} hint="Dejalo vacío para escribirlo cada vez." />
        <SelectField label="Billetera" value={accountId} onChange={setAccountId} options={accounts.map((account) => ({ value: account.id, label: account.name }))} />
        <SelectField label="Categoría" value={categoryId} onChange={setCategoryId} options={categories.map((category) => ({ value: category.id, label: category.name }))} />
        <TextField label="Nota por defecto (opcional)" value={note} onChange={setNote} maxLength={160} placeholder="Se completa al usar el atajo…" />
      </div>
    </FormDialog>
  );
}
