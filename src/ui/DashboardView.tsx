import { useMemo, useState } from 'react';
import {
  ArrowDownLeft, ArrowUpRight, Banknote, CalendarCheck, Flame, Landmark, Pencil, PiggyBank, Plus,
  ShieldCheck, Sparkles, Star, Target, TrendingUp, Trash2, Users, Wallet, Zap,
} from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { formatDatePY, formatPercent, todayAsuncionIso } from '../domain/formatters.ts';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { Money } from './components/Money.tsx';
import { TransactionsTable } from './components/TransactionsTable.tsx';
import { GoalDialog, ReceivableDialog, RecurringDialog } from './components/EntityDialogs.tsx';
import { ConfirmDialog } from './components/FormDialog.tsx';
import { CumulativePacingChart } from './components/charts/CumulativePacingChart.tsx';
import {
  computeAccountBalances, computeGoalProgress, computeMonthlyMetrics, daysInMonth, isInMonth,
} from '../domain/ledger.ts';
import type { PacingStatus } from '../domain/ledger.ts';
import { computeDailyCumulativeSeries } from '../domain/analytics.ts';
import { computeGoalDeletionSummary } from '../domain/guards.ts';
import { buildViewHref, isPlainLeftClick } from './navigation.ts';
import type { AccountKind, Receivable, RecurringExpense, SavingsGoal } from '../domain/types.ts';

function dueDate(month: string, dueDay: number): string {
  const dm = daysInMonth(month);
  const d = Math.min(Math.max(1, Math.trunc(dueDay)), dm);
  return month + '-' + String(d).padStart(2, '0');
}

const PACING: Record<PacingStatus, { label: string; color: string; dot: string }> = {
  on_track: { label: 'En ritmo', color: 'text-[var(--ink-secondary)]', dot: 'bg-[var(--semantic-positive)]' },
  caution: { label: 'Precaución', color: 'text-[var(--semantic-warning)]', dot: 'bg-[var(--semantic-warning)]' },
  over: { label: 'Excedido', color: 'text-[var(--semantic-negative)]', dot: 'bg-[var(--semantic-negative)]' },
};

/** Indicador cromático mínimo por tipo de billetera. */
function walletDot(kind: AccountKind): string {
  if (kind === 'savings') return 'bg-[var(--semantic-positive)]';
  if (kind === 'cash') return 'bg-[var(--semantic-warning)]';
  return 'bg-[var(--ink-muted)]';
}

export function DashboardView({ month, privacy, onOpenTransaction, onOpenAnalytics, onOpenHistory }: {
  month: string; privacy: boolean; onOpenTransaction: () => void; onOpenAnalytics: () => void; onOpenHistory: () => void;
}) {
  const { snapshot, userId, repository, reload } = useFinance();
  const today = todayAsuncionIso();
  const [goalEditor, setGoalEditor] = useState<{ open: boolean; goal: SavingsGoal | null }>({ open: false, goal: null });
  const [recurringEditor, setRecurringEditor] = useState<{ open: boolean; recurring: RecurringExpense | null }>({ open: false, recurring: null });
  const [receivableEditor, setReceivableEditor] = useState<Receivable | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'goal'; item: SavingsGoal } | { kind: 'recurring'; item: RecurringExpense } | { kind: 'receivable'; item: Receivable } | null
  >(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);
  const balances = useMemo(() => computeAccountBalances(accounts, snapshot.transactions), [accounts, snapshot.transactions]);

  const metrics = useMemo(() => computeMonthlyMetrics({
    month, profile: snapshot.profile, transactions: snapshot.transactions,
    recurringExpenses: snapshot.recurring_expenses, receivables: snapshot.receivables, today,
  }), [month, snapshot, today]);

  const budgetPool = metrics.monthIncome + metrics.carryoverPreviousMonths - metrics.monthSavings;
  const series = useMemo(() => computeDailyCumulativeSeries({
    month, transactions: snapshot.transactions, availableBudgetPool: Math.max(0, budgetPool), todayIso: today,
  }), [month, snapshot.transactions, budgetPool, today]);

  const activeGoals = useMemo(() => snapshot.savings_goals
    .filter((g) => g.status === 'active')
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.created_at.localeCompare(b.created_at)),
  [snapshot.savings_goals]);
  const primaryGoal = activeGoals.find((g) => g.is_primary) ?? activeGoals[0] ?? null;
  const goalProgress = primaryGoal ? computeGoalProgress(primaryGoal, snapshot.transactions) : null;
  const savingsAccount = accounts.find((a) => a.kind === 'savings') ?? null;
  const bankAccount = accounts.find((a) => a.kind === 'bank_qr') ?? accounts[0] ?? null;

  const pendingReceivables = snapshot.receivables.filter((r) => r.status === 'pending');
  const monthlySalaryDone = snapshot.transactions.some((t) => t.is_monthly_salary && isInMonth(t.occurred_on, month));
  const monthlySavingsDone = snapshot.transactions.some((t) => t.type === 'savings_contribution' && isInMonth(t.occurred_on, month));
  const incomeCategory = snapshot.categories.find((c) => c.kind === 'income' && !c.is_archived && c.name.toLowerCase().includes('sueldo'))
    ?? snapshot.categories.find((c) => c.kind === 'income' && !c.is_archived) ?? null;

  const paidRecurring = new Set(snapshot.transactions.filter((t) => t.recurring_expense_id && isInMonth(t.occurred_on, month)).map((t) => t.recurring_expense_id));
  const recurringThisMonth = snapshot.recurring_expenses.filter((r) => r.is_active);
  const pendingRecurringCount = recurringThisMonth.filter((r) => !paidRecurring.has(r.id)).length;

  const recentTransactions = useMemo(() => [...snapshot.transactions]
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at))
    .slice(0, 8), [snapshot.transactions]);

  const pacing = PACING[metrics.pacingStatus];
  const remainingDays = Math.max(0, series.daysInMonth - series.elapsedDays);
  const paceLine = series.elapsedDays === 0
    ? 'Mes futuro · ' + series.daysInMonth + ' días'
    : series.elapsedDays >= series.daysInMonth
      ? 'Mes cerrado · ' + series.daysInMonth + ' días'
      : 'Día ' + series.elapsedDays + ' de ' + series.daysInMonth + ' · ' + remainingDays + (remainingDays === 1 ? ' día' : ' días') + ' por delante';
  const breakdown: Array<{ label: string; value: number; tone?: string; signed?: boolean }> = [
    { label: 'Ingresos', value: metrics.monthIncome, tone: 'text-[var(--semantic-positive)]' },
    { label: 'Sobrante del mes anterior', value: metrics.carryoverPreviousMonths, signed: true },
    { label: 'Gastos', value: metrics.monthExpenses, tone: 'text-[var(--semantic-negative)]' },
    { label: 'Ahorro', value: metrics.monthSavings },
  ];

  const deleteGoal = deleteTarget?.kind === 'goal' ? deleteTarget.item : null;
  const deleteRecurring = deleteTarget?.kind === 'recurring' ? deleteTarget.item : null;
  const deleteReceivable = deleteTarget?.kind === 'receivable' ? deleteTarget.item : null;
  const deleteSummary = deleteGoal ? computeGoalDeletionSummary(deleteGoal, snapshot.transactions) : null;

  async function registerSalary() {
    if (!bankAccount || !incomeCategory) return;
    await repository.createTransaction(userId, {
      type: 'income', amount: snapshot.profile.default_monthly_income, occurred_on: month + '-01', account_id: bankAccount.id,
      category_id: incomeCategory.id, destination_account_id: null, savings_goal_id: null, recurring_expense_id: null, receivable_id: null,
      note: 'Sueldo mensual', tags: [], is_monthly_salary: true,
    });
    await reload();
  }

  async function apartarAhorro() {
    if (!bankAccount || !savingsAccount || !primaryGoal) return;
    await repository.createSavingsContribution(userId, {
      account_id: bankAccount.id, destination_account_id: savingsAccount.id, savings_goal_id: primaryGoal.id,
      amount: snapshot.profile.default_monthly_savings, occurred_on: today, note: 'Ahorro mensual',
    });
    await reload();
  }

  async function settle(receivableId: string) {
    const acc = bankAccount?.id ?? accounts[0]?.id;
    if (!acc) return;
    await repository.settleReceivable(userId, receivableId, acc, today);
    await reload();
  }

  async function markPaid(rec: RecurringExpense) {
    await repository.markRecurringPaid(userId, rec, dueDate(month, rec.due_day));
    await reload();
  }

  async function sweep() {
    if (!bankAccount || !savingsAccount || !primaryGoal) return;
    await repository.sweepCarryoverToGoal(userId, { month, accountId: bankAccount.id, destinationAccountId: savingsAccount.id, savingsGoalId: primaryGoal.id, occurredOn: today });
    await reload();
  }

  async function makePrimary(goal: SavingsGoal) {
    setActionError(null);
    try {
      await repository.setPrimaryGoal(userId, goal.id);
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'No se pudo cambiar la meta principal.');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      if (deleteTarget.kind === 'goal') await repository.deleteGoal(userId, deleteTarget.item.id);
      else if (deleteTarget.kind === 'recurring') await repository.deleteRecurringExpense(userId, deleteTarget.item.id);
      else await repository.deleteReceivable(userId, deleteTarget.item.id);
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
      {/* ---- cabecera de banca privada ---- */}
      <header className="border-b border-[var(--border-hairline)] pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--ink-muted)]">Resumen del mes</h1>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">Saldo disponible real</p>
            <p className="num mt-0.5 text-[32px] font-semibold leading-none tracking-tight sm:text-[36px]"><Money amount={metrics.availableBudget} masked={privacy} /></p>
            <p className="num mt-2 text-xs text-[var(--ink-muted)]">Después de fijos: <Money amount={metrics.availableAfterPendingRecurring} masked={privacy} /> · {paceLine}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={'inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium ' + pacing.color}>
              <span className={'size-1.5 rounded-full ' + pacing.dot} aria-hidden="true" />{pacing.label}
            </span>
            <a
              href={buildViewHref('analytics', month)}
              onClick={(event) => { if (!isPlainLeftClick(event)) return; event.preventDefault(); onOpenAnalytics(); }}
              className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
            >
              <TrendingUp size={16} aria-hidden="true" /> Ver análisis
            </a>
          </div>
        </div>

        <dl className="num mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
          {breakdown.map((item, index) => (
            <div key={item.label} className="inline-flex items-baseline gap-1.5">
              {index > 0 ? <span aria-hidden="true" className="pr-0.5 text-[var(--ink-muted)]">·</span> : null}
              <dt className="text-xs text-[var(--ink-secondary)]">{item.label}</dt>
              <dd className={item.tone ?? 'text-[var(--ink-primary)]'}><Money amount={item.value} masked={privacy} signed={item.signed} /></dd>
            </div>
          ))}
        </dl>
      </header>

      {actionError ? <p role="alert" className="rounded-md border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{actionError}</p> : null}

      {/* ---- ritmo de gasto + meta ---- */}
      <div className="grid gap-4 2xl:grid-cols-12">
        <Card ariaLabel="Ritmo de gasto del mes" className="2xl:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Ritmo de gasto</h2>
            <span className="num text-xs text-[var(--ink-secondary)]">Disponible por día <span className="font-medium text-[var(--ink-primary)]"><Money amount={metrics.dailyAllowance} masked={privacy} /></span></span>
          </div>
          <CumulativePacingChart series={series} privacy={privacy} />
        </Card>

        <Card ariaLabel="Metas de ahorro activas" className="flex flex-col sm:max-[1535px]:grid sm:max-[1535px]:grid-cols-2 sm:max-[1535px]:items-start sm:max-[1535px]:gap-4 2xl:col-span-4">
          <div className="flex items-center justify-between gap-2 sm:max-[1535px]:col-span-2">
            <h2 className="flex items-center gap-2 font-semibold"><Target size={17} aria-hidden="true" className="text-[var(--ink-secondary)]" /> Metas</h2>
            <Button variant="ghost" size="sm" onClick={() => setGoalEditor({ open: true, goal: null })} aria-label="Nueva meta">
              <Plus size={16} aria-hidden="true" /> <span className="hidden sm:inline">Nueva meta</span>
            </Button>
          </div>

          {activeGoals.length === 0 ? (
            <div className="mt-3 rounded-md border border-dashed border-[var(--border-hairline)] p-4 text-center sm:max-[1535px]:col-span-2">
              <p className="text-sm text-[var(--ink-secondary)]">Todavía no tenés una meta activa.</p>
              <Button variant="secondary" size="sm" className="mt-2" onClick={() => setGoalEditor({ open: true, goal: null })}>
                <Plus size={16} aria-hidden="true" /> Crear meta
              </Button>
            </div>
          ) : (
            <ul className="mt-3 flex flex-col gap-2 sm:max-[1535px]:mt-0">
              {activeGoals.map((goal) => {
                const progress = computeGoalProgress(goal, snapshot.transactions);
                return (
                  <li key={goal.id} className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium" title={goal.title}>{goal.title}</p>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {goal.is_primary ? 'Meta principal' : 'Meta activa'}{goal.target_date ? ' · ' + formatDatePY(goal.target_date) : ''}
                        </p>
                      </div>
                      <span className="num shrink-0 whitespace-nowrap text-sm text-[var(--ink-secondary)]">{formatPercent(progress.ratio * 100, { decimals: 0 })}</span>
                    </div>
                    <p className="num mt-1 text-sm text-[var(--ink-secondary)]">
                      <Money amount={progress.saved} masked={privacy} /> <span className="text-[var(--ink-muted)]">/</span> <Money amount={progress.target} masked={privacy} />
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]" role="progressbar" aria-valuenow={Math.round(progress.ratio * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={'Progreso de ' + goal.title}>
                      <div className="h-full rounded-full bg-[var(--ink-primary)] transition-[width]" style={{ width: (progress.ratio * 100).toFixed(1) + '%' }} />
                    </div>
                    <p className="num mt-2 text-xs text-[var(--ink-muted)]">Faltan <Money amount={progress.remaining} masked={privacy} /></p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setGoalEditor({ open: true, goal })} aria-label={'Editar meta ' + goal.title}>
                        <Pencil size={15} aria-hidden="true" /> Editar
                      </Button>
                      {!goal.is_primary ? (
                        <Button variant="ghost" size="sm" onClick={() => void makePrimary(goal)} aria-label={'Hacer principal la meta ' + goal.title}>
                          <Star size={15} aria-hidden="true" /> Hacer principal
                        </Button>
                      ) : null}
                      <Button variant="ghost" size="sm" className="text-[var(--semantic-negative)]" onClick={() => setDeleteTarget({ kind: 'goal', item: goal })} aria-label={'Eliminar meta ' + goal.title}>
                        <Trash2 size={15} aria-hidden="true" /> Eliminar
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {primaryGoal && goalProgress ? (
            <div className="mt-3 flex flex-col gap-2 border-t border-[var(--border-hairline)] pt-3 sm:max-[1535px]:mt-0 sm:max-[1535px]:border-t-0 sm:max-[1535px]:pt-0">
              <Button variant="secondary" size="sm" onClick={onOpenTransaction}><PiggyBank size={16} aria-hidden="true" /> Aporte rápido</Button>
              {metrics.carryoverPreviousMonths > 0 && savingsAccount ? (
                <Button variant="primary" size="sm" onClick={() => void sweep()}><Sparkles size={16} aria-hidden="true" /> Mandar sobrante a la meta</Button>
              ) : null}
              {metrics.carryoverPreviousMonths > 0 ? <p className="num text-xs text-[var(--ink-muted)]">Sobrante acumulado: <Money amount={metrics.carryoverPreviousMonths} masked={privacy} /></p> : null}
            </div>
          ) : null}
        </Card>
      </div>

      {/* ---- billeteras en tira ---- */}
      <Card ariaLabel="Billeteras">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold"><Wallet size={17} aria-hidden="true" className="text-[var(--ink-secondary)]" /> Billeteras</h2>
          <Button variant="ghost" size="sm" onClick={onOpenTransaction}><ArrowUpRight size={16} aria-hidden="true" /> Transferir</Button>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {balances.map((b) => (
            <div key={b.accountId} className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className={'size-1.5 shrink-0 rounded-full opacity-70 ' + walletDot(b.kind)} aria-hidden="true" />
                {b.kind === 'savings' ? <PiggyBank size={15} aria-hidden="true" /> : b.kind === 'cash' ? <Banknote size={15} aria-hidden="true" /> : <Landmark size={15} aria-hidden="true" />}
                <span className="truncate text-sm text-[var(--ink-secondary)]">{b.name}</span>
              </span>
              <span className="num shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums"><Money amount={b.balance} masked={privacy} /></span>
            </div>
          ))}
        </div>
      </Card>

      {/* ---- acciones, hormiga y por cobrar ---- */}
      <div className="grid gap-4 xl:grid-cols-12">
        <Card ariaLabel="Acciones rápidas" className="xl:col-span-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><Zap size={17} aria-hidden="true" className="text-[var(--ink-secondary)]" /> Acciones rápidas</h2>
          <div className="flex flex-col gap-2">
            <Button variant="primary" disabled={monthlySalaryDone || !bankAccount || !incomeCategory} onClick={() => void registerSalary()}>
              <ArrowDownLeft size={18} aria-hidden="true" /> Registrar sueldo
            </Button>
            <p className="num -mt-1 text-xs text-[var(--ink-muted)]"><Money amount={snapshot.profile.default_monthly_income} masked={privacy} />{monthlySalaryDone ? ' · ya registrado este mes' : ''}</p>
            <Button variant="secondary" disabled={monthlySavingsDone || !bankAccount || !savingsAccount || !primaryGoal} onClick={() => void apartarAhorro()}>
              <PiggyBank size={18} aria-hidden="true" /> Apartar ahorro mensual
            </Button>
            <p className="num -mt-1 text-xs text-[var(--ink-muted)]"><Money amount={snapshot.profile.default_monthly_savings} masked={privacy} />{monthlySavingsDone ? ' · ya apartado este mes' : ''}</p>
            <Button variant="secondary" onClick={onOpenTransaction}><PlusIcon /> Otro movimiento</Button>
          </div>
        </Card>

        <Card ariaLabel="Gastos hormiga del mes" className="xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Flame size={17} aria-hidden="true" className="text-[var(--semantic-warning)]" /> Gastos hormiga</h2>
            <span className="num rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-xs text-[var(--semantic-warning)]">{metrics.antExpensesCount} movimientos</span>
          </div>
          <p className="num mt-2 text-2xl font-semibold tracking-tight"><Money amount={metrics.antExpensesTotal} masked={privacy} /></p>
          <p className="num text-xs text-[var(--ink-secondary)]">{formatPercent((metrics.monthExpenses > 0 ? metrics.antExpensesTotal / metrics.monthExpenses : 0) * 100, { decimals: 0 })} del gasto · menores a <Money amount={snapshot.profile.ant_expense_threshold} masked={privacy} /></p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div className="h-full rounded-full bg-[var(--semantic-warning)]" style={{ width: (metrics.monthExpenses > 0 ? (metrics.antExpensesTotal / metrics.monthExpenses) * 100 : 0).toFixed(1) + '%' }} />
          </div>
          <a
            href={buildViewHref('analytics', month)}
            onClick={(event) => { if (!isPlainLeftClick(event)) return; event.preventDefault(); onOpenAnalytics(); }}
            className="touch mt-2 inline-flex min-h-[44px] items-center gap-1.5 text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            Ver detalle de hormiga <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </Card>

        <Card ariaLabel="Por cobrar" className="xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Users size={17} aria-hidden="true" className="text-[var(--ink-secondary)]" /> Por cobrar</h2>
            <span className="num text-sm text-[var(--ink-secondary)]"><Money amount={metrics.pendingReceivablesTotal} masked={privacy} /></span>
          </div>
          {pendingReceivables.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-secondary)]">Sin reembolsos pendientes.</p> : (
            <ul className="mt-2 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              {pendingReceivables.map((r) => (
                <li key={r.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0"><p className="truncate font-medium">{r.debtor_name}</p><p className="truncate text-xs text-[var(--ink-muted)]">{r.description}</p></div>
                  <div className="flex flex-wrap items-center gap-1 sm:justify-end">
                    <span className="num mr-1 font-semibold"><Money amount={r.amount} masked={privacy} /></span>
                    <Button size="sm" variant="secondary" onClick={() => void settle(r.id)}><CalendarCheck size={16} aria-hidden="true" /> Cobrado</Button>
                    <Button size="sm" variant="ghost" onClick={() => setReceivableEditor(r)} aria-label={'Editar deuda de ' + r.debtor_name} title="Editar deuda"><Pencil size={16} aria-hidden="true" /></Button>
                    <Button size="sm" variant="ghost" className="text-[var(--semantic-negative)]" onClick={() => setDeleteTarget({ kind: 'receivable', item: r })} aria-label={'Eliminar deuda de ' + r.debtor_name} title="Eliminar deuda"><Trash2 size={16} aria-hidden="true" /></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* ---- gastos fijos ---- */}
      <Card ariaLabel="Gastos fijos del mes">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold"><CalendarCheck size={17} aria-hidden="true" className="text-[var(--ink-secondary)]" /> Gastos fijos</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="num text-xs text-[var(--ink-secondary)]"><Money amount={metrics.pendingRecurringTotal} masked={privacy} /> · {pendingRecurringCount} pendientes</span>
            <Button size="sm" variant="ghost" onClick={() => setRecurringEditor({ open: true, recurring: null })} aria-label="Nuevo gasto fijo">
              <Plus size={16} aria-hidden="true" /> Nuevo
            </Button>
          </div>
        </div>
        {recurringThisMonth.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-secondary)]">Sin gastos fijos.</p> : (
          <ul className="mt-2 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
            {recurringThisMonth.map((rec) => {
              const paid = paidRecurring.has(rec.id);
              return (
                <li key={rec.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0"><p className="truncate font-medium">{rec.title}</p><p className="num text-xs text-[var(--ink-muted)]">Día {rec.due_day} · <Money amount={rec.amount} masked={privacy} /></p></div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1">
                    <span className={'inline-flex items-center gap-1.5 text-xs ' + (paid ? 'text-[var(--ink-muted)]' : 'text-[var(--semantic-warning)]')}>
                      <span className={'size-1.5 rounded-full ' + (paid ? 'bg-[var(--ink-muted)]' : 'bg-[var(--semantic-warning)]')} aria-hidden="true" />
                      {paid ? 'Pagado' : 'Pendiente'}
                    </span>
                    {!paid ? <Button size="sm" variant="ghost" onClick={() => void markPaid(rec)}><ShieldCheck size={16} aria-hidden="true" /> Pagado</Button> : null}
                    <Button size="sm" variant="ghost" onClick={() => setRecurringEditor({ open: true, recurring: rec })} aria-label={'Editar gasto fijo ' + rec.title} title="Editar gasto fijo"><Pencil size={16} aria-hidden="true" /></Button>
                    <Button size="sm" variant="ghost" className="text-[var(--semantic-negative)]" onClick={() => setDeleteTarget({ kind: 'recurring', item: rec })} aria-label={'Eliminar gasto fijo ' + rec.title} title="Eliminar gasto fijo"><Trash2 size={16} aria-hidden="true" /></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* ---- últimos movimientos ---- */}
      <Card ariaLabel="Últimos movimientos">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Últimos movimientos</h2>
          <a
            href={buildViewHref('history', month)}
            onClick={(event) => { if (!isPlainLeftClick(event)) return; event.preventDefault(); onOpenHistory(); }}
            className="touch inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-3 text-sm text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
          >
            Ver historial <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
        <TransactionsTable transactions={recentTransactions} accounts={snapshot.accounts} categories={snapshot.categories} privacy={privacy} ariaLabel="Últimos movimientos" emptyLabel="Sin movimientos todavía." />
      </Card>

      <GoalDialog open={goalEditor.open} goal={goalEditor.goal} onClose={() => setGoalEditor({ open: false, goal: null })} />
      <RecurringDialog open={recurringEditor.open} recurring={recurringEditor.recurring} onClose={() => setRecurringEditor({ open: false, recurring: null })} />
      <ReceivableDialog open={receivableEditor !== null} receivable={receivableEditor} onClose={() => setReceivableEditor(null)} />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteGoal ? 'Eliminar meta' : deleteRecurring ? 'Eliminar gasto fijo' : 'Eliminar deuda por cobrar'}
        confirmLabel={deleteGoal ? 'Archivar meta' : 'Eliminar'}
        onClose={() => { if (!deleteBusy) setDeleteTarget(null); }}
        onConfirm={() => void confirmDelete()}
        busy={deleteBusy}
        error={deleteError}
        message={
          deleteGoal ? (
            <div className="flex flex-col gap-2">
              <p>Se va a archivar <strong className="text-[var(--ink-primary)]">{deleteGoal.title}</strong>. No se borra ningún movimiento.</p>
              {deleteSummary?.hasSavedFunds ? (
                <p>Tiene <span className="num font-medium text-[var(--ink-primary)]"><Money amount={deleteSummary.accumulatedAmount} masked={privacy} /></span> aportados. Ese saldo sigue disponible en <strong className="text-[var(--ink-primary)]">Alcancía</strong> y los aportes históricos se conservan.</p>
              ) : (
                <p>No tiene aportes registrados. Podés crear otra meta cuando quieras.</p>
              )}
            </div>
          ) : deleteRecurring ? (
            <div className="flex flex-col gap-2">
              <p>Se elimina la plantilla mensual de <strong className="text-[var(--ink-primary)]">{deleteRecurring.title}</strong>.</p>
              <p>Los pagos ya registrados en meses anteriores no se modifican.</p>
            </div>
          ) : deleteReceivable ? (
            <div className="flex flex-col gap-2">
              <p>Se quita la deuda de <strong className="text-[var(--ink-primary)]">{deleteReceivable.debtor_name}</strong> por <span className="num font-medium text-[var(--ink-primary)]"><Money amount={deleteReceivable.amount} masked={privacy} /></span>.</p>
              <p>Esta acción no se puede deshacer.</p>
            </div>
          ) : null
        }
      />
    </div>
  );
}

function PlusIcon() { return <ArrowUpRight size={18} aria-hidden="true" />; }
