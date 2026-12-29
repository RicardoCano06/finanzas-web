import { initTheme } from './ui/theme.ts';
import { initMotion } from './ui/motion.ts';
import { parseAuthRecoveryUrl } from './domain/authRecovery.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './main.css';

initTheme();
initMotion();
// PWA autoUpdate: si un SW nuevo toma el control, recargar una sola vez
// para servir el bundle nuevo. En la primera visita no recarga.
function setupPwaUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  let reloadPending = false;
  const reloadNow = () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    if (document.querySelector('dialog[open]')) {
      // no cortar un formulario abierto: recargar al cerrarlo
      reloadPending = true;
      return;
    }
    reloadNow();
  });
  document.addEventListener('close', () => {
    if (reloadPending) reloadNow();
  }, true);
}

setupPwaUpdates();

async function bootstrap() {
  const container = document.getElementById('root');
  if (!container) throw new Error('No se encontró #root');

  // Se lee antes de crear el cliente de Auth: Supabase puede consumir el hash.
  const initialRecovery = parseAuthRecoveryUrl(window.location.search, window.location.hash);
  const root = createRoot(container);
  try {
    const [
      { App },
      { financeRepository },
      authRepository,
      pinLock,
      inviteRepository,
      documentRepository,
      peopleRepository,
    ] = await Promise.all([
      import('./ui/App.tsx'),
      import('./data/repositories/financeRepository.ts'),
      import('./data/authRepository.ts'),
      import('./data/pinLock.ts'),
      import('./data/repositories/inviteRepository.ts'),
      import('./data/repositories/documentRepository.ts'),
      import('./data/repositories/peopleRepository.ts'),
    ]);

    const auth = {
      signInWithPassword: authRepository.signInWithPassword,
      signUpWithInvite: authRepository.signUpWithInvite,
      requestPasswordReset: authRepository.requestPasswordReset,
      updateRecoveredPassword: authRepository.updateRecoveredPassword,
      signOut: authRepository.signOut,
      async getSession() {
        try { const s = await authRepository.getSession(); return { userId: s?.user?.id ?? null }; }
        catch { return { userId: null }; } // Supabase inaccesible: mostramos el acceso en vez de colgar.
      },
      onAuthStateChange(cb: (userId: string | null, event: string) => void) {
        return authRepository.onAuthStateChange((session, event) => cb(session?.user?.id ?? null, event));
      },
    };

    const pin = {
      isPinSet: pinLock.isPinSet,
      verifyPin: pinLock.verifyPin,
      setPin: pinLock.setPin,
      clearPin: pinLock.clearPin,
      clearLegacyPin: pinLock.clearLegacyPin,
    };

    const invites = {
      list: inviteRepository.listInviteCodes,
      create: inviteRepository.createInviteCode,
      revoke: inviteRepository.revokeInviteCode,
    };

    const people = {
      list: peopleRepository.adminListPeople,
      setPinkMode: peopleRepository.adminSetPinkMode,
    };

    const documents = {
      list: documentRepository.listDocuments,
      upload: documentRepository.uploadDocument,
      download: documentRepository.downloadDocument,
      remove: documentRepository.deleteDocument,
      link: documentRepository.linkDocument,
      updateMetadata: documentRepository.updateDocumentMetadata,
    };

    root.render(
      <StrictMode>
        <App repository={financeRepository} auth={auth} pin={pin} invites={invites} documents={documents} people={people} initialRecovery={initialRecovery} />
      </StrictMode>,
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Error de configuración.';
    root.render(
      <main style={{ maxWidth: 640, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif', color: 'var(--ink-primary)', background: 'var(--bg-canvas)', minHeight: '100dvh' }}>
        <h1 style={{ fontSize: 22 }}>No se pudo iniciar weno vank</h1>
        <p style={{ color: 'var(--ink-secondary)' }}>{msg}</p>
        <p style={{ color: 'var(--ink-muted)', fontSize: 14 }}>Copiá <code>.env.example</code> a <code>.env</code> y completá <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code>.</p>
      </main>,
    );
  }
}

void bootstrap();

