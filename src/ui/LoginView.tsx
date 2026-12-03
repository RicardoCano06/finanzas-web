import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from './components/Button.tsx';
import { TextField } from './components/Inputs.tsx';
import type { AuthAdapter } from './ports.ts';

/** Acceso único (email + contraseña). Sin registro público. Sin PII en URLs. */
export function LoginView({ auth }: { auth: AuthAdapter }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await auth.signInWithPassword(email, password);
      if (!res.ok) setError(res.error ?? 'No se pudo iniciar sesión.');
    } catch {
      setError('No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <header className="flex flex-col items-center gap-3 text-center">
        <img src="/logo.jpg" alt="weno vank" width="56" height="56" className="size-14 rounded-2xl border border-[var(--border)] object-cover" />
        <div>
          <h1 className="text-2xl font-bold">weno vank</h1>
          <p className="text-[var(--ink-muted)]">Tus finanzas, billeteras y metas en <span className="num">₲</span>. Iniciá sesión.</p>
        </div>
      </header>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" aria-labelledby="login-title">
        <h2 id="login-title" className="sr-only">Iniciar sesión</h2>
        <TextField label="Correo" type="email" name="email" value={email} onChange={setEmail} autoComplete="email" inputMode="email" required autoFocus />
        <TextField label="Contraseña" type="password" name="password" value={password} onChange={setPassword} autoComplete="current-password" required />
        {error ? <p role="alert" className="rounded-lg border border-[var(--coral)] bg-[var(--coral)]/10 p-3 text-sm text-[var(--coral)]">{error}</p> : null}
        <Button type="submit" variant="primary" size="lg" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</Button>
      </form>
      <p className="text-center text-xs text-[var(--ink-subtle)]">Acceso único. No hay registro público. Nunca ponemos datos personales en la URL.</p>
    </main>
  );
}
