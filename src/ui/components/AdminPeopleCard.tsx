import { useCallback, useEffect, useState } from 'react';
import { Flower2, Loader2 } from 'lucide-react';
import { useFinance } from '../FinanceContext.tsx';
import { Card } from './Card.tsx';
import type { PersonTheme } from '../../domain/types.ts';

/**
 * Panel de personas: concede o quita el modo rosita por persona (solo admins).
 * El permiso vive en la DB (profiles.pink_mode); aqui solo se conmuta via RPC.
 */
export function AdminPeopleCard() {
  const { snapshot, userId, people } = useFinance();
  const isAdmin = snapshot.profile.role === 'admin';

  const [peopleList, setPeopleList] = useState<PersonTheme[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setPeopleList(await people.list());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las personas.');
    }
  }, [people, isAdmin]);

  useEffect(() => { void load(); }, [load]);

  if (!isAdmin) return null;

  async function toggle(person: PersonTheme) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const enabled = await people.setPinkMode(person.id, !person.pink_mode);
      setNotice(enabled
        ? 'Modo rosita concedido a ' + person.display_name + '.'
        : 'Modo rosita quitado a ' + person.display_name + '.');
      setPeopleList((current) => (current ?? []).map((p) => (p.id === person.id ? { ...p, pink_mode: enabled } : p)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar el modo rosita.');
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card ariaLabel="Personas">
      <h2 id="people-title" className="mb-1 flex items-center gap-2 font-semibold"><Flower2 size={18} aria-hidden="true" /> Personas</h2>
      <p className="mb-3 text-sm text-[var(--ink-secondary)]">Concedé el modo rosita por persona: quien lo tenga puede elegir entre oscuro, claro y rosita en Apariencia.</p>

      {peopleList === null ? (
        <p className="flex items-center gap-2 text-sm text-[var(--ink-secondary)]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Cargando…</p>
      ) : null}
      {peopleList !== null && peopleList.length === 0 ? (
        <p className="text-sm text-[var(--ink-secondary)]">Todavía no hay personas registradas.</p>
      ) : null}

      <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
        {(peopleList ?? []).map((person) => (
          <li key={person.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-[var(--ink-primary)]">{person.display_name}{person.id === userId ? ' (vos)' : ''}</p>
              <p className="text-xs text-[var(--ink-muted)]">{person.role === 'admin' ? 'Administrador' : 'Miembro'}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={person.pink_mode}
              aria-label={'Modo rosita de ' + person.display_name}
              onClick={() => void toggle(person)}
              disabled={busy}
              className={'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ' + (person.pink_mode ? 'border-transparent bg-[var(--pink)]' : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]')}
            >
              <span className={'inline-block size-4 rounded-full bg-white shadow transition-transform ' + (person.pink_mode ? 'translate-x-6' : 'translate-x-1')} />
            </button>
          </li>
        ))}
      </ul>

      {notice ? <p role="status" className="mt-3 text-sm text-[var(--semantic-positive)]">{notice}</p> : null}
      {error ? <p role="alert" className="mt-3 rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{error}</p> : null}
    </Card>
  );
}
