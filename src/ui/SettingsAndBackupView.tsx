import { useState } from 'react';
import { Wallet, Tag, Zap, Lock, Download, Upload, ShieldCheck, Palette, Plus, Pencil, Trash2, Sparkles } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { TextField } from './components/Inputs.tsx';
import { Money } from './components/Money.tsx';
import { AccountDialog, CategoryDialog, ShortcutDialog } from './components/EntityDialogs.tsx';
import { ConfirmDialog } from './components/FormDialog.tsx';
import { AdminInviteCard } from './components/AdminInviteCard.tsx';
import { AdminPeopleCard } from './components/AdminPeopleCard.tsx';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { MotionToggle } from './components/MotionToggle.tsx';
import { todayAsuncionIso } from '../domain/formatters.ts';
import { exportBackup, exportTransactionsCsv, importBackupFromJson } from '../domain/backup.ts';
import type { Account, Category, FinanceSnapshot, QuickShortcut } from '../domain/types.ts';
import type { PinAdapter } from './ports.ts';
import { canDeleteAccount, canDeleteCategory } from '../domain/guards.ts';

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
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingPreferences, setSavingPreferences] = useState(false);

  async function saveProfile() {
    if (savingPreferences) return;
    setSavingPreferences(true);
    setMsg(null);
    setProfileError(null);
    try {
      await repository.updateProfile(userId, {
        display_name: name.trim().slice(0, 60) || 'Usuario',
        default_monthly_income: Math.max(0, Math.trunc(Number(income) || 0)),
        default_monthly_savings: Math.max(0, Math.trunc(Number(savings) || 0)),
        ant_expense_threshold: Math.max(0, Math.trunc(Number(ant) || 0)),
        tracking_start_month: startMonth,
      });
      await reload();
      setMsg('Preferencias guardadas.');
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : 'No se pudieron guardar las preferencias.');
    } finally {
      setSavingPreferences(false);
    }
  }

  // PIN
  const [pinA, setPinA] = useState(''); const [pinB, setPinB] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [, force] = useState(0);
  async function enablePin() {
    if (pinBusy) return;
    if (!/^\d{4}$/.test(pinA)) { setPinMsg('PIN de 4 dígitos.'); return; }
    if (pinA !== pinB) { setPinMsg('Los PIN no coinciden.'); return; }
    setPinBusy(true);
    setPinMsg(null);
    try {
      await pin.setPin(userId, pinA);
      setPinA('');
      setPinB('');
      setPinMsg('Bloqueo por PIN activado.');
      force((n) => n + 1);
    } catch (e) {
      setPinMsg(e instanceof Error ? e.message : 'No se pudo activar el PIN.');
    } finally {
      setPinBusy(false);
    }
  }
  function disablePin() { pin.clearPin(userId); setPinMsg('Bloqueo por PIN desactivado.'); force((n) => n + 1); }

  // respaldo
  const [importErr, setImportErr] = useState<string | null>(null);
  function exportJson() {
    const snap: FinanceSnapshot = snapshot;
    const backup = exportBackup(snap, new Date().toISOString());
    download(`weno-vank-${todayAsuncionIso()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  }
  function exportCsv() { download(`movimientos-${todayAsuncionIso()}.csv`, exportTransactionsCsv(snapshot), 'text/csv;charset=utf-8'); }
  async function importJson(file: File) {
    setImportErr(null);
    const text = await file.text();
    const res = importBackupFromJson(text);
    if (!res.ok) { setImportErr('La copia de seguridad no es válida. Revisá el archivo e intentá de nuevo.'); return; }
    try { await repository.restoreBackup(userId, res.data); await reload(); setMsg('Copia de seguridad importada.'); }
    catch (e) { setImportErr(e instanceof Error ? e.message : 'No se pudo importar.'); }
  }

  const accounts = snapshot.accounts.filter((a) => !a.is_archived);
  const categories = snapshot.categories.filter((c) => !c.is_archived);

  const [accountEditor, setAccountEditor] = useState<{ open: boolean; account: Account | null }>({ open: false, account: null });
  const [categoryEditor, setCategoryEditor] = useState<{ open: boolean; category: Category | null }>({ open: false, category: null });
  const [shortcutEditor, setShortcutEditor] = useState<{ open: boolean; shortcut: QuickShortcut | null }>({ open: false, shortcut: null });
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'account' | 'category' | 'shortcut'; id: string; name: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function accountGuard(accountId: string) {
    return canDeleteAccount({
      accountId,
      accounts: snapshot.accounts,
      transactions: snapshot.transactions,
      recurringExpenses: snapshot.recurring_expenses,
      quickShortcuts: snapshot.quick_shortcuts,
    });
  }

  function categoryGuard(categoryId: string) {
    return canDeleteCategory({
      categoryId,
      transactions: snapshot.transactions,
      recurringExpenses: snapshot.recurring_expenses,
      quickShortcuts: snapshot.quick_shortcuts,
    });
  }

  function accountMovementCount(accountId: string): number {
    return snapshot.transactions.filter((tx) => tx.account_id === accountId || tx.destination_account_id === accountId).length;
  }

  function accountName(id: string): string {
    return snapshot.accounts.find((account) => account.id === id)?.name ?? 'Billetera eliminada';
  }

  function categoryName(id: string): string {
    return snapshot.categories.find((category) => category.id === id)?.name ?? 'Categoría eliminada';
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      if (deleteTarget.kind === 'account') await repository.deleteAccount(userId, deleteTarget.id);
      else if (deleteTarget.kind === 'category') await repository.deleteCategory(userId, deleteTarget.id);
      else await repository.deleteShortcut(userId, deleteTarget.id);
      await reload();
      setDeleteTarget(null);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'No se pudo eliminar.');
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="enter">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Ajustes</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">Billeteras, categorías, atajos, seguridad y respaldo.</p>
      </header>

      {/* Perfil / reglas */}
      <Card ariaLabel="Reglas financieras">
        <h2 id="settings-profile-title" className="mb-3 flex items-center gap-2 font-semibold"><ShieldCheck size={18} aria-hidden="true" /> Preferencias financieras</h2>
        <form aria-labelledby="settings-profile-title" noValidate onSubmit={(event) => { event.preventDefault(); void saveProfile(); }}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField label="Alias o apodo" value={name} onChange={setName} autoComplete="nickname" maxLength={60} />
            <TextField label="Sueldo base (₲)" value={income} onChange={setIncome} inputMode="numeric" />
            <TextField label="Ahorro mensual (₲)" value={savings} onChange={setSavings} inputMode="numeric" />
            <TextField label="Límite de gasto hormiga (₲)" value={ant} onChange={setAnt} inputMode="numeric" />
            <TextField label="Inicio de seguimiento" type="date" value={startMonth} onChange={setStartMonth} />
          </div>
          <Button type="submit" variant="primary" className="mt-3" disabled={savingPreferences}>{savingPreferences ? 'Guardando…' : 'Guardar preferencias'}</Button>
          {msg ? <p role="status" className="badge badge-positive mt-2">{msg}</p> : null}
          {profileError ? <p role="alert" className="badge badge-negative mt-2 rounded-xl px-3 py-2" style={{ whiteSpace: 'normal' }}>{profileError}</p> : null}
        </form>
      </Card>

      <AdminInviteCard />

      <AdminPeopleCard />

      {/* Apariencia */}
      <Card ariaLabel="Apariencia">
        <h2 className="mb-1 flex items-center gap-2 font-semibold"><Palette size={18} aria-hidden="true" /> Apariencia</h2>
        <p className="mb-3 text-sm text-[var(--ink-secondary)]">
          {snapshot.profile.pink_mode ? 'Tema oscuro carbón, claro papel o rosita.' : 'Tema oscuro carbón o claro papel.'} La elección se guarda en este dispositivo.
        </p>
        <ThemeToggle variant="segmented" allowPink={snapshot.profile.pink_mode} />
        <h3 className="mb-1 mt-5 flex items-center gap-2 font-semibold"><Sparkles size={18} aria-hidden="true" /> Animaciones</h3>
        <p className="mb-3 text-sm text-[var(--ink-secondary)]">Entradas de gráficos, contadores y transiciones de vistas.</p>
        <MotionToggle />
      </Card>

      {/* PIN */}
      <Card ariaLabel="Bloqueo por PIN">
        <h2 id="settings-pin-title" className="mb-3 flex items-center gap-2 font-semibold"><Lock size={18} aria-hidden="true" /> Bloqueo por PIN</h2>
        <p className="mb-3 text-sm text-[var(--ink-secondary)]">PIN local de 4 dígitos. Solo guardamos una verificación interna, nunca el PIN. Cerrar sesión siempre disponible.</p>
        {pin.isPinSet(userId) ? (
          <Button variant="danger" onClick={disablePin}>Desactivar PIN</Button>
        ) : (
          <form aria-labelledby="settings-pin-title" noValidate onSubmit={(event) => { event.preventDefault(); void enablePin(); }}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField label="Nuevo PIN (4 dígitos)" type="password" value={pinA} onChange={(v) => setPinA(v.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="one-time-code" maxLength={4} />
              <TextField label="Confirmar PIN" type="password" value={pinB} onChange={(v) => setPinB(v.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="one-time-code" maxLength={4} />
              <Button type="submit" variant="primary" disabled={pinBusy}>{pinBusy ? 'Activando…' : 'Activar PIN'}</Button>
            </div>
          </form>
        )}
        {pinMsg ? <p role="status" className="chip mt-2">{pinMsg}</p> : null}
      </Card>

      {/* Billeteras */}
      <Card ariaLabel="Mis billeteras">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold"><Wallet size={18} aria-hidden="true" /> Mis billeteras</h2>
            <p className="text-xs text-[var(--ink-secondary)]">El saldo actual se calcula con tus movimientos.</p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setAccountEditor({ open: true, account: null })}><Plus size={16} aria-hidden="true" /> Nueva billetera</Button>
        </div>
        {accounts.length === 0 ? <p className="text-sm text-[var(--ink-secondary)]">Sin billeteras activas.</p> : (
          <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {accounts.map((account) => {
              const guard = accountGuard(account.id);
              const movements = accountMovementCount(account.id);
              const deleteLabel = guard.allowed ? 'Eliminar' : guard.usageCount > 0 ? 'En uso (' + guard.usageCount + ' mov.)' : 'Única billetera';
              return (
                <li key={account.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex min-w-0 items-center gap-2 font-medium">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: account.color }} aria-hidden="true" />
                      <span className="truncate" title={account.name}>{account.name}</span>
                    </p>
                    <p className="num text-xs text-[var(--ink-secondary)]">{kindLabel(account.kind)} · Saldo inicial <Money amount={account.initial_balance} /> · {movements} {movements === 1 ? 'movimiento' : 'movimientos'}</p>
                  </div>
                  <div className="flex flex-wrap gap-1 sm:justify-end">
                    <Button size="sm" variant="ghost" onClick={() => setAccountEditor({ open: true, account })} aria-label={'Editar billetera ' + account.name}><Pencil size={15} aria-hidden="true" /> Editar</Button>
                    <Button size="sm" variant="ghost" disabled={!guard.allowed} title={guard.reason} onClick={() => setDeleteTarget({ kind: 'account', id: account.id, name: account.name })} aria-label={guard.allowed ? 'Eliminar billetera ' + account.name : guard.reason} className="text-[var(--semantic-negative)]">
                      <Trash2 size={15} aria-hidden="true" /> {deleteLabel}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Categorías */}
      <Card ariaLabel="Categorías">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold"><Tag size={18} aria-hidden="true" /> Categorías</h2>
            <p className="num text-xs text-[var(--ink-secondary)]">{categories.length} categorías activas.</p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setCategoryEditor({ open: true, category: null })}><Plus size={16} aria-hidden="true" /> Nueva categoría</Button>
        </div>
        {(['expense', 'income'] as const).map((kind) => {
          const list = categories.filter((category) => category.kind === kind);
          return (
            <div key={kind} className="mt-4 first:mt-0">
              <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">{kind === 'expense' ? 'Gastos' : 'Ingresos'}</h3>
              {list.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-secondary)]">Sin categorías.</p> : (
                <ul className="mt-2 divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                  {list.map((category) => {
                    const guard = categoryGuard(category.id);
                    const deleteLabel = guard.allowed ? 'Eliminar' : 'En uso (' + guard.usageCount + ')';
                    return (
                      <li key={category.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} aria-hidden="true" />
                          <span className="truncate font-medium" title={category.name}>{category.name}</span>
                          <span className="num shrink-0 text-xs text-[var(--ink-muted)]">{guard.usageCount === 0 ? 'Sin uso' : guard.usageCount === 1 ? '1 uso' : guard.usageCount + ' usos'}</span>
                        </div>
                        <div className="flex flex-wrap gap-1 sm:justify-end">
                          <Button size="sm" variant="ghost" onClick={() => setCategoryEditor({ open: true, category })} aria-label={'Editar categoría ' + category.name}><Pencil size={15} aria-hidden="true" /> Editar</Button>
                          <Button size="sm" variant="ghost" disabled={!guard.allowed} title={guard.reason} onClick={() => setDeleteTarget({ kind: 'category', id: category.id, name: category.name })} aria-label={guard.allowed ? 'Eliminar categoría ' + category.name : guard.reason} className="text-[var(--semantic-negative)]">
                            <Trash2 size={15} aria-hidden="true" /> {deleteLabel}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </Card>

      {/* Atajos */}
      <Card ariaLabel="Atajos rápidos">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold"><Zap size={18} aria-hidden="true" /> Atajos rápidos</h2>
            <p className="text-xs text-[var(--ink-secondary)]">Botones que prellenan un movimiento.</p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setShortcutEditor({ open: true, shortcut: null })}><Plus size={16} aria-hidden="true" /> Nuevo atajo</Button>
        </div>
        {snapshot.quick_shortcuts.length === 0 ? <p className="text-sm text-[var(--ink-secondary)]">Sin atajos. Creá uno para cargar gastos en dos toques.</p> : (
          <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {snapshot.quick_shortcuts.map((shortcut) => (
              <li key={shortcut.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate font-medium" title={shortcut.title}>{shortcut.title}</p>
                  <p className="num truncate text-xs text-[var(--ink-secondary)]">
                    {accountName(shortcut.account_id)} · {categoryName(shortcut.category_id)}
                    {shortcut.amount !== null ? <> · <Money amount={shortcut.amount} /></> : ' · monto libre'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1 sm:justify-end">
                  <Button size="sm" variant="ghost" onClick={() => setShortcutEditor({ open: true, shortcut })} aria-label={'Editar atajo ' + shortcut.title}><Pencil size={15} aria-hidden="true" /> Editar</Button>
                  <Button size="sm" variant="ghost" className="text-[var(--semantic-negative)]" onClick={() => setDeleteTarget({ kind: 'shortcut', id: shortcut.id, name: shortcut.title })} aria-label={'Eliminar atajo ' + shortcut.title}><Trash2 size={15} aria-hidden="true" /> Eliminar</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Respaldo */}
      <Card ariaLabel="Copia de seguridad">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Download size={18} aria-hidden="true" /> Copia de seguridad</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportJson}><Download size={16} aria-hidden="true" /> Descargar copia completa</Button>
          <Button variant="secondary" onClick={exportCsv}><Download size={16} aria-hidden="true" /> Descargar movimientos</Button>
          <label className="touch inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 text-sm hover:border-[var(--border-strong)] focus-within:border-[var(--border-strong)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-surface)]">
            <Upload size={16} aria-hidden="true" /> Restaurar copia
            <input
              type="file"
              name="backup_file"
              accept="application/json,.json"
              className="sr-only"
              aria-describedby={importErr ? 'backup-import-error' : undefined}
              aria-invalid={importErr ? true : undefined}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">La copia completa incluye todos tus datos. El archivo de movimientos sirve para abrirlo en una planilla de cálculo.</p>
        {importErr ? <p id="backup-import-error" role="alert" className="mt-2 text-sm text-[var(--semantic-negative)]">{importErr}</p> : null}
      </Card>

      <AccountDialog open={accountEditor.open} account={accountEditor.account} onClose={() => setAccountEditor({ open: false, account: null })} />
      <CategoryDialog open={categoryEditor.open} category={categoryEditor.category} onClose={() => setCategoryEditor({ open: false, category: null })} />
      <ShortcutDialog open={shortcutEditor.open} shortcut={shortcutEditor.shortcut} onClose={() => setShortcutEditor({ open: false, shortcut: null })} />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget?.kind === 'account' ? 'Eliminar billetera' : deleteTarget?.kind === 'category' ? 'Eliminar categoría' : 'Eliminar atajo'}
        confirmLabel="Eliminar"
        onClose={() => { if (!deleteBusy) setDeleteTarget(null); }}
        onConfirm={() => void confirmDelete()}
        busy={deleteBusy}
        error={deleteError}
        message={deleteTarget ? (
          <div className="flex flex-col gap-2">
            <p>Se va a eliminar <strong className="text-[var(--ink-primary)]">{deleteTarget.name}</strong>.</p>
            <p>{deleteTarget.kind === 'account' ? 'Solo se puede eliminar una billetera sin movimientos, gastos fijos ni atajos.' : deleteTarget.kind === 'category' ? 'Solo se puede eliminar una categoría sin movimientos, gastos fijos ni atajos.' : 'El atajo deja de aparecer al cargar un movimiento.'}</p>
          </div>
        ) : null}
      />
    </div>
  );
}

function kindLabel(k: string): string { return k === 'bank_qr' ? 'Banco / QR' : k === 'cash' ? 'Efectivo' : 'Alcancía'; }
