import { useState } from 'react';
import type { FormEvent } from 'react';
import { Lock, LogOut } from 'lucide-react';
import { Button } from './components/Button.tsx';
import { TextField } from './components/Inputs.tsx';
import type { PinAdapter } from './ports.ts';

/** Candado local por PIN de 4 dígitos. Salida de sesión Supabase como respaldo. */
export function LockScreen({ pin, onUnlock, onSignOut }: { pin: PinAdapter; onUnlock: () => void; onSignOut: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const ok = await pin.verifyPin(value);
    setBusy(false);
    if (ok) { setValue(''); onUnlock(); } else { setError('PIN incorrecto.'); setValue(''); }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-6" aria-labelledby="lock-title">
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--emerald)]" aria-hidden="true"><Lock size={28} /></span>
        <h1 id="lock-title" className="text-xl font-bold">Bloqueado</h1>
        <p className="text-[var(--ink-muted)]">Ingresá tu PIN de 4 dígitos.</p>
      </header>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <TextField label="PIN de 4 dígitos" type="password" name="pin" value={value} onChange={(v) => setValue(v.replace(/\D/g, '').slice(0, 4))}
          inputMode="numeric" autoComplete="one-time-code" maxLength={4} required autoFocus />
        {error ? <p role="alert" className="text-sm text-[var(--coral)]">{error}</p> : null}
        <Button type="submit" variant="primary" size="lg" disabled={busy || value.length !== 4}>{busy ? 'Verificando…' : 'Desbloquear'}</Button>
      </form>
      <Button variant="ghost" onClick={onSignOut}><LogOut size={18} aria-hidden="true" /> Cerrar sesión</Button>
    </main>
  );
}
