import { useState } from 'react';
import type { FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { Button } from './components/Button.tsx';
import { PasswordField } from './components/PasswordField.tsx';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { PasswordResetSchema } from '../domain/schemas.ts';
import type { AuthAdapter } from './ports.ts';

/** Formulario exclusivo de la sesión de recuperación de Supabase. */
export function PasswordResetView({ auth, onSuccess, onCancel }: {
  auth: AuthAdapter;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setPasswordError(null);
    setConfirmError(null);
    setFormError(null);

    const result = PasswordResetSchema.safeParse({ password, confirmPassword });
    if (!result.success) {
      const passwordIssue = result.error.issues.find((issue) => issue.path[0] === 'password');
      const confirmIssue = result.error.issues.find((issue) => issue.path[0] === 'confirmPassword');
      setPasswordError(passwordIssue?.message ?? null);
      setConfirmError(confirmIssue?.message ?? null);
      const firstId = passwordIssue ? 'reset-password' : 'reset-confirm';
      document.getElementById(firstId)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await auth.updateRecoveredPassword(result.data.password);
      onSuccess();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'No se pudo actualizar la contraseña. Solicitá un nuevo enlace e intentá otra vez.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <img src="/logo.jpg" alt="" width="40" height="40" className="size-10 rounded-md border border-[var(--border-hairline)] object-cover" translate="no" />
          <span className="truncate text-sm font-semibold tracking-tight" translate="no">weno vank</span>
        </div>
        <ThemeToggle />
      </header>

      <section aria-labelledby="reset-title" className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="mb-5 flex items-start gap-2.5">
          <KeyRound size={20} className="mt-0.5 shrink-0 text-[var(--ink-secondary)]" aria-hidden="true" />
          <div>
            <h1 id="reset-title" className="text-xl font-semibold">Restablecer contraseña</h1>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">Creá una nueva contraseña para volver a entrar a tu cuenta.</p>
          </div>
        </div>

        {formError ? <p role="alert" className="mb-4 rounded-md border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{formError}</p> : null}

        <form noValidate onSubmit={onSubmit} aria-labelledby="reset-title" className="flex flex-col gap-4">
          <PasswordField
            id="reset-password"
            label="Nueva contraseña"
            name="new_password"
            value={password}
            onChange={(value) => { setPassword(value); setPasswordError(null); }}
            autoComplete="new-password"
            required
            maxLength={128}
            hint="Mínimo 8 caracteres."
            error={passwordError ?? undefined}
            autoFocus
          />
          <PasswordField
            id="reset-confirm"
            label="Confirmar nueva contraseña"
            name="confirm_new_password"
            value={confirmPassword}
            onChange={(value) => { setConfirmPassword(value); setConfirmError(null); }}
            autoComplete="new-password"
            required
            maxLength={128}
            error={confirmError ?? undefined}
          />
          <Button type="submit" variant="primary" size="lg" disabled={submitting}>
            {submitting ? 'Guardando…' : 'Guardar nueva contraseña'}
          </Button>
          <Button type="button" variant="ghost" size="lg" onClick={onCancel} disabled={submitting}>
            Cancelar
          </Button>
        </form>
      </section>

      <p className="text-center text-xs text-[var(--ink-muted)]">Al guardar, se cierra el enlace de recuperación y se borra el PIN local de este dispositivo.</p>
    </main>
  );
}
