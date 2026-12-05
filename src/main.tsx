import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './main.css';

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
  const root = createRoot(container);
  try {
    const [
      { App },
      { financeRepository },
      authRepository,
      pinLock,
    ] = await Promise.all([
      import('./ui/App.tsx'),
      import('./data/repositories/financeRepository.ts'),
      import('./data/authRepository.ts'),
      import('./data/pinLock.ts'),
    ]);

    const auth = {
      signInWithPassword: authRepository.signInWithPassword,
      signOut: authRepository.signOut,
      async getSession() { const s = await authRepository.getSession(); return { userId: s?.user?.id ?? null }; },
      onAuthStateChange(cb: (userId: string | null) => void) {
        return authRepository.onAuthStateChange((session) => cb(session?.user?.id ?? null));
      },
    };

    const pin = {
      isPinSet: pinLock.isPinSet,
      verifyPin: pinLock.verifyPin,
      setPin: pinLock.setPin,
      clearPin: pinLock.clearPin,
    };

    root.render(
      <StrictMode>
        <App repository={financeRepository} auth={auth} pin={pin} />
      </StrictMode>,
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Error de configuración.';
    root.render(
      <main style={{ maxWidth: 640, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif', color: '#F9FAFB', background: '#0B0F17', minHeight: '100dvh' }}>
        <h1 style={{ fontSize: 22 }}>No se pudo iniciar weno vank</h1>
        <p style={{ color: '#9CA3AF' }}>{msg}</p>
        <p style={{ color: '#6B7280', fontSize: 14 }}>Copiá <code>.env.example</code> a <code>.env</code> y completá <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code>.</p>
      </main>,
    );
  }
}

void bootstrap();

