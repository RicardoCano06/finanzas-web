import { useMemo } from 'react';
import { Wallet, PiggyBank, ArrowDownLeft, ArrowUpRight, Users, CalendarCheck, Zap, Landmark, Banknote, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Card } from './components/Card.tsx';
import { Button } from './components/Button.tsx';
import { Money } from './components/Money.tsx';
import {
  computeAccountBalances, computeMonthlyMetrics, computeGoalProgress, daysInMonth, isInMonth,
} from '../domain/ledger.ts';
import type { PacingStatus } from '../domain/ledger.ts';
import type { RecurringExpense } from '../domain/types.ts';

function todayIso(): string { return new Date().toISOString().slice(0, 10); }

function dueDate(month: string, dueDay: number): string {
  const dm = daysInMonth(month);
  const d = Math.min(Math.max(1, Math.trunc(dueDay)), dm);
  return `${month}-${String(d).padStart(2, '0')}`;
}

const PACING: Record<PacingStatus, { label: string; color: string; dot: string }> = {
  on_track: { label: 'En ritmo', color: 'text-[var(--emerald)]', dot: 'bg-[var(--emerald)]' },
  caution: { label: 'Precaución', color: 'text-[var(--amber)]', dot: 'bg-[var(--amber)]' },
  over: { label: 'Excedido', color: 'text-[var(--coral)]', dot: 'bg-[var(--coral)]' },
};

export function DashboardView({ month, privacy, onOpenTransaction }: { month: string; privacy: boolean; onOpenTransaction: () => void }) {
  const { snapshot, userId, repository, reload } = useFinance();
  const today = todayIso();

  const accounts = useMemo(() => snapshot.accounts.filter((a) => !a.is_archived), [snapshot.accounts]);
  const balances = useMemo(() => computeAccountBalances(accounts, snapshot.transactions), [accounts, snapshot.transactions]);
  const metrics = useMemo(() => computeMonthlyMetrics({ month, profile: snapshot.profile, transactions: snapshot.transactions, recurringExpenses: snapshot.recurring_expenses, receivables: snapshot.receivables, today }), [month, snapshot, today]);

  const activeGoal = snapshot.savings_goals.find((g) => g.status === 'active') ?? null;
  const goalProgress = activeGoal ? computeGoalProgress(activeGoal, snapshot.transactions) : null;
  const savingsAccount = accounts.find((a) => a.kind === 'savings') ?? null;
  const bankAccount = accounts.find((a) => a.kind === 'bank_qr') ?? accounts[0] ?? null;

  const pendingReceivables = snapshot.receivables.filter((r) => r.status === 'pending');

  const monthlySalaryDone = snapshot.transactions.some((t) => t.is_monthly_salary && isInMonth(t.occurred_on, month));
  const monthlySavingsDone = snapshot.transactions.some((t) => t.type === 'savings_contribution' && isInMonth(t.occurred_on, month));
  const incomeCategory = snapshot.categories.find((c) => c.kind === 'income' && !c.is_archived && c.name.toLowerCase().includes('sueldo')) ?? snapshot.categories.find((c) => c.kind === 'income' && !c.is_archived) ?? null;

  const paidRecurring = new Set(snapshot.transactions.filter((t) => t.recurring_expense_id && isInMonth(t.occurred_on, month)).map((t) => t.recurring_expense_id));
  const recurringThisMonth = snapshot.recurring_expenses.filter((r) => r.is_active);

  async function registerSalary() {
    if (!bankAccount || !incomeCategory) return;
    await repository.createTransaction(userId, {
      type: 'income', amount: snapshot.profile.default_monthly_income, occurred_on: `${month}-01`, account_id: bankAccount.id,
      category_id: incomeCategory.id, destination_account_id: null, savings_goal_id: null, recurring_expense_id: null, receivable_id: null,
      note: 'Sueldo mensual', tags: [], is_monthly_salary: true,
    });
    await reload();
  }

  async function apartarAhorro() {
    if (!bankAccount || !savingsAccount || !activeGoal) return;
    await repository.createSavingsContribution(userId, { account_id: bankAccount.id, destination_account_id: savingsAccount.id, savings_goal_id: activeGoal.id, amount: snapshot.profile.default_monthly_savings, occurred_on: today, note: 'Ahorro mensual' });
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

  const pacing = PACING[metrics.pacingStatus];

  return (
    <div className="flex flex-col gap-4">
      {/* Saldo disponible + pacing */}
      <Card ariaLabel="Saldo disponible y ritmo de gasto" className="bg-gradient-to-br from-[var(--surface)] to-[var(--surface-2)]">
        <div className="flex items-start justify-between">
          <p className="text-sm font-medium text-[var(--ink-muted)]">Saldo disponible</p>
          <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--bg)] px-2.5 py-1 text-xs font-medium ${pacing.color}`}><span className={`size-2 rounded-full ${pacing.dot}`} aria-hidden="true" />{pacing.label}</span>
        </div>
        <p className="mt-1 text-3xl font-bold"><Money amount={metrics.availableBudget} masked={privacy} /></p>
        <dl className="num mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-[var(--ink-muted)] sm:grid-cols-4">
          <div><dt className="text-xs">Ingresos</dt><dd className="text-[var(--ink)]"><Money amount={metrics.monthIncome} masked={privacy} /></dd></div>
          <div><dt className="text-xs">Arrastre</dt><dd className={metrics.carryoverPreviousMonths < 0 ? 'text-[var(--coral)]' : 'text-[var(--emerald)]'}><Money amount={metrics.carryoverPreviousMonths} masked={privacy} signed /></dd></div>
          <div><dt className="text-xs">Gastos</dt><dd className="text-[var(--coral)]"><Money amount={-metrics.monthExpenses} masked={privacy} /></dd></div>
          <div><dt className="text-xs">Ahorro</dt><dd className="text-[var(--emerald)]"><Money amount={-metrics.monthSavings} masked={privacy} /></dd></div>
        </dl>
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
          <div><p className="text-xs text-[var(--ink-muted)]">Cuota diaria sugerida</p><p className="num text-lg font-semibold"><Money amount={metrics.dailyAllowance} masked={privacy} /></p></div>
          <div><p className="text-xs text-[var(--ink-muted)]">Días restantes</p><p className="num text-lg font-semibold">{metrics.remainingDays}</p></div>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-subtle)]">Presupuesto disponible = ingresos + arrastre − gastos − ahorro. Tras fijos pendientes: <span className="num"><Money amount={metrics.availableAfterPendingRecurring} masked={privacy} /></span></p>
      </Card>

      {/* Billeteras */}
      <Card ariaLabel="Billeteras">
        <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 font-semibold"><Wallet size={18} aria-hidden="true" /> Billeteras</h2></div>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {balances.map((b) => (
            <li key={b.accountId} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
              <p className="flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">{b.kind === 'savings' ? <PiggyBank size={15} aria-hidden="true" /> : b.kind === 'cash' ? <Banknote size={15} aria-hidden="true" /> : <Landmark size={15} aria-hidden="true" />}{b.name}</p>
              <p className="num mt-1 text-lg font-semibold"><Money amount={b.balance} masked={privacy} /></p>
            </li>
          ))}
        </ul>
        <Button variant="secondary" className="mt-3 w-full" onClick={onOpenTransaction}><Sparkles size={16} aria-hidden="true" /> Transferencia interna</Button>
      </Card>

      {/* Acciones rápidas */}
      <Card ariaLabel="Acciones rápidas">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Zap size={18} aria-hidden="true" /> Acciones rápidas</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button variant="primary" disabled={monthlySalaryDone || !bankAccount || !incomeCategory} onClick={() => void registerSalary()}>
            <ArrowDownLeft size={18} aria-hidden="true" /> Registrar sueldo <span className="num">(<Money amount={snapshot.profile.default_monthly_income} masked={privacy} />)</span>
          </Button>
          <Button variant="secondary" disabled={monthlySavingsDone || !bankAccount || !savingsAccount || !activeGoal} onClick={() => void apartarAhorro()}>
            <PiggyBank size={18} aria-hidden="true" /> Apartar ahorro mensual <span className="num">(<Money amount={snapshot.profile.default_monthly_savings} masked={privacy} />)</span>
          </Button>
        </div>
        {monthlySalaryDone ? <p className="mt-2 text-xs text-[var(--ink-subtle)]">Sueldo ya registrado este mes.</p> : null}
      </Card>

      {/* Meta activa */}
      {activeGoal && goalProgress ? (
        <Card ariaLabel="Meta activa" className="border-[var(--emerald)]/30">
          <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-semibold"><TrendingUp size={18} aria-hidden="true" className="text-[var(--emerald)]" /> {activeGoal.title}</h2><span className="num text-sm text-[var(--ink-muted)]">{Math.round(goalProgress.ratio * 100)}%</span></div>
          <p className="num mt-2 text-sm text-[var(--ink-muted)]"><Money amount={goalProgress.saved} masked={privacy} /> <span className="text-[var(--ink-subtle)]">/</span> <Money amount={goalProgress.target} masked={privacy} /></p>
          <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-[var(--bg)]" role="progressbar" aria-valuenow={Math.round(goalProgress.ratio * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progreso de ${activeGoal.title}`}>
            <div className="h-full rounded-full bg-[var(--emerald)] transition-[width]" style={{ width: `${Math.round(goalProgress.ratio * 100)}%` }} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={onOpenTransaction}><PiggyBank size={16} aria-hidden="true" /> Aporte rápido</Button>
            {metrics.carryoverPreviousMonths > 0 && savingsAccount ? (
              <Button variant="primary" size="sm" onClick={() => void sweep()}><Sparkles size={16} aria-hidden="true" /> Mandar sobrante acumulado a meta</Button>
            ) : null}
          </div>
          {metrics.carryoverPreviousMonths > 0 ? <p className="num mt-2 text-xs text-[var(--ink-subtle)]">Sobrante acumulado disponible: <Money amount={metrics.carryoverPreviousMonths} masked={privacy} /></p> : null}
        </Card>
      ) : null}

      {/* Por cobrar */}
      <Card ariaLabel="Por cobrar">
        <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-semibold"><Users size={18} aria-hidden="true" /> Por cobrar</h2><span className="num text-sm text-[var(--ink-muted)]"><Money amount={metrics.pendingReceivablesTotal} masked={privacy} /></span></div>
        {pendingReceivables.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-muted)]">Sin reembolsos pendientes.</p> : (
          <ul className="mt-3 flex flex-col gap-2">
            {pendingReceivables.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="min-w-0"><p className="truncate font-medium">{r.debtor_name}</p><p className="truncate text-xs text-[var(--ink-muted)]">{r.description}</p></div>
                <div className="flex shrink-0 items-center gap-2"><span className="num font-semibold"><Money amount={r.amount} masked={privacy} /></span><Button size="sm" variant="primary" onClick={() => void settle(r.id)}><CalendarCheck size={16} aria-hidden="true" /> Cobrado</Button></div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Gastos fijos */}
      <Card ariaLabel="Gastos fijos del mes">
        <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-semibold"><CalendarCheck size={18} aria-hidden="true" /> Gastos fijos</h2><span className="num text-sm text-[var(--ink-muted)]"><Money amount={metrics.pendingRecurringTotal} masked={privacy} /> pendientes</span></div>
        {recurringThisMonth.length === 0 ? <p className="mt-2 text-sm text-[var(--ink-muted)]">Sin gastos fijos.</p> : (
          <ul className="mt-3 flex flex-col gap-2">
            {recurringThisMonth.map((rec) => {
              const paid = paidRecurring.has(rec.id);
              return (
                <li key={rec.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="min-w-0"><p className="truncate font-medium">{rec.title}</p><p className="num text-xs text-[var(--ink-muted)]">Día {rec.due_day} · <Money amount={rec.amount} masked={privacy} /></p></div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${paid ? 'bg-[var(--emerald)]/15 text-[var(--emerald)]' : 'bg-[var(--amber)]/15 text-[var(--amber)]'}`}>{paid ? 'Pagado' : 'Pendiente'}</span>
                    {!paid ? <Button size="sm" variant="secondary" onClick={() => void markPaid(rec)}><ShieldCheck size={16} aria-hidden="true" /> Marcar pagado</Button> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card ariaLabel="Gasto hormiga del mes" className="border-[var(--amber)]/30">
        <h2 className="flex items-center gap-2 font-semibold"><ArrowUpRight size={18} aria-hidden="true" className="text-[var(--amber)]" /> Gastos hormiga</h2>
        <p className="num mt-1 text-2xl font-bold"><Money amount={metrics.antExpensesTotal} masked={privacy} /></p>
        <p className="num text-sm text-[var(--ink-muted)]">{metrics.antExpensesCount} movimientos · menores a <Money amount={snapshot.profile.ant_expense_threshold} masked={privacy} /></p>
      </Card>
    </div>
  );
}

