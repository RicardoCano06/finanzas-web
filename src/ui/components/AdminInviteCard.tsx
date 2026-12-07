import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Loader2, Ticket, UserPlus, X } from 'lucide-react';
import { useFinance } from '../FinanceContext.tsx';
import { Card } from './Card.tsx';
import { Button } from './Button.tsx';
import { TextField } from './Inputs.tsx';
import { ConfirmDialog } from './FormDialog.tsx';
import type { InviteCode } from '../../domain/types.ts';
import { formatDateTimePY } from '../../domain/formatters.ts';

function inviteStatus(code: InviteCode): { label: string; tone: string } {
  if (code.is_used) {
    return {
      label: 'Utilizado' + (code.used_at ? ' · ' + formatDateTimePY(code.used_at) : ''),
      tone: 'text-[var(--ink-muted)]',
    };
  }
  return { label: 'Disponible', tone: 'text-[var(--semantic-positive)]' };
}

/** Tarjeta de administración: genera y revoca invitaciones de un solo uso. */
export function AdminInviteCard() {
  const { snapshot, invites } = useFinance();
  const isAdmin = snapshot.profile.role === 'admin';

  const [codes, setCodes] = useState<InviteCode[] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [latest, setLatest] = useState<InviteCode | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<InviteCode | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setCodes(await invites.list());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las invitaciones.');
    }
  }, [invites, isAdmin]);

  useEffect(() => { void load(); }, [load]);

  if (!isAdmin) return null;

  async function generate() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const code = await invites.create(note);
      setLatest(code);
      setNote('');
      setNotice('Invitación creada. Compartila una sola vez.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la invitación.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!revokeTarget) return;
    setBusy(true);
    setError(null);
    try {
      await invites.revoke(revokeTarget.id);
      if (latest?.id === revokeTarget.id) setLatest(null);
      setRevokeTarget(null);
      setNotice('Invitación revocada.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo revocar la invitación.');
    } finally {
      setBusy(false);
    }
  }

  async function copy(code: InviteCode) {
    try {
      await navigator.clipboard.writeText(code.code);
      setCopiedId(code.id);
      setNotice('Código copiado.');
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      setError('No se pudo copiar. Seleccioná el código manualmente.');
    }
  }

  return (
    <Card ariaLabel="Invitaciones">
      <h2 id="invites-title" className="mb-1 flex items-center gap-2 font-semibold"><UserPlus size={18} aria-hidden="true" /> Invitaciones</h2>
      <p className="mb-3 text-sm text-[var(--ink-secondary)]">Cada código sirve una sola vez y vence al usarse. Solo los administradores pueden generarlos y verlos.</p>

      <form aria-labelledby="invites-title" noValidate onSubmit={(event) => { event.preventDefault(); void generate(); }}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
          <TextField label="Nota (opcional)" value={note} onChange={setNote} maxLength={120} placeholder="Para quién es…" />
          <Button type="submit" variant="primary" className="self-end" disabled={busy}>
            {busy ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Ticket size={17} aria-hidden="true" />} {busy ? 'Generando…' : 'Generar código'}
          </Button>
        </div>
      </form>

      {latest ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3">
          <span className="text-sm text-[var(--ink-secondary)]">Nuevo código:</span>
          <code className="num rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-base font-semibold tracking-wider">{latest.code}</code>
          <Button variant="secondary" size="sm" onClick={() => void copy(latest)}>
            {copiedId === latest.id ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copiedId === latest.id ? 'Copiado' : 'Copiar'}
          </Button>
        </div>
      ) : null}

      {notice ? <p role="status" className="mt-3 text-sm text-[var(--semantic-positive)]">{notice}</p> : null}
      {error ? <p role="alert" className="mt-3 rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{error}</p> : null}

      <div className="mt-4">
        <p className="mb-1.5 text-xs font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">Historial</p>
        {codes === null ? <p className="flex items-center gap-2 text-sm text-[var(--ink-secondary)]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Cargando…</p> : null}
        {codes && codes.length === 0 ? <p className="text-sm text-[var(--ink-secondary)]">Todavía no generaste invitaciones.</p> : null}
        <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
          {(codes ?? []).map((code) => {
            const status = inviteStatus(code);
            return (
              <li key={code.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <code className="num font-semibold tracking-wider">{code.code}</code>
                <span className={'text-xs ' + status.tone}>{status.label}</span>
                {code.note ? <span className="truncate text-xs text-[var(--ink-secondary)]">· {code.note}</span> : null}
                <span className="ml-auto text-xs text-[var(--ink-muted)]">{formatDateTimePY(code.created_at)}</span>
                {!code.is_used ? (
                  <>
                    <button type="button" onClick={() => void copy(code)} aria-label={'Copiar ' + code.code} title="Copiar" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">
                      {copiedId === code.id ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
                    </button>
                    <button type="button" onClick={() => { setError(null); setRevokeTarget(code); }} disabled={busy} aria-label={'Revocar ' + code.code} title="Revocar" className="touch grid size-11 place-items-center rounded-lg text-[var(--semantic-negative)] hover:bg-[var(--bg-elevated)]">
                      <X size={17} aria-hidden="true" />
                    </button>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      <ConfirmDialog
        open={revokeTarget !== null}
        title="Revocar invitación"
        confirmLabel="Revocar"
        onClose={() => { if (!busy) setRevokeTarget(null); }}
        onConfirm={() => void revoke()}
        busy={busy}
        error={error}
        message={revokeTarget ? <p>El código <strong className="num text-[var(--ink-primary)]">{revokeTarget.code}</strong> deja de ser válido y no se puede recuperar.</p> : null}
      />
    </Card>
  );
}
