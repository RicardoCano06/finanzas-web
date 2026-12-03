import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Eye, EyeOff, LayoutDashboard, Lock, LogOut, Plus, Settings, BarChart3, CalendarDays } from 'lucide-react';
import type { FinanceSnapshot, Uuid } from '../domain/types.ts';
import { FinanceProvider, type FinanceContextValue } from './FinanceContext.tsx';
import { LoginView } from './LoginView.tsx';
import { LockScreen } from './LockScreen.tsx';
import { DashboardView } from './DashboardView.tsx';
import { AnalyticsAndHistoryView } from './AnalyticsAndHistoryView.tsx';
import { SettingsAndBackupView } from './SettingsAndBackupView.tsx';
import { QuickTransactionModal } from './QuickTransactionModal.tsx';
import type { AuthAdapter, FinanceRepositoryPort, PinAdapter } from './ports.ts';
import { normalizeMonth } from '../domain/ledger.ts';

export type View = 'dashboard' | 'analytics' | 'settings';

function currentMonth(): string { return new Date().toISOString().slice(0, 7); }
function readPrivacy(): boolean { try { return window.localStorage.getItem('finanza.privacy') === '1'; } catch { return false; } }

export function App({ repository, auth, pin }: { repository: FinanceRepositoryPort; auth: AuthAdapter; pin: PinAdapter }) {
  const [userId, setUserId] = useState<Uuid | null>(null);
  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState<boolean>(() => pin.isPinSet());
  const [privacy, setPrivacy] = useState<boolean>(readPrivacy);
  const [month, setMonth] = useState<string>(currentMonth);
  const [view, setView] = useState<View>('dashboard');
  const [modalOpen, setModalOpen] = useState(false);

  // ---- auth ----
  useEffect(() => {
    let active = true;
    void auth.getSession().then((s) => { if (active) { setUserId(s.userId); setReady(true); } });
    const unsub = auth.onAuthStateChange((u) => setUserId(u));
    return () => { active = false; unsub(); };
  }, [auth]);

  const reload = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try { const snap = await repository.fetchSnapshot(userId); setSnapshot(snap); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron cargar tus datos.'); }
    finally { setLoading(false); }
  }, [userId, repository]);

  useEffect(() => { void reload(); }, [reload]);

  const financeValue = useMemo<FinanceContextValue | null>(() => {
    if (!snapshot || !userId) return null;
    return { snapshot, userId, repository, reload };
  }, [snapshot, userId, repository, reload]);

  function togglePrivacy() { setPrivacy((p) => { const n = !p; try { window.localStorage.setItem('finanza.privacy', n ? '1' : '0'); } catch { /* ignore */ } return n; }); }
  async function signOut() { await auth.signOut(); setUserId(null); setSnapshot(null); setLocked(pin.isPinSet()); }

  if (!ready) return <main className="grid min-h-dvh place-items-center p-6"><p className="text-[var(--ink-muted)]">Cargando…</p></main>;
  if (!userId) return <LoginView auth={auth} />;
  if (locked) return <LockScreen pin={pin} onUnlock={() => setLocked(false)} onSignOut={() => void signOut()} />;

  const safeMonth = normalizeMonth(month);

  return (
    <>
      <a href="#contenido" className="skip-link">Saltar al contenido</a>
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur supports-[backdrop-filter]:bg-[var(--bg)]/80" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2">
          <div className="flex items-center gap-2 font-semibold"><img src="/logo.jpg" alt="weno vank" width="32" height="32" className="size-8 rounded-lg object-cover" translate="no" /><span className="hidden sm:inline" translate="no">weno vank</span></div>
          <label className="ml-auto flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
            <CalendarDays size={18} aria-hidden="true" />
            <span className="sr-only">Mes</span>
            <input type="month" value={safeMonth} onChange={(e) => setMonth(e.target.value)} aria-label="Seleccionar mes"
              className="touch min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-[var(--ink)] num" />
          </label>
          <button type="button" onClick={togglePrivacy} aria-pressed={privacy} aria-label={privacy ? 'Mostrar importes' : 'Ocultar importes (modo privacidad)'} title={privacy ? 'Mostrar importes' : 'Modo privacidad'}
            className="touch grid size-11 place-items-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]">
            {privacy ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
          {pin.isPinSet() ? (
            <button type="button" onClick={() => setLocked(true)} aria-label="Bloquear con PIN" title="Bloquear" className="touch grid size-11 place-items-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]"><Lock size={20} aria-hidden="true" /></button>
          ) : null}
          <button type="button" onClick={() => void signOut()} aria-label="Cerrar sesión" title="Cerrar sesión" className="touch grid size-11 place-items-center rounded-lg border border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]"><LogOut size={20} aria-hidden="true" /></button>
        </div>
      </header>

      <main id="contenido" className="mx-auto w-full max-w-3xl px-3 pb-28 pt-4" style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}>
        {error ? <p role="alert" className="mb-4 rounded-lg border border-[var(--coral)] bg-[var(--coral)]/10 p-3 text-sm text-[var(--coral)]">{error}</p> : null}
        {loading && !snapshot ? <p className="text-[var(--ink-muted)]">Cargando tus datos…</p> : null}
        {financeValue ? (
          <FinanceProvider value={financeValue}>
            {view === 'dashboard' ? <DashboardView month={safeMonth} privacy={privacy} onOpenTransaction={() => setModalOpen(true)} /> : null}
            {view === 'analytics' ? <AnalyticsAndHistoryView month={safeMonth} privacy={privacy} /> : null}
            {view === 'settings' ? <SettingsAndBackupView pin={pin} /> : null}
          </FinanceProvider>
        ) : null}
      </main>

      {/* botón flotante + */}
      <button type="button" onClick={() => setModalOpen(true)} aria-label="Nuevo movimiento" title="Nuevo movimiento"
        className="touch fixed bottom-24 right-4 z-40 grid size-14 place-items-center rounded-full bg-[var(--emerald)] text-[#052e22] shadow-lg shadow-black/40 hover:bg-[var(--emerald-strong)] sm:bottom-8">
        <Plus size={28} aria-hidden="true" />
      </button>

      <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <ul className="mx-auto flex max-w-3xl justify-around">
          <li><NavTab active={view === 'dashboard'} onClick={() => setView('dashboard')} icon={<LayoutDashboard size={20} aria-hidden="true" />} label="Inicio" /></li>
          <li><NavTab active={view === 'analytics'} onClick={() => setView('analytics')} icon={<BarChart3 size={20} aria-hidden="true" />} label="Análisis" /></li>
          <li><NavTab active={view === 'settings'} onClick={() => setView('settings')} icon={<Settings size={20} aria-hidden="true" />} label="Ajustes" /></li>
        </ul>
      </nav>

      {financeValue ? (
        <FinanceProvider value={financeValue}>
          <QuickTransactionModal open={modalOpen} month={safeMonth} privacy={privacy} onClose={() => setModalOpen(false)} />
        </FinanceProvider>
      ) : null}
    </>
  );
}

function NavTab({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined}
      className={`touch flex min-h-[56px] min-w-[72px] flex-col items-center justify-center gap-0.5 px-3 py-1.5 text-xs ${active ? 'text-[var(--emerald)]' : 'text-[var(--ink-muted)]'}`}>
      {icon}<span>{label}</span>
    </button>
  );
}

