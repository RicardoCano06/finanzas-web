import { useState } from 'react';
import type { FormEvent } from 'react';
import { Lock, LogOut } from 'lucide-react';
import { Button } from './components/Button.tsx';
import { TextField } from './components/Inputs.tsx';
import type { PinAdapter } from './ports.ts';

/** Candado local por PIN de 4 dígitos. Salida de sesión Supabase como respaldo. */
export function LockScreen({ userId, pin, onUnlock, onSignOut }: {
  userId: string; pin: PinAdapter; onUnlock: () => void; onSignOut: () => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (value.length !== 4) {
      setError('Ingresá los 4 dígitos del PIN.');
      document.getElementById('pin-lock')?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ok = await pin.verifyPin(userId, value);
      if (ok) { setValue(''); onUnlock(); } else { setError('PIN incorrecto.'); setValue(''); }
    } catch {
      setError('No se pudo verificar el PIN. Intentá de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-6" aria-labelledby="lock-title">
      <header className="enter flex flex-col items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] shadow-[var(--shadow-card)]" aria-hidden="true"><Lock size={28} /></span>
        <h1 id="lock-title" className="text-xl font-bold">Bloqueado</h1>
        <p className="text-[var(--ink-secondary)]">Ingresá tu PIN de 4 dígitos.</p>
      </header>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          id="pin-lock"
          label="PIN de 4 dígitos"
          type="password"
          name="pin"
          value={value}
          onChange={(v) => { setValue(v.replace(/\D/g, '').slice(0, 4)); setError(null); }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          required
          autoFocus
          error={error ?? undefined}
        />
        <Button type="submit" variant="primary" size="lg" disabled={busy}>{busy ? 'Verificando…' : 'Desbloquear'}</Button>
      </form>
      <Button variant="ghost" onClick={onSignOut}><LogOut size={18} aria-hidden="true" /> Cerrar sesión</Button>
    </main>
  );
}
