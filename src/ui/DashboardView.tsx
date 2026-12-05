import { useMemo } from 'react';
import {
  ArrowDownLeft, ArrowUpRight, Banknote, CalendarCheck, Flame, Landmark, PiggyBank, ShieldCheck,
  Sparkles, Target, TrendingUp, Users, Wallet, Zap,
} from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { Money } from './components/Money.tsx';
import { KpiCard } from './components/KpiCard.tsx';
import { CumulativePacingChart } from './components/charts/CumulativePacingChart.tsx';
import {
  computeAccountBalances, computeGoalProgress, computeMonthlyMetrics, daysInMonth, isInMonth,
} from '../domain/ledger.ts';
import type { PacingStatus } from '../domain/ledger.ts';
import { computeDailyCumulativeSeries } from '../domain/analytics.ts';
import type { RecurringExpense } from '../domain/types.ts';

function todayIso(): string { return new Date().toISOString().slice(0, 10); }

function dueDate(month: string, dueDay: number): string {
  const dm = daysInMonth(month);
  const d = Math.min(Math.max(1, Math.trunc(dueDay)), dm);
  return month + '-' + String(d).padStart(2, '0');
}

const PACING: Record<PacingStatus, { label: string; color: string; dot: string }> = {
  on_track: { label: 'En ritmo', color: 'text-[var(--emerald)]', dot: 'bg-[var(--emerald)]' },
  caution: { label: 'Precaución', color: 'text-[var(--amber)]', dot: 'bg-[var(--amber)]' },
  over: { label: 'Excedido', color: 'text-[var(--coral)]', dot: 'bg-[var(--coral)]' },
};

function percentLabel(part: number, total: number): string {
  if (total <= 0) return '0%';
  return (Math.round((part / total) * 100)).toString() + '%';
}

export function DashboardView({ month, privacy, onOpenTransaction, onOpenAnalytics }: {
  month: string; privacy: boolean; onOpenTransaction: () => void; onOpenAnalytics: () => void;
}) {
  const { snapshot, userId, repository, reload } = useFinance();
  const today = todayIso();

  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);
  const balances = useMemo(() => computeAccountBalances(accounts, snapshot.transactions), [accounts, snapshot.transactions]);

  const metrics = useMemo(() => computeMonthlyMetrics({
    month, profile: snapshot.profile, transactions: snapshot.transactions,
    recurringExpenses: snapshot.recurring_expenses, receivables: snapshot.receivables, today,
  }), [month, snapshot, today]);

  const previousMetrics = useMemo(() => computeMonthlyMetrics({
    month: (() => { const parts = month.split('-'); const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, 1)); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })(),
    profile: snapshot.profile, transactions: snapshot.transactions,
    recurringExpenses: snapshot.recurring_expenses, receivables: snapshot.receivables, today,
  }), [month, snapshot, today]);

  const budgetPool = metrics.monthIncome + metrics.carryoverPreviousMonths - metrics.monthSavings;
  const series = useMemo(() => computeDailyCumulativeSeries({
    month, transactions: snapshot.transactions, availableBudgetPool: Math.max(0, budgetPool), todayIso: today,
  }), [month, snapshot.transactions, budgetPool, today]);

  const activeGoal = snapshot.savings_goals.find((g) => g.status === 'active') ?? null;
  const goalProgress = activeGoal ? computeGoalProgress(activeGoal, snapshot.transactions) : null;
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

  const pacing = PACING[metrics.pacingStatus];
  const remainingDays = Math.max(0, series.daysInMonth - series.elapsedDays);
  const paceLine = series.elapsedDays === 0
    ? 'Mes futuro · ' + series.daysInMonth + ' días'
    : series.elapsedDays >= series.daysInMonth
      ? 'Mes cerrado · ' + series.daysInMonth + ' días'
      : 'Día ' + series.elapsedDays + ' de ' + series.daysInMonth + ' · ' + remainingDays + (remainingDays === 1 ? ' día' : ' días') + ' por delante';
  const expenseDelta = metrics.monthExpenses - previousMetrics.monthExpenses;
  const incomeDelta = metrics.monthIncome - previousMetrics.monthIncome;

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
    if (!bankAccount || !savingsAccount || !activeGoal) return;
    await repository.createSavingsContribution(userId, {
      account_id: bankAccount.id, destination_account_id: savingsAccount.id, savings_goal_id: activeGoal.id,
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
    if (!bankAccount || !savingsAccount || !activeGoal) return;
    await repository.sweepCarryoverToGoal(userId, { month, accountId: bankAccount.id, destinationAccountId: savingsAccount.id, savingsGoalId: activeGoal.id, occurredOn: today });
    await reload();
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Resumen del mes</h1>
          <p className="num text-sm text-[var(--ink-muted)]">{paceLine}</p>
        </div>
        <button type="button" onClick={onOpenAnalytics} className="touch inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
          <TrendingUp size={16} aria-hidden="true" /> Ver análisis
        </button>
      </header>

      {/* ---- KPIs ejecutivos ---- */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard label="Saldo disponible" icon={<Wallet size={14} aria-hidden="true" />}
          action={<span className={'inline-flex items-center gap-1 rounded-full bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium ' + pacing.color}><span className={'size-1.5 rounded-full ' + pacing.dot} aria-hidden="true" />{pacing.label}</span>}>
          <p className="num text-2xl font-bold tracking-tight sm:text-[28px]"><Money amount={metrics.availableBudget} masked={privacy} /></p>
          <p className="num text-xs text-[var(--ink-muted)]">Después de fijos: <Money amount={metrics.availableAfterPendingRecurring} masked={privacy} /></p>
        </KpiCard>

        <KpiCard label="Ingresos" icon={<ArrowDownLeft size={14} aria-hidden="true" />}>
          <p className="num text-2xl font-bold tracking-tight text-[var(--emerald)] sm:text-[28px]"><Money amount={metrics.monthIncome} masked={privacy} /></p>
          <p className="num text-xs text-[var(--ink-muted)]">{incomeDelta === 0 ? 'Igual que el mes anterior' : <><Money amount={incomeDelta} masked={privacy} signed /> vs mes anterior</>}</p>
        </KpiCard>

        <KpiCard label="Gastos" icon={<ArrowUpRight size={14} aria-hidden="true" />}>
          <p className="num text-2xl font-bold tracking-tight text-[var(--coral)] sm:text-[28px]"><Money amount={metrics.monthExpenses} masked={privacy} /></p>
          <div className="flex items-center gap-2">
            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--bg)]">
              <span className="block h-full rounded-full bg-[var(--coral)]" style={{ width: percentLabel(metrics.monthExpenses, Math.max(0, budgetPool)) }} />
            </span>
            <span className="num shrink-0 text-xs text-[var(--ink-muted)]">{percentLabel(metrics.monthExpenses, Math.max(0, budgetPool))} del presupuesto</span>
          </div>
          <p className="num text-xs text-[var(--ink-subtle)]">{expenseDelta === 0 ? 'Sin cambios vs mes anterior' : <><Money amount={expenseDelta} masked={privacy} signed /> vs mes anterior</>}</p>
        </KpiCard>

        <KpiCard label="Ahorro del mes" icon={<PiggyBank size={14} aria-hidden="true" />}>
          <p className="num text-2xl font-bold tracking-tight text-[var(--amber)] sm:text-[28px]"><Money amount={metrics.monthSavings} masked={privacy} /></p>
          <p className="text-xs text-[var(--ink-muted)]">{activeGoal && goalProgress ? 'Meta: ' + activeGoal.title + ' · ' + Math.round(goalProgress.ratio * 100) + '%' : 'Sin meta activa'}</p>
        </KpiCard>
      </div>

      {/* ---- ritmo de gasto + meta ---- */}
      <div className="grid gap-3 sm:gap-4 xl:grid-cols-12">
        <Card ariaLabel="Ritmo de gasto del mes" className="xl:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Ritmo de gasto</h2>
            <span className="num text-xs text-[var(--ink-muted)]">Cuota diaria sugerida <span className="font-medium text-[var(--ink)]"><Money amount={metrics.dailyAllowance} masked={privacy} /></span></span>
          </div>
          <CumulativePacingChart series={series} privacy={privacy} />
        </Card>

        <Card ariaLabel="Meta de ahorro activa" className="flex flex-col xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Target size={17} aria-hidden="true" className="text-[var(--emerald)]" /> Meta activa</h2>
            {goalProgress ? <span className="num text-sm text-[var(--ink-muted)]">{Math.round(goalProgress.ratio * 100)}%</span> : null}
          </div>
          {activeGoal && goalProgress ? (
            <>
              <p className="mt-2 truncate text-base font-medium" title={activeGoal.title}>{activeGoal.title}</p>
              <p className="num mt-1 text-sm text-[var(--ink-muted)]"><Money amount={goalProgress.saved} masked={privacy} /> <span className="text-[var(--ink-subtle)]">/</span> <Money amount={goalProgress.target} masked={privacy} /></p>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg)]" role="progressbar" aria-valuenow={Math.round(goalProgress.ratio * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={'Progreso de ' + activeGoal.title}>
                <div className="h-full rounded-full bg-[var(--emerald)] transition-[width]" style={{ width: (goalProgress.ratio * 100).toFixed(1) + '%' }} />
              </div>
              <p className="num mt-2 text-xs text-[var(--ink-subtle)]">Faltan <Money amount={goalProgress.remaining} masked={privacy} /></p>
              <div className="mt-3 flex flex-col gap-2">
                <Button variant="secondary" size="sm" onClick={onOpenTransaction}><PiggyBank size={16} aria-hidden="true" /> Aporte rápido</Button>
                {metrics.carryoverPreviousMonths > 0 && savingsAccount ? (
                  <Button variant="primary" size="sm" onClick={() => void sweep()}><Sparkles size={16} aria-hidden="true" /> Mandar sobrante a la meta</Button>
                ) : null}
              </div>
              {metrics.carryoverPreviousMonths > 0 ? <p className="num mt-2 text-xs text-[var(--ink-subtle)]">Sobrante acumulado: <Money amount={metrics.carryoverPreviousMonths} masked={privacy} /></p> : null}
            </>
          ) : (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">No tenés una meta activa. Creá una en Ajustes para empezar a apartar ahorro.</p>
          )}
        </Card>
      </div>

      {/* ---- billeteras / acciones / hormiga ---- */}
      <div className="grid gap-3 sm:gap-4 xl:grid-cols-12">
        <Card ariaLabel="Billeteras" className="xl:col-span-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><Wallet size={17} aria-hidden="true" /> Billeteras</h2>
          <ul className="flex flex-col gap-2">
            {balances.map((b) => (
              <li key={b.accountId} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                <span className="flex min-w-0 items-center gap-1.5 text-sm text-[var(--ink-muted)]">
                  {b.kind === 'savings' ? <PiggyBank size={15} aria-hidden="true" /> : b.kind === 'cash' ? <Banknote size={15} aria-hidden="true" /> : <Landmark size={15} aria-hidden="true" />}
                  <span className="truncate">{b.name}</span>
                </span>
                <span className="num shrink-0 text-sm font-semibold"><Money amount={b.balance} masked={privacy} /></span>
              </li>
            ))}
          </ul>
          <Button variant="ghost" className="mt-2 w-full" onClick={onOpenTransaction}><Sparkles size={16} aria-hidden="true" /> Transferencia interna</Button>
        </Card>

        <Card ariaLabel="Acciones rápidas" className="xl:col-span-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><Zap size={17} aria-hidden="true" /> Acciones rápidas</h2>
          <div className="flex flex-col gap-2">
            <Button variant="primary" disabled={monthlySalaryDone || !bankAccount || !incomeCategory} onClick={() => void registerSalary()}>
              <ArrowDownLeft size={18} aria-hidden="true" /> Registrar sueldo
            </Button>
            <p className="num -mt-1 text-xs text-[var(--ink-subtle)]"><Money amount={snapshot.profile.default_monthly_income} masked={privacy} />{monthlySalaryDone ? ' · ya registrado este mes' : ''}</p>
            <Button variant="secondary" disabled={monthlySavingsDone || !bankAccount || !savingsAccount || !activeGoal} onClick={() => void apartarAhorro()}>
              <PiggyBank size={18} aria-hidden="true" /> Apartar ahorro mensual
            </Button>
            <p className="num -mt-1 text-xs text-[var(--ink-subtle)]"><Money amount={snapshot.profile.default_monthly_savings} masked={privacy} />{monthlySavingsDone ? ' · ya apartado este mes' : ''}</p>
            <Button variant="secondary" onClick={onOpenTransaction}><PlusIcon /> Otro movimiento</Button>
          </div>
        </Card>

        <Card ariaLabel="Gastos hormiga del mes" className="border-[var(--amber)]/30 xl:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Flame size={17} aria-hidden="true" className="text-[var(--amber)]" /> Gastos hormiga</h2>
            <span className="num rounded-full bg-[var(--amber)]/10 px-2 py-0.5 text-xs text-[var(--amber)]">{metrics.antExpensesCount} mov.</span>
          </div>
          <p className="num mt-2 text-2xl font-bold"><Money amount={metrics.antExpensesTotal} masked={privacy} /></p>
          <p className="num text-xs text-[var(--ink-muted)]">{percentLabel(metrics.antExpensesTotal, metrics.monthExpenses)} del gasto · menores a <Money amount={snapshot.profile.ant_expense_threshold} masked={privacy} /></p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--bg)]">
            <div className="h-full rounded-full bg-[var(--amber)]" style={{ width: percentLabel(metrics.antExpensesTotal, metrics.monthExpenses) }} />
          </div>
          <button type="button" onClick={onOpenAnalytics} className="touch mt-3 inline-flex min-h-[44px] items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]">
            Ver detalle de hormiga <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </Card>
      </div>

      {/* ---- por cobrar + gastos fijos ---- */}
      <div className="grid gap-3 sm:gap-4 xl:grid-cols-12">
        <Card ariaLabel="Por cobrar" className="xl:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Users size={17} aria-hidden="true" /> Por cobrar</h2>
            <span className="num text-sm text-[var(--ink-muted)]"><Money amount={metrics.pendingReceivablesTotal} masked={privacy} /></span>
          </div>
          {pendingReceivables.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-muted)]">Sin reembolsos pendientes.</p> : (
            <ul className="mt-3 flex flex-col gap-2">
              {pendingReceivables.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="min-w-0"><p className="truncate font-medium">{r.debtor_name}</p><p className="truncate text-xs text-[var(--ink-muted)]">{r.description}</p></div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="num font-semibold"><Money amount={r.amount} masked={privacy} /></span>
                    <Button size="sm" variant="primary" onClick={() => void settle(r.id)}><CalendarCheck size={16} aria-hidden="true" /> Cobrado</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card ariaLabel="Gastos fijos del mes" className="xl:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><CalendarCheck size={17} aria-hidden="true" /> Gastos fijos</h2>
            <span className="num text-xs text-[var(--ink-muted)]"><Money amount={metrics.pendingRecurringTotal} masked={privacy} /> · {pendingRecurringCount} pendientes</span>
          </div>
          {recurringThisMonth.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-muted)]">Sin gastos fijos.</p> : (
            <ul className="mt-3 flex flex-col gap-2">
              {recurringThisMonth.map((rec) => {
                const paid = paidRecurring.has(rec.id);
                return (
                  <li key={rec.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                    <div className="min-w-0"><p className="truncate font-medium">{rec.title}</p><p className="num text-xs text-[var(--ink-muted)]">Día {rec.due_day} · <Money amount={rec.amount} masked={privacy} /></p></div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={'rounded-full px-2 py-0.5 text-xs ' + (paid ? 'bg-[var(--emerald)]/15 text-[var(--emerald)]' : 'bg-[var(--amber)]/15 text-[var(--amber)]')}>{paid ? 'Pagado' : 'Pendiente'}</span>
                      {!paid ? <Button size="sm" variant="secondary" onClick={() => void markPaid(rec)}><ShieldCheck size={16} aria-hidden="true" /> Pagado</Button> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function PlusIcon() { return <ArrowUpRight size={18} aria-hidden="true" />; }
