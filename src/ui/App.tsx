import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3, CalendarDays, ChevronLeft, ChevronRight, Eye, EyeOff, History as HistoryIcon,
  LayoutDashboard, Lock, LogOut, Plus, Settings, Target,
} from 'lucide-react';
import type { FinanceSnapshot, Uuid } from '../domain/types.ts';
import { FinanceProvider, type FinanceContextValue } from './FinanceContext.tsx';
import { LoginView } from './LoginView.tsx';
import { isShortcutBlocked } from './shortcuts.ts';
import { LockScreen } from './LockScreen.tsx';
import { DashboardView } from './DashboardView.tsx';
import { AnalyticsView } from './AnalyticsView.tsx';
import { HistoryView } from './HistoryView.tsx';
import { SettingsAndBackupView } from './SettingsAndBackupView.tsx';
import { QuickTransactionModal } from './QuickTransactionModal.tsx';
import { Button } from './components/Button.tsx';
import type { AuthAdapter, FinanceRepositoryPort, PinAdapter } from './ports.ts';
import { addMonths, computeGoalProgress, normalizeMonth } from '../domain/ledger.ts';

export type View = 'dashboard' | 'analytics' | 'history' | 'settings';

const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function currentMonth(): string { return new Date().toISOString().slice(0, 7); }

function monthTitle(month: string): string {
  const parts = normalizeMonth(month).split('-');
  const name = MONTH_NAMES[Number(parts[1]) - 1] ?? '';
  return name + ' ' + (parts[0] ?? '');
}

function readPrivacy(): boolean { try { return window.localStorage.getItem('finanza.privacy') === '1'; } catch { return false; } }

const VIEW_SLUGS: Record<View, string> = { dashboard: 'inicio', analytics: 'analisis', history: 'historial', settings: 'ajustes' };

function readInitialView(): View {
  const slug = new URLSearchParams(window.location.search).get('vista');
  if (slug === 'analisis') return 'analytics';
  if (slug === 'historial') return 'history';
  if (slug === 'ajustes') return 'settings';
  return 'dashboard';
}

function readInitialMonth(): string {
  const value = new URLSearchParams(window.location.search).get('mes');
  return value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : currentMonth();
}

export function App({ repository, auth, pin }: { repository: FinanceRepositoryPort; auth: AuthAdapter; pin: PinAdapter }) {
  const [userId, setUserId] = useState<Uuid | null>(null);
  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState<boolean>(() => pin.isPinSet());
  const [privacy, setPrivacy] = useState<boolean>(readPrivacy);
  const [month, setMonth] = useState<string>(readInitialMonth);
  const [view, setView] = useState<View>(readInitialView);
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

  function togglePrivacy() {
    setPrivacy((p) => {
      const next = !p;
      try { window.localStorage.setItem('finanza.privacy', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }

  async function signOut() { await auth.signOut(); setUserId(null); setSnapshot(null); setLocked(pin.isPinSet()); }

  // ---- vista y mes reflejados en la URL (sin datos personales) ----
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (view === 'dashboard') params.delete('vista');
    else params.set('vista', VIEW_SLUGS[view]);
    if (normalizeMonth(month) === currentMonth()) params.delete('mes');
    else params.set('mes', normalizeMonth(month));
    const query = params.toString();
    const url = window.location.pathname + (query ? '?' + query : '') + window.location.hash;
    window.history.replaceState(null, '', url);
  }, [view, month]);

  // ---- atajos de teclado (n, /, p, Alt+←/→) ----
  // No se adjunta en Login ni en LockScreen, y se ignora mientras se escribe,
  // se compone texto (IME) o hay un <dialog> abierto.
  useEffect(() => {
    if (!userId || locked) return;
    function onKeyDown(event: KeyboardEvent) {
      if (isShortcutBlocked(event)) return;
      if (event.altKey) {
        if (event.key === 'ArrowLeft') { event.preventDefault(); setMonth((m) => addMonths(m, -1)); }
        else if (event.key === 'ArrowRight') { event.preventDefault(); setMonth((m) => addMonths(m, 1)); }
        return;
      }
      if (event.key === 'n' || event.key === 'N') { event.preventDefault(); setModalOpen(true); return; }
      if (event.key === '/') {
        event.preventDefault();
        setView('history');
        window.setTimeout(() => document.getElementById('history-search')?.focus(), 0);
        return;
      }
      if (event.key === 'p' || event.key === 'P') { event.preventDefault(); togglePrivacy(); return; }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [userId, locked]);

  if (!ready) return <main className="grid min-h-dvh place-items-center p-6"><p className="text-[var(--ink-muted)]">Cargando…</p></main>;
  if (!userId) return <LoginView auth={auth} />;
  if (locked) return <LockScreen pin={pin} onUnlock={() => setLocked(false)} onSignOut={() => void signOut()} />;

  const safeMonth = normalizeMonth(month);
  const isCurrentMonth = safeMonth === currentMonth();

  if (!financeValue) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        {error
          ? <p role="alert" className="rounded-lg border border-[var(--coral)] bg-[var(--coral)]/10 p-3 text-sm text-[var(--coral)]">{error}</p>
          : <p className="text-[var(--ink-muted)]">Cargando tus datos…</p>}
      </main>
    );
  }

  const activeGoal = snapshot?.savings_goals.find((g) => g.status === 'active') ?? null;
  const goalProgress = activeGoal && snapshot ? computeGoalProgress(activeGoal, snapshot.transactions) : null;

  return (
    <FinanceProvider value={financeValue}>
      <a href="#contenido" className="skip-link">Saltar al contenido</a>

      <div className="min-h-dvh lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
        {/* ---- barra lateral escritorio ---- */}
        <aside className="sticky top-0 hidden h-dvh flex-col gap-5 border-r border-[var(--border)] bg-[var(--bg)] px-3 py-4 lg:flex">
          <div className="flex items-center gap-2 px-2 py-1">
            <img src="/logo.jpg" alt="" width="36" height="36" className="size-9 rounded-lg object-cover" translate="no" />
            <span className="text-sm font-semibold tracking-tight" translate="no">weno vank</span>
          </div>

          <nav aria-label="Navegación principal" className="flex flex-col gap-1">
            <SideNavItem icon={<LayoutDashboard size={18} aria-hidden="true" />} label="Inicio" active={view === 'dashboard'} onClick={() => setView('dashboard')} />
            <SideNavItem icon={<BarChart3 size={18} aria-hidden="true" />} label="Análisis" active={view === 'analytics'} onClick={() => setView('analytics')} />
            <SideNavItem icon={<HistoryIcon size={18} aria-hidden="true" />} label="Historial" active={view === 'history'} onClick={() => setView('history')} />
            <SideNavItem icon={<Settings size={18} aria-hidden="true" />} label="Ajustes" active={view === 'settings'} onClick={() => setView('settings')} />
          </nav>

          <div className="mt-auto flex flex-col gap-3">
            {activeGoal && goalProgress ? (
              <section aria-label={'Meta activa: ' + activeGoal.title} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <p className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]"><Target size={14} aria-hidden="true" className="text-[var(--emerald)]" /> Meta activa</p>
                <p className="mt-1 truncate text-sm font-medium" title={activeGoal.title}>{activeGoal.title}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg)]" role="progressbar" aria-valuenow={Math.round(goalProgress.ratio * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={'Progreso de ' + activeGoal.title}>
                  <div className="h-full rounded-full bg-[var(--emerald)]" style={{ width: (goalProgress.ratio * 100).toFixed(1) + '%' }} />
                </div>
                <p className="num mt-1.5 text-xs text-[var(--ink-muted)]">{Math.round(goalProgress.ratio * 100)}% · faltan {'₲ ' + (privacy ? '••••••' : new Intl.NumberFormat('es-PY').format(goalProgress.remaining))}</p>
              </section>
            ) : null}

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-[11px] leading-relaxed text-[var(--ink-subtle)]">
              <p className="mb-1 font-medium text-[var(--ink-muted)]">Atajos</p>
              <p><kbd className="rounded border border-[var(--border)] px-1">n</kbd> nuevo · <kbd className="rounded border border-[var(--border)] px-1">/</kbd> buscar</p>
              <p><kbd className="rounded border border-[var(--border)] px-1">p</kbd> privacidad · <kbd className="rounded border border-[var(--border)] px-1">Alt</kbd> + ←/→ mes</p>
            </div>
          </div>
        </aside>

        {/* ---- columna de contenido ---- */}
        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur supports-[backdrop-filter]:bg-[var(--bg)]/80" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
            <div className="flex min-h-[56px] flex-wrap items-center gap-2 px-3 py-2 lg:px-6">
              <div className="flex min-w-0 items-center gap-2 font-semibold lg:hidden">
                <img src="/logo.jpg" alt="weno vank" width="32" height="32" className="size-8 rounded-lg object-cover" translate="no" />
                <span className="hidden sm:inline" translate="no">weno vank</span>
              </div>

              <div className="hidden items-center gap-1 sm:flex">
                <button type="button" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Mes anterior" title="Mes anterior" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <label className="flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
                  <CalendarDays size={16} aria-hidden="true" />
                  <span className="sr-only">Mes</span>
                  <input type="month" name="month" value={safeMonth} onChange={(e) => setMonth(e.target.value)} aria-label="Seleccionar mes"
                    className="touch min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-[var(--ink)] num" />
                </label>
                <button type="button" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Mes siguiente" title="Mes siguiente" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                {!isCurrentMonth ? <Button variant="ghost" size="sm" onClick={() => setMonth(currentMonth())}>Hoy</Button> : null}
              </div>

              <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
                <label className="flex items-center gap-1.5 text-sm text-[var(--ink-muted)] sm:hidden">
                  <span className="sr-only">Mes</span>
                  <input type="month" name="month" value={safeMonth} onChange={(e) => setMonth(e.target.value)} aria-label="Seleccionar mes"
                    className="touch min-h-[44px] max-w-[116px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-1.5 text-[var(--ink)] num" />
                </label>
                <button type="button" onClick={togglePrivacy} aria-pressed={privacy} aria-label={privacy ? 'Mostrar importes' : 'Ocultar importes (modo privacidad)'} title={privacy ? 'Mostrar importes' : 'Modo privacidad'}
                  className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]">
                  {privacy ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                </button>
                {pin.isPinSet() ? (
                  <button type="button" onClick={() => setLocked(true)} aria-label="Bloquear con PIN" title="Bloquear" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><Lock size={19} aria-hidden="true" /></button>
                ) : null}
                <button type="button" onClick={() => void signOut()} aria-label="Cerrar sesión" title="Cerrar sesión" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"><LogOut size={19} aria-hidden="true" /></button>
                <Button variant="primary" size="sm" className="hidden lg:inline-flex" onClick={() => setModalOpen(true)}>
                  <Plus size={17} aria-hidden="true" /> Nuevo
                </Button>
              </div>
            </div>
          </header>

          <main id="contenido" className="mx-auto w-full max-w-[1440px] flex-1 px-3 pb-28 pt-4 lg:px-6 lg:pb-10 lg:pt-6"
            style={{ paddingLeft: 'max(0.75rem, env(safe-area-inset-left))', paddingRight: 'max(0.75rem, env(safe-area-inset-right))' }}>
            {error ? <p role="alert" className="mb-4 rounded-lg border border-[var(--coral)] bg-[var(--coral)]/10 p-3 text-sm text-[var(--coral)]">{error}</p> : null}
            {loading && !snapshot ? <p className="text-[var(--ink-muted)]">Cargando tus datos…</p> : null}

            {view === 'dashboard' ? <DashboardView month={safeMonth} privacy={privacy} onOpenTransaction={() => setModalOpen(true)} onOpenAnalytics={() => setView('analytics')} /> : null}
            {view === 'analytics' ? <AnalyticsView month={safeMonth} privacy={privacy} onOpenHistory={() => setView('history')} /> : null}
            {view === 'history' ? <HistoryView month={safeMonth} privacy={privacy} /> : null}
            {view === 'settings' ? <SettingsAndBackupView pin={pin} /> : null}
          </main>
        </div>
      </div>

      {/* botón flotante + (móvil) */}
      <button type="button" onClick={() => setModalOpen(true)} aria-label="Nuevo movimiento" title="Nuevo movimiento"
        className="touch fixed bottom-24 right-4 z-40 grid size-14 place-items-center rounded-full bg-[var(--emerald)] text-[#052e22] shadow-lg shadow-black/40 hover:bg-[var(--emerald-strong)] lg:hidden">
        <Plus size={28} aria-hidden="true" />
      </button>

      {/* navegación inferior (móvil) */}
      <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="mx-auto flex max-w-3xl justify-around">
          <li><NavTab active={view === 'dashboard'} onClick={() => setView('dashboard')} icon={<LayoutDashboard size={20} aria-hidden="true" />} label="Inicio" /></li>
          <li><NavTab active={view === 'analytics'} onClick={() => setView('analytics')} icon={<BarChart3 size={20} aria-hidden="true" />} label="Análisis" /></li>
          <li><NavTab active={view === 'history'} onClick={() => setView('history')} icon={<HistoryIcon size={20} aria-hidden="true" />} label="Historial" /></li>
          <li><NavTab active={view === 'settings'} onClick={() => setView('settings')} icon={<Settings size={20} aria-hidden="true" />} label="Ajustes" /></li>
        </ul>
      </nav>

      <QuickTransactionModal open={modalOpen} month={safeMonth} privacy={privacy} onClose={() => setModalOpen(false)} />

      <p className="sr-only" aria-live="polite">{monthTitle(safeMonth)}</p>
    </FinanceProvider>
  );
}

function SideNavItem({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined}
      className={'touch flex min-h-[44px] items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ' + (active ? 'bg-[var(--surface-2)] font-medium text-[var(--ink)]' : 'text-[var(--ink-muted)] hover:bg-[var(--surface-2)]/60 hover:text-[var(--ink)]')}>
      {icon}<span>{label}</span>
    </button>
  );
}

function NavTab({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined}
      className={'touch flex min-h-[56px] min-w-[64px] flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-xs ' + (active ? 'text-[var(--emerald)]' : 'text-[var(--ink-muted)]')}>
      {icon}<span>{label}</span>
    </button>
  );
}
