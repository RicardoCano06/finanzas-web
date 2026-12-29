import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3, ChevronLeft, ChevronRight, Eye, EyeOff, FileText, History as HistoryIcon,
  LayoutDashboard, Lock, LogOut, Plus, Settings, Target,
} from 'lucide-react';
import type { FinanceSnapshot, Uuid } from '../domain/types.ts';
import { FinanceProvider, type FinanceContextValue } from './FinanceContext.tsx';
import { LoginView } from './LoginView.tsx';
import { PasswordResetView } from './PasswordResetView.tsx';
import { isShortcutBlocked } from './shortcuts.ts';
import { LockScreen } from './LockScreen.tsx';
import { DashboardView } from './DashboardView.tsx';
import { AnalyticsView } from './AnalyticsView.tsx';
import { HistoryView } from './HistoryView.tsx';
import { SettingsAndBackupView } from './SettingsAndBackupView.tsx';
import { DocumentsView } from './DocumentsView.tsx';
import { OnboardingWizard } from './OnboardingWizard.tsx';
import { QuickTransactionModal } from './QuickTransactionModal.tsx';
import { Button } from './components/Button.tsx';
import { Money } from './components/Money.tsx';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import { LogoImage } from './components/LogoImage.tsx';
import { applyTheme, readTheme } from './theme.ts';
import { MonthPicker } from './components/MonthPicker.tsx';
import { DashboardSkeleton } from './components/Skeleton.tsx';
import { subscribeMotion } from './motion.ts';
import type { AuthAdapter, DocumentAdapter, FinanceRepositoryPort, InviteAdapter, PeopleAdapter, PinAdapter } from './ports.ts';
import { addMonths, computeAccountBalances, computeGoalProgress, normalizeMonth } from '../domain/ledger.ts';
import { formatMonthYearPY, formatPercent, todayAsuncionIso } from '../domain/formatters.ts';
import { buildViewHref, isPlainLeftClick, VIEW_SLUGS, viewFromLocation, type View } from './navigation.ts';
import { parseAuthRecoveryUrl, shouldActivateRecoveryAfterSignIn, type AuthRecoveryUrl } from '../domain/authRecovery.ts';

export type { View } from './navigation.ts';

function currentMonth(): string { return todayAsuncionIso().slice(0, 7); }

function monthTitle(month: string): string {
  return formatMonthYearPY(normalizeMonth(month));
}

function readPrivacy(): boolean { try { return window.localStorage.getItem('finanza.privacy') === '1'; } catch { return false; } }

function readInitialView(): View {
  return viewFromLocation(window.location.pathname, window.location.search);
}

function readInitialMonth(): string {
  const value = new URLSearchParams(window.location.search).get('mes');
  return value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : currentMonth();
}

export function App({ repository, auth, pin, invites, documents, people, initialRecovery }: {
  repository: FinanceRepositoryPort; auth: AuthAdapter; pin: PinAdapter; invites: InviteAdapter; documents: DocumentAdapter; people: PeopleAdapter;
  initialRecovery: AuthRecoveryUrl;
}) {
  const [userId, setUserId] = useState<Uuid | null>(null);
  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() =>
    initialRecovery.hasRecoveryParams && !initialRecovery.hasRecoveryError);
  const [recoveryLinkError, setRecoveryLinkError] = useState<string | null>(() =>
    initialRecovery.hasRecoveryError
      ? (initialRecovery.errorMessage ?? 'El enlace de recuperación venció o ya fue utilizado. Solicitá uno nuevo.')
      : null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState<boolean>(readPrivacy);
  const [month, setMonth] = useState<string>(readInitialMonth);
  const [view, setView] = useState<View>(readInitialView);
  const [modalOpen, setModalOpen] = useState(false);
  // cambia la preferencia de animaciones → se remonta la vista actual y la nueva
  // elección se aplica al instante (los gráficos re-entran coreografiados)
  const [motionEpoch, setMotionEpoch] = useState(0);
  useEffect(() => subscribeMotion(() => setMotionEpoch((epoch) => epoch + 1)), []);

  // si el permiso del modo rosita se quitó con el tema rosa activo, volver a claro
  // (solo con perfil cargado: mientras carga no toca la elección del dispositivo)
  const pinkAllowed = snapshot?.profile.pink_mode ?? false;
  useEffect(() => {
    if (snapshot && !snapshot.profile.pink_mode && readTheme() === 'rosa') applyTheme('light');
  }, [snapshot, pinkAllowed]);

  const walletBalances = useMemo(() => snapshot
    ? computeAccountBalances(snapshot.accounts.filter((a) => !a.is_archived), snapshot.transactions)
    : [], [snapshot]);

  // ---- auth ----
  useEffect(() => {
    let active = true;
    void auth.getSession().then((s) => {
      if (!active) return;
      setUserId(s.userId);
      setReady(true);
      if (initialRecovery.hasRecoveryParams && !initialRecovery.hasRecoveryError) {
        if (s.userId) {
          // Un enlace PKCE puede completar la sesión sin emitir PASSWORD_RECOVERY.
          if (shouldActivateRecoveryAfterSignIn(initialRecovery, s.userId)) {
            setIsPasswordRecovery(true);
            setRecoveryLinkError(null);
          }
          window.history.replaceState({}, document.title, '/');
        } else if (!initialRecovery.isPkceRecovery) {
          // Hash de recuperación sin sesión: el enlace venció o ya se usó.
          setIsPasswordRecovery(false);
          setRecoveryLinkError('El enlace de recuperación venció o ya fue utilizado. Solicitá uno nuevo.');
          window.history.replaceState({}, document.title, '/');
        }
        // PKCE sin sesión todavía: no borrar ?code=; Supabase lo está canjeando.
      }
    });
    const unsub = auth.onAuthStateChange((u, event) => {
      setUserId(u);
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
        setRecoveryLinkError(null);
        const parsed = parseAuthRecoveryUrl(window.location.search, window.location.hash);
        if (parsed.hasRecoveryParams) {
          window.history.replaceState({}, document.title, '/');
        }
      }
      if (event === 'SIGNED_IN' && shouldActivateRecoveryAfterSignIn(initialRecovery, u)) {
        // Fallback para Supabase Cloud con ?code=: no siempre emite PASSWORD_RECOVERY.
        setIsPasswordRecovery(true);
        setRecoveryLinkError(null);
        window.history.replaceState({}, document.title, '/');
      }
      if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
    });
    return () => { active = false; unsub(); };
  }, [auth, initialRecovery]);

  // Un enlace vencido nunca deja el error en la barra de direcciones.
  useEffect(() => {
    if (!initialRecovery.hasRecoveryError) return;
    setRecoveryLinkError(initialRecovery.errorMessage
      ?? 'El enlace de recuperación venció o ya fue utilizado. Solicitá uno nuevo.');
    window.history.replaceState({}, document.title, '/');
  }, [initialRecovery]);

  // Un acceso viejo a /login no debe quedar visible después de autenticar.
  useEffect(() => {
    if (userId && window.location.pathname === '/login') {
      window.history.replaceState({}, document.title, '/' + window.location.search);
    }
  }, [userId]);

  // El PIN es local y por usuario: al cambiar de cuenta se recalcula el candado.
  useEffect(() => { setLocked(userId ? pin.isPinSet(userId) : false); }, [userId, pin]);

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
    return { snapshot, userId, repository, documents, invites, people, reload };
  }, [snapshot, userId, repository, documents, invites, people, reload]);

  function togglePrivacy() {
    setPrivacy((p) => {
      const next = !p;
      try { window.localStorage.setItem('finanza.privacy', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }

  async function signOut() {
    await auth.signOut();
    pin.clearLegacyPin?.(); // la clave global antigua no debe heredarse entre usuarios
    setIsPasswordRecovery(false);
    setRecoveryLinkError(null);
    setAuthNotice(null);
    setUserId(null);
    setSnapshot(null);
    setLocked(false);
    window.history.replaceState({}, document.title, '/');
  }

  async function completePasswordReset() {
    setIsPasswordRecovery(false);
    setRecoveryLinkError(null);
    setLocked(false);
    setAuthNotice('Contraseña actualizada correctamente');
    window.history.replaceState({}, document.title, '/');
    await reload();
  }

  // Cada cambio de vista arranca desde arriba: el scroll no debe heredarse
  // de la vista anterior (SPA: el contenido se intercambia en el mismo main).
  useEffect(() => {
    (document.scrollingElement ?? document.documentElement).scrollTo(0, 0);
  }, [view]);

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

  if (!ready) return <main className="grid min-h-dvh place-items-center p-6"><p className="text-[var(--ink-secondary)]">Cargando…</p></main>;
  if (isPasswordRecovery) {
    return <PasswordResetView auth={auth} onSuccess={() => void completePasswordReset()} onCancel={() => void signOut()} />;
  }
  if (!userId || recoveryLinkError) {
    return (
      <LoginView
        auth={auth}
        recoveryLinkError={recoveryLinkError}
        onDismissRecoveryError={() => setRecoveryLinkError(null)}
      />
    );
  }
  if (locked && userId) return <LockScreen userId={userId} pin={pin} onUnlock={() => setLocked(false)} onSignOut={() => void signOut()} />;

  const safeMonth = normalizeMonth(month);
  const isCurrentMonth = safeMonth === currentMonth();

  if (!financeValue) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        {error
          ? <p role="alert" className="rounded-md border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{error}</p>
          : <div className="w-full max-w-3xl"><DashboardSkeleton /></div>}
      </main>
    );
  }

  if (snapshot && !snapshot.profile.onboarding_completed) {
    return <FinanceProvider value={financeValue}><OnboardingWizard /></FinanceProvider>;
  }

  const activeGoal = snapshot?.savings_goals.find((g) => g.status === 'active' && g.is_primary)
    ?? snapshot?.savings_goals.find((g) => g.status === 'active') ?? null;
  const goalProgress = activeGoal && snapshot ? computeGoalProgress(activeGoal, snapshot.transactions) : null;

  return (
    <FinanceProvider value={financeValue}>
      <a href="#contenido" className="skip-link">Saltar al contenido</a>

      <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
        {/* ---- barra lateral escritorio ---- */}
        <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-5 lg:flex">
          <div className="flex items-center gap-2.5 px-2">
            <LogoImage size={36} className="size-9 rounded-lg border border-[var(--border-hairline)] object-cover" />
            <span className="text-sm font-semibold tracking-tight" translate="no">weno vank</span>
            <div className="ml-auto"><ThemeToggle allowPink={snapshot?.profile.pink_mode ?? false} /></div>
          </div>

          <nav aria-label="Navegación principal" className="flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <p className="stat-label px-2.5 pb-1">Panel</p>
              <SideNavItem icon={<LayoutDashboard size={18} aria-hidden="true" />} label="Inicio" active={view === 'dashboard'} href={buildViewHref('dashboard', safeMonth)} onClick={() => setView('dashboard')} />
              <SideNavItem icon={<BarChart3 size={18} aria-hidden="true" />} label="Análisis" active={view === 'analytics'} href={buildViewHref('analytics', safeMonth)} onClick={() => setView('analytics')} />
            </div>
            <div className="flex flex-col gap-1">
              <p className="stat-label px-2.5 pb-1">Registros</p>
              <SideNavItem icon={<HistoryIcon size={18} aria-hidden="true" />} label="Historial" active={view === 'history'} href={buildViewHref('history', safeMonth)} onClick={() => setView('history')} />
              <SideNavItem icon={<FileText size={18} aria-hidden="true" />} label="Comprobantes" active={view === 'documents'} href={buildViewHref('documents', safeMonth)} onClick={() => setView('documents')} />
            </div>
            <div className="flex flex-col gap-1">
              <p className="stat-label px-2.5 pb-1">Sistema</p>
              <SideNavItem icon={<Settings size={18} aria-hidden="true" />} label="Ajustes" active={view === 'settings'} href={buildViewHref('settings', safeMonth)} onClick={() => setView('settings')} />
            </div>
          </nav>

          <div className="mt-auto flex flex-col gap-3">
            <section aria-label="Billeteras del panel" className="card p-3">
              <p className="stat-label">Billeteras</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {walletBalances.map((wallet) => (
                  <li key={wallet.accountId} className="flex min-w-0 items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs text-[var(--ink-secondary)]" title={wallet.name}>{wallet.name}</span>
                    <span className="num shrink-0 whitespace-nowrap text-xs font-medium tabular-nums"><Money amount={wallet.balance} masked={privacy} /></span>
                  </li>
                ))}
              </ul>
            </section>

            {activeGoal && goalProgress ? (
              <section aria-label={'Meta activa: ' + activeGoal.title} className="card p-3">
                <p className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]"><Target size={14} aria-hidden="true" className="text-[var(--semantic-positive)]" /> Meta activa</p>
                <p className="mt-1 truncate text-sm font-medium" title={activeGoal.title}>{activeGoal.title}</p>
                <div className="progress mt-2" role="progressbar" aria-valuenow={Math.round(goalProgress.ratio * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={'Progreso de ' + activeGoal.title}>
                  <i className="bg-[var(--semantic-positive)]" style={{ width: (goalProgress.ratio * 100).toFixed(1) + '%' }} />
                </div>
                <p className="num mt-1.5 text-xs text-[var(--ink-secondary)]">{formatMonthYearPY(safeMonth)} · {formatPercent(goalProgress.ratio * 100, { decimals: 0 })} · faltan <Money amount={goalProgress.remaining} masked={privacy} /></p>
              </section>
            ) : null}

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-[11px] leading-relaxed text-[var(--ink-muted)]">
              <p className="stat-label mb-1.5">Atajos</p>
              <p><kbd>n</kbd> nuevo · <kbd>/</kbd> buscar</p>
              <p className="mt-0.5"><kbd>p</kbd> privacidad · <kbd>Alt</kbd> + ←/→ mes</p>
            </div>

            {/* firma de identidad */}
            <p className="flex items-center gap-1.5 border-t border-[var(--border-hairline)] pt-3 px-1 text-[11px] text-[var(--ink-muted)]">
              <span className="text-sm font-semibold leading-none text-[var(--ink-secondary)]" aria-hidden="true">₲</span>
              <span>weno vank · hecho en Paraguay</span>
            </p>
          </div>
        </aside>

        {/* ---- columna de contenido ---- */}
        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur supports-[backdrop-filter]:bg-[var(--bg-canvas)]/75" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
            <div className="flex min-h-[56px] items-center gap-2 px-3 py-2 lg:px-8">
              <div className="flex min-w-0 items-center gap-2 font-semibold lg:hidden">
                <LogoImage size={32} alt="weno vank" className="size-8 rounded-lg border border-[var(--border-hairline)] object-cover" />
                <span translate="no">weno vank</span>
              </div>

              <div className="hidden items-center gap-1 sm:flex">
                <button type="button" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Mes anterior" title="Mes anterior" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] active:scale-95">
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <MonthPicker month={safeMonth} onChange={setMonth} />
                <button type="button" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Mes siguiente" title="Mes siguiente" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] active:scale-95">
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                {!isCurrentMonth ? <Button variant="ghost" size="sm" onClick={() => setMonth(currentMonth())}>Hoy</Button> : null}
              </div>

              <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
                <button type="button" onClick={togglePrivacy} aria-pressed={privacy} aria-label={privacy ? 'Mostrar importes' : 'Ocultar importes (modo privacidad)'} title={privacy ? 'Mostrar importes' : 'Modo privacidad'}
                  className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] active:scale-95">
                  {privacy ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                </button>
                <div className="lg:hidden"><ThemeToggle allowPink={snapshot?.profile.pink_mode ?? false} /></div>
                {pin.isPinSet(userId) ? (
                  <button type="button" onClick={() => setLocked(true)} aria-label="Bloquear con PIN" title="Bloquear" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] active:scale-95"><Lock size={19} aria-hidden="true" /></button>
                ) : null}
                <button type="button" onClick={() => void signOut()} aria-label="Cerrar sesión" title="Cerrar sesión" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] active:scale-95"><LogOut size={19} aria-hidden="true" /></button>
                <Button variant="primary" size="sm" className="hidden lg:inline-flex" onClick={() => setModalOpen(true)}>
                  <Plus size={17} aria-hidden="true" /> Nuevo
                </Button>
              </div>
            </div>
              <div className="flex items-center justify-center gap-1 border-t border-[var(--border-hairline)] px-2 py-1.5 sm:hidden">
                <button type="button" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Mes anterior" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors active:scale-95">
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <MonthPicker month={safeMonth} onChange={setMonth} className="min-w-[168px]" />
                <button type="button" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Mes siguiente" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] transition-colors active:scale-95">
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                {!isCurrentMonth ? <Button variant="ghost" size="sm" onClick={() => setMonth(currentMonth())}>Hoy</Button> : null}
              </div>
          </header>

          <main id="contenido" className="mx-auto w-full max-w-[1440px] flex-1 pb-28 pt-5 lg:pb-12 lg:pt-7">
            {authNotice ? (
              <div role="status" className="mb-4 flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 text-sm" style={{ whiteSpace: 'normal' }}>
                <span className="flex items-center gap-2"><span className="inline-flex size-2 rounded-full bg-[var(--semantic-positive)]" aria-hidden="true" />{authNotice}</span>
                <button type="button" onClick={() => setAuthNotice(null)} className="touch min-h-11 shrink-0 px-2 link-quiet" aria-label="Cerrar aviso">Cerrar</button>
              </div>
            ) : null}
            {error ? <p role="alert" className="badge badge-negative mb-4 flex w-full rounded-xl p-3 text-sm" style={{ whiteSpace: 'normal' }}>{error}</p> : null}
            {loading && !snapshot ? <p className="text-[var(--ink-secondary)]">Cargando tus datos…</p> : null}

            <div key={view + '-' + motionEpoch} className="reveal">
              {view === 'dashboard' ? <DashboardView month={safeMonth} privacy={privacy} onOpenTransaction={() => setModalOpen(true)} onOpenAnalytics={() => setView('analytics')} onOpenHistory={() => setView('history')} /> : null}
              {view === 'analytics' ? <AnalyticsView month={safeMonth} privacy={privacy} onOpenHistory={() => setView('history')} /> : null}
              {view === 'history' ? <HistoryView month={safeMonth} privacy={privacy} onOpenTransaction={() => setModalOpen(true)} /> : null}
              {view === 'documents' ? <DocumentsView month={safeMonth} privacy={privacy} /> : null}
              {view === 'settings' ? <SettingsAndBackupView pin={pin} /> : null}
            </div>
          </main>
        </div>
      </div>

      {/* botón flotante + (móvil) */}
      <button type="button" onClick={() => setModalOpen(true)} aria-label="Nuevo movimiento" title="Nuevo movimiento"
        className="touch fixed bottom-24 right-4 z-40 grid size-14 place-items-center rounded-full bg-[var(--accent-primary)] text-[var(--accent-on-primary)] shadow-[var(--shadow-pop)] transition-transform active:scale-90 lg:hidden">
        <Plus size={28} aria-hidden="true" />
      </button>

      {/* navegación inferior (móvil) */}
      <nav aria-label="Navegación principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="mx-auto flex max-w-3xl justify-around px-1">
          <li><NavTab active={view === 'dashboard'} href={buildViewHref('dashboard', safeMonth)} onClick={() => setView('dashboard')} icon={<LayoutDashboard size={20} aria-hidden="true" />} label="Inicio" /></li>
          <li><NavTab active={view === 'analytics'} href={buildViewHref('analytics', safeMonth)} onClick={() => setView('analytics')} icon={<BarChart3 size={20} aria-hidden="true" />} label="Análisis" /></li>
          <li><NavTab active={view === 'history'} href={buildViewHref('history', safeMonth)} onClick={() => setView('history')} icon={<HistoryIcon size={20} aria-hidden="true" />} label="Historial" /></li>
          <li><NavTab active={view === 'documents'} href={buildViewHref('documents', safeMonth)} onClick={() => setView('documents')} icon={<FileText size={20} aria-hidden="true" />} label="Comprobantes" /></li>
          <li><NavTab active={view === 'settings'} href={buildViewHref('settings', safeMonth)} onClick={() => setView('settings')} icon={<Settings size={20} aria-hidden="true" />} label="Ajustes" /></li>
        </ul>
      </nav>

      <QuickTransactionModal open={modalOpen} month={safeMonth} privacy={privacy} onClose={() => setModalOpen(false)} />

      <p className="sr-only" aria-live="polite">{monthTitle(safeMonth)}</p>
    </FinanceProvider>
  );
}

function SideNavItem({ active, onClick, href, icon, label }: { active: boolean; onClick: () => void; href: string; icon: ReactNode; label: string }) {
  return (
    <a href={href} onClick={(event) => { if (!isPlainLeftClick(event)) return; event.preventDefault(); onClick(); }} aria-current={active ? 'page' : undefined}
      className={'relative touch flex min-h-[44px] items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ' + (active ? 'bg-[var(--bg-subtle)] font-medium text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]/70 hover:text-[var(--ink-primary)]')}>
      {active ? <span aria-hidden="true" className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-[var(--accent-primary)]" /> : null}
      {icon}<span>{label}</span>
    </a>
  );
}

function NavTab({ active, onClick, href, icon, label }: { active: boolean; onClick: () => void; href: string; icon: ReactNode; label: string }) {
  return (
    <a href={href} onClick={(event) => { if (!isPlainLeftClick(event)) return; event.preventDefault(); onClick(); }} aria-current={active ? 'page' : undefined}
      className={'touch flex min-h-[56px] min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1.5 text-[11px] transition-colors ' + (active ? 'bg-[var(--bg-subtle)] font-medium text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]')}>
      {icon}<span>{label}</span>
    </a>
  );
}
