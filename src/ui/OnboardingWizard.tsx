import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Rocket, ShieldCheck } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Button } from './components/Button.tsx';
import { TextField, MoneyInput } from './components/Inputs.tsx';
import { evaluatePygExpression } from '../domain/currency.ts';
import { formatDatePY, formatGuarani } from '../domain/formatters.ts';

function parsePyg(raw: string): number {
  return Math.max(0, Math.trunc(evaluatePygExpression(raw) ?? 0));
}

const STEPS = [
  { title: 'Tu alias', hint: 'Cómo querés que te llamemos en el panel. Podés dejar “Usuario”.' },
  { title: 'Sueldo y ahorro', hint: 'Los valores por defecto de cada mes. Los podés cambiar después.' },
  { title: 'Límite y seguimiento', hint: 'Desde cuándo querés analizar tus finanzas.' },
];

/** Configuración inicial de 3 pasos para cuentas nuevas. Al terminar libera la app principal. */
export function OnboardingWizard() {
  const { snapshot, userId, repository, reload } = useFinance();
  const profile = snapshot.profile;

  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile.display_name || 'Usuario');
  const [incomeRaw, setIncomeRaw] = useState(String(profile.default_monthly_income));
  const [savingsRaw, setSavingsRaw] = useState(String(profile.default_monthly_savings));
  const [antRaw, setAntRaw] = useState(String(profile.ant_expense_threshold));
  const [startMonth, setStartMonth] = useState(profile.tracking_start_month.slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const income = parsePyg(incomeRaw);
  const savings = parsePyg(savingsRaw);
  const ant = parsePyg(antRaw);

  function next() {
    setError(null);
    if (step === 2 && !/^\d{4}-\d{2}-\d{2}$/.test(startMonth)) { setError('Elegí una fecha de inicio válida.'); return; }
    setStep((s) => Math.min(2, s + 1));
  }

  async function finish(skip = false) {
    setBusy(true);
    setError(null);
    try {
      await repository.updateProfile(userId, skip ? { onboarding_completed: true } : {
        display_name: name.trim().slice(0, 60) || 'Usuario',
        default_monthly_income: income,
        default_monthly_savings: savings,
        ant_expense_threshold: ant,
        tracking_start_month: startMonth,
        onboarding_completed: true,
      });
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron guardar tus preferencias.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 p-6" aria-labelledby="onboarding-title">
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-[var(--ink-secondary)]">
          <Rocket size={22} aria-hidden="true" />
          <span className="text-xs font-medium uppercase tracking-[0.08em]">Configuración inicial</span>
        </div>
        <h1 id="onboarding-title" className="text-2xl font-bold">Configuración inicial</h1>
        <p className="text-[var(--ink-secondary)]">Tres datos para que los cálculos y las metas arranquen con tus números.</p>
      </header>

      <ol className="grid grid-cols-3 gap-2" aria-label="Progreso de la configuración inicial">
        {STEPS.map((s, i) => (
          <li key={s.title} aria-current={i === step ? 'step' : undefined}
            className={'rounded-lg border p-2.5 text-xs ' + (i === step ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]' : i < step ? 'border-[var(--border-hairline)] text-[var(--ink-secondary)]' : 'border-[var(--border-hairline)] text-[var(--ink-muted)]')}>
            <span className="mb-1 flex items-center gap-1.5 font-medium">
              {i < step ? <Check size={14} aria-hidden="true" className="text-[var(--ink-primary)]" /> : <span className="num">{i + 1}</span>}
              <span className="truncate">{s.title}</span>
            </span>
            <span className="sr-only">Paso {i + 1} de 3</span>
          </li>
        ))}
      </ol>

      <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <h2 className="text-lg font-semibold">{STEPS[step]?.title}</h2>
        <p className="mb-4 text-sm text-[var(--ink-secondary)]">{STEPS[step]?.hint}</p>

        {step === 0 ? (
          <TextField label="Alias o apodo" name="display_name" value={name} onChange={setName} autoComplete="nickname" maxLength={60} hint="Opcional. Si lo dejás vacío se usa “Usuario”. Solo se muestra en tu panel." />
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-4">
            <MoneyInput label="Sueldo base (₲)" name="default_monthly_income" raw={incomeRaw} onRawChange={setIncomeRaw} hint="Ingreso mensual por defecto. Podés usar expresiones: 3.185.000" />
            <MoneyInput label="Ahorro mensual (₲)" name="default_monthly_savings" raw={savingsRaw} onRawChange={setSavingsRaw} hint="Lo que apartas cada mes para tus metas." />
            <p className="num rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--ink-secondary)]">
              Vista previa: sueldo {formatGuarani(income)} · ahorro {formatGuarani(savings)}
            </p>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-4">
            <MoneyInput label="Límite de gasto hormiga (₲)" name="ant_expense_threshold" raw={antRaw} onRawChange={setAntRaw} hint="Los gastos individuales por debajo de este monto se marcan como hormiga." />
            <TextField label="Inicio de seguimiento" type="date" name="tracking_start_month" value={startMonth} onChange={setStartMonth} required hint="Los meses anteriores no entran en el sobrante acumulado." />
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm">
              <p className="mb-1 font-medium">Resumen</p>
              <p className="text-[var(--ink-secondary)]">{name.trim() || 'Usuario'} · sueldo {formatGuarani(income)} · ahorro {formatGuarani(savings)}</p>
              <p className="num text-[var(--ink-secondary)]">Gastos hormiga menores a {formatGuarani(ant)} · desde {formatDatePY(startMonth)}</p>
            </div>
          </div>
        ) : null}

        {error ? <p role="alert" className="mt-3 rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{error}</p> : null}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {step > 0 ? <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={busy}><ArrowLeft size={17} aria-hidden="true" /> Atrás</Button> : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => void finish(true)} disabled={busy}>Configurar después</Button>
          {step < 2 ? (
            <Button variant="primary" onClick={next} disabled={busy}>Siguiente <ArrowRight size={17} aria-hidden="true" /></Button>
          ) : (
            <Button variant="primary" onClick={() => void finish(false)} disabled={busy}>{busy ? 'Guardando…' : 'Empezar'}</Button>
          )}
        </div>
      </div>

      <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--ink-muted)]"><ShieldCheck size={14} aria-hidden="true" /> Tus datos quedan aislados en tu cuenta.</p>
    </main>
  );
}
