import { useState } from 'react';
import { Wallet, Tag, Target, CalendarClock, Zap, Lock, Download, Upload, ShieldCheck } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { TextField, SelectField } from './components/Inputs.tsx';
import { Money } from './components/Money.tsx';
import { exportBackup, exportTransactionsCsv, importBackupFromJson } from '../domain/backup.ts';
import type { FinanceSnapshot } from '../domain/types.ts';
import type { PinAdapter } from './ports.ts';

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SettingsAndBackupView({ pin }: { pin: PinAdapter }) {
  const { snapshot, userId, repository, reload } = useFinance();

  // perfil
  const [name, setName] = useState(snapshot.profile.display_name);
  const [income, setIncome] = useState(String(snapshot.profile.default_monthly_income));
  const [savings, setSavings] = useState(String(snapshot.profile.default_monthly_savings));
  const [ant, setAnt] = useState(String(snapshot.profile.ant_expense_threshold));
  const [startMonth, setStartMonth] = useState(snapshot.profile.tracking_start_month.slice(0, 10));
  const [msg, setMsg] = useState<string | null>(null);

  async function saveProfile() {
    await repository.updateProfile(userId, {
      display_name: name.trim() || 'Ricardo',
      default_monthly_income: Math.max(0, Math.trunc(Number(income) || 0)),
      default_monthly_savings: Math.max(0, Math.trunc(Number(savings) || 0)),
      ant_expense_threshold: Math.max(0, Math.trunc(Number(ant) || 0)),
      tracking_start_month: startMonth,
    });
    await reload(); setMsg('Preferencias guardadas.');
  }

  // PIN
  const [pinA, setPinA] = useState(''); const [pinB, setPinB] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [, force] = useState(0);
  async function enablePin() {
    if (!/^\d{4}$/.test(pinA)) { setPinMsg('PIN de 4 dígitos.'); return; }
    if (pinA !== pinB) { setPinMsg('Los PIN no coinciden.'); return; }
    await pin.setPin(pinA); setPinA(''); setPinB(''); setPinMsg('Bloqueo por PIN activado.'); force((n) => n + 1);
  }
  function disablePin() { pin.clearPin(); setPinMsg('Bloqueo por PIN desactivado.'); force((n) => n + 1); }

  // respaldo
  const [importErr, setImportErr] = useState<string | null>(null);
  function exportJson() {
    const snap: FinanceSnapshot = snapshot;
    const backup = exportBackup(snap, new Date().toISOString());
    download(`weno-vank-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2), 'application/json');
  }
  function exportCsv() { download(`movimientos-${new Date().toISOString().slice(0, 10)}.csv`, exportTransactionsCsv(snapshot.transactions), 'text/csv;charset=utf-8'); }
  async function importJson(file: File) {
    setImportErr(null);
    const text = await file.text();
    const res = importBackupFromJson(text);
    if (!res.ok) { setImportErr('Respaldo inválido: ' + res.errors.slice(0, 5).join('; ')); return; }
    try { await repository.restoreBackup(userId, res.data); await reload(); setMsg('Respaldo importado.'); }
    catch (e) { setImportErr(e instanceof Error ? e.message : 'No se pudo importar.'); }
  }

  const accounts = snapshot.accounts.filter((a) => !a.is_archived);
  const categories = snapshot.categories.filter((c) => !c.is_archived);

  return (
    <div className="flex flex-col gap-4">
      {/* Perfil / reglas */}
      <Card ariaLabel="Reglas financieras">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><ShieldCheck size={18} aria-hidden="true" /> Reglas financieras</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Nombre" value={name} onChange={setName} maxLength={60} />
          <TextField label="Sueldo base (₲)" value={income} onChange={setIncome} inputMode="numeric" />
          <TextField label="Ahorro mensual (₲)" value={savings} onChange={setSavings} inputMode="numeric" />
          <TextField label="Umbral gasto hormiga (₲)" value={ant} onChange={setAnt} inputMode="numeric" />
          <TextField label="Inicio de seguimiento" type="date" value={startMonth} onChange={setStartMonth} />
        </div>
        <Button variant="primary" className="mt-3" onClick={() => void saveProfile()}>Guardar preferencias</Button>
        {msg ? <p role="status" className="mt-2 text-sm text-[var(--emerald)]">{msg}</p> : null}
      </Card>

      {/* PIN */}
      <Card ariaLabel="Bloqueo por PIN">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Lock size={18} aria-hidden="true" /> Bloqueo por PIN</h2>
        <p className="mb-3 text-sm text-[var(--ink-muted)]">PIN local de 4 dígitos. Solo se guarda el hash SHA-256, nunca el PIN. Cerrar sesión siempre disponible.</p>
        {pin.isPinSet() ? (
          <Button variant="danger" onClick={disablePin}>Desactivar PIN</Button>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField label="Nuevo PIN (4 dígitos)" type="password" value={pinA} onChange={(v) => setPinA(v.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="one-time-code" maxLength={4} />
            <TextField label="Confirmar PIN" type="password" value={pinB} onChange={(v) => setPinB(v.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="one-time-code" maxLength={4} />
            <Button variant="primary" onClick={() => void enablePin()}>Activar PIN</Button>
          </div>
        )}
        {pinMsg ? <p role="status" className="mt-2 text-sm text-[var(--ink-muted)]">{pinMsg}</p> : null}
      </Card>

      {/* Billeteras */}
      <Card ariaLabel="Billeteras">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Wallet size={18} aria-hidden="true" /> Billeteras</h2>
        <ul className="mb-3 flex flex-col gap-2">
          {accounts.map((a) => <li key={a.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"><span>{a.name} <span className="text-xs text-[var(--ink-muted)]">· {kindLabel(a.kind)}</span></span><span className="num"><Money amount={a.initial_balance} /></span></li>)}
        </ul>
        <AddAccount userId={userId} repository={repository} reload={reload} />
      </Card>

      {/* Categorías */}
      <Card ariaLabel="Categorías">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Tag size={18} aria-hidden="true" /> Categorías</h2>
        <p className="num text-sm text-[var(--ink-muted)]">{categories.length} categorías activas.</p>
        <AddCategory userId={userId} repository={repository} reload={reload} />
      </Card>

      {/* Metas */}
      <Card ariaLabel="Metas de ahorro">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Target size={18} aria-hidden="true" /> Metas</h2>
        <ul className="mb-3 flex flex-col gap-2">
          {snapshot.savings_goals.filter((g) => g.status !== 'archived').map((g) => <li key={g.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"><span>{g.title}</span><span className="num"><Money amount={g.target_amount} /></span></li>)}
        </ul>
        <AddGoal userId={userId} repository={repository} reload={reload} />
      </Card>

      {/* Gastos fijos */}
      <Card ariaLabel="Gastos fijos">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><CalendarClock size={18} aria-hidden="true" /> Gastos fijos</h2>
        <ul className="mb-3 flex flex-col gap-2">
          {snapshot.recurring_expenses.filter((r) => r.is_active).map((r) => <li key={r.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"><span>{r.title} <span className="text-xs text-[var(--ink-muted)]">· día {r.due_day}</span></span><span className="num"><Money amount={r.amount} /></span></li>)}
        </ul>
        <AddRecurring userId={userId} repository={repository} reload={reload} accounts={accounts} expenseCats={categories.filter((c) => c.kind === 'expense')} />
      </Card>

      {/* Atajos */}
      <Card ariaLabel="Atajos rápidos">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Zap size={18} aria-hidden="true" /> Atajos rápidos</h2>
        <ul className="flex flex-col gap-2">
          {snapshot.quick_shortcuts.map((sc) => (
            <li key={sc.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
              <span>{sc.title}{sc.amount !== null ? <span className="num text-[var(--ink-muted)]"> · <Money amount={sc.amount} /></span> : null}</span>
              <button type="button" onClick={async () => { await repository.deleteQuickShortcut(userId, sc.id); await reload(); }} aria-label={`Borrar ${sc.title}`} className="touch min-h-[44px] px-2 text-sm text-[var(--coral)]">Borrar</button>
            </li>
          ))}
        </ul>
      </Card>

      {/* Respaldo */}
      <Card ariaLabel="Respaldo">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Download size={18} aria-hidden="true" /> Respaldo</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportJson}><Download size={16} aria-hidden="true" /> Exportar JSON</Button>
          <Button variant="secondary" onClick={exportCsv}><Download size={16} aria-hidden="true" /> Exportar CSV</Button>
          <label className="touch inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 text-sm hover:border-[var(--border-strong)]">
            <Upload size={16} aria-hidden="true" /> Importar JSON
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
          </label>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-subtle)]">JSON completo con schemaVersion 1, validado al importar. CSV RFC 4180 de movimientos.</p>
        {importErr ? <p role="alert" className="mt-2 text-sm text-[var(--coral)]">{importErr}</p> : null}
      </Card>
    </div>
  );
}

function kindLabel(k: string): string { return k === 'bank_qr' ? 'Banco / QR' : k === 'cash' ? 'Efectivo' : 'Alcancía'; }

type Repo = ReturnType<typeof useFinance>['repository'];
type Reload = ReturnType<typeof useFinance>['reload'];

function AddAccount({ userId, repository, reload }: { userId: string; repository: Repo; reload: Reload }) {
  const [name, setName] = useState(''); const [kind, setKind] = useState('cash'); const [bal, setBal] = useState('0');
  return <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
    <TextField label="Nombre" value={name} onChange={setName} maxLength={40} />
    <SelectField label="Tipo" value={kind} onChange={setKind} options={[{ value: 'bank_qr', label: 'Banco / QR' }, { value: 'cash', label: 'Efectivo' }, { value: 'savings', label: 'Alcancía' }]} />
    <TextField label="Saldo inicial (₲)" value={bal} onChange={setBal} inputMode="numeric" />
    <Button className="self-end" onClick={async () => { if (!name.trim()) return; await repository.saveAccount(userId, { name: name.trim(), kind: kind as 'bank_qr' | 'cash' | 'savings', initial_balance: Math.trunc(Number(bal) || 0) }); setName(''); setBal('0'); await reload(); }}>Agregar</Button>
  </div>;
}

function AddCategory({ userId, repository, reload }: { userId: string; repository: Repo; reload: Reload }) {
  const [name, setName] = useState(''); const [kind, setKind] = useState('expense');
  return <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
    <TextField label="Nombre" value={name} onChange={setName} maxLength={40} />
    <SelectField label="Tipo" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Gasto' }, { value: 'income', label: 'Ingreso' }]} />
    <Button className="self-end" onClick={async () => { if (!name.trim()) return; await repository.saveCategory(userId, { name: name.trim(), kind: kind as 'expense' | 'income' }); setName(''); await reload(); }}>Agregar</Button>
  </div>;
}

function AddGoal({ userId, repository, reload }: { userId: string; repository: Repo; reload: Reload }) {
  const [title, setTitle] = useState(''); const [target, setTarget] = useState(''); const [date, setDate] = useState('');
  return <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
    <TextField label="Título" value={title} onChange={setTitle} maxLength={80} />
    <TextField label="Objetivo (₲)" value={target} onChange={setTarget} inputMode="numeric" />
    <TextField label="Fecha (opcional)" type="date" value={date} onChange={setDate} />
    <Button className="self-end" onClick={async () => { const t = Math.trunc(Number(target) || 0); if (!title.trim() || t <= 0) return; await repository.saveSavingsGoal(userId, { title: title.trim(), target_amount: t, target_date: date || null, status: 'active' }); setTitle(''); setTarget(''); setDate(''); await reload(); }}>Agregar</Button>
  </div>;
}

function AddRecurring({ userId, repository, reload, accounts, expenseCats }: { userId: string; repository: Repo; reload: Reload; accounts: { id: string; name: string }[]; expenseCats: { id: string; name: string }[] }) {
  const [title, setTitle] = useState(''); const [amount, setAmount] = useState(''); const [day, setDay] = useState('1');
  const [acc, setAcc] = useState(accounts[0]?.id ?? ''); const [cat, setCat] = useState(expenseCats[0]?.id ?? '');
  return <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
    <TextField label="Título" value={title} onChange={setTitle} maxLength={80} />
    <TextField label="Importe (₲)" value={amount} onChange={setAmount} inputMode="numeric" />
    <TextField label="Día del mes" value={day} onChange={setDay} inputMode="numeric" min={1} max={31} type="number" />
    <SelectField label="Billetera" value={acc} onChange={setAcc} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
    <SelectField label="Categoría" value={cat} onChange={setCat} options={expenseCats.map((c) => ({ value: c.id, label: c.name }))} />
    <Button className="self-end" onClick={async () => { const a = Math.trunc(Number(amount) || 0); const d = Math.min(31, Math.max(1, Math.trunc(Number(day) || 1))); if (!title.trim() || a <= 0 || !acc || !cat) return; await repository.saveRecurringExpense(userId, { title: title.trim(), amount: a, due_day: d, account_id: acc, category_id: cat, is_active: true }); setTitle(''); setAmount(''); await reload(); }}>Agregar</Button>
  </div>;
}
