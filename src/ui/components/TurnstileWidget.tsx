import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { readTheme, subscribeTheme, type Theme } from '../theme.ts';

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '').trim();
export const isTurnstileEnabled = SITE_KEY.length > 0;

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const LOAD_ERROR_MESSAGE = 'No se pudo cargar la verificación de seguridad. Revisá tu conexión o desactivá bloqueadores e intentá de nuevo.';

interface TurnstileApi {
  render(container: HTMLElement, options: {
    sitekey: string;
    theme: Theme;
    language: string;
    size: 'flexible';
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
  }): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;

/**
 * Carga el script una sola vez por pestaña. Si un adblocker lo bloquea, la
 * promesa rechaza y el widget muestra un mensaje sin romper el formulario.
 */
function ensureTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Turnstile no disponible'));
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile-script]');
  if (existing?.dataset.turnstileState === 'error') {
    return Promise.reject(new Error('Turnstile bloqueado'));
  }

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = existing ?? document.createElement('script');
    const cleanup = () => {
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
    const onLoad = () => {
      cleanup();
      if (!window.turnstile) {
        scriptPromise = null;
        reject(new Error('Turnstile no inicializó'));
        return;
      }
      script.dataset.turnstileState = 'ready';
      resolve();
    };
    const onError = () => {
      cleanup();
      script.dataset.turnstileState = 'error';
      scriptPromise = null;
      reject(new Error('Turnstile bloqueado'));
    };

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    if (!existing) {
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.referrerPolicy = 'no-referrer';
      script.dataset.turnstileScript = 'true';
      document.head.appendChild(script);
    }
  });

  return scriptPromise;
}

function useActiveTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => 'dark');
}

export interface TurnstileWidgetProps {
  onTokenChange: (token: string | null) => void;
  /** Incrementar después de cada intento de envío para renovar el token. */
  resetTrigger?: number;
  className?: string;
}

function TurnstileWidgetEnabled({ onTokenChange, resetTrigger = 0, className = '' }: TurnstileWidgetProps) {
  const theme = useActiveTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const lastResetRef = useRef(resetTrigger);
  const [scriptReady, setScriptReady] = useState(false);
  const [scriptError, setScriptError] = useState(false);
  const [widgetId, setWidgetId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    ensureTurnstileScript()
      .then(() => { if (active) setScriptReady(true); })
      .catch(() => { if (active) { setScriptError(true); onTokenChange(null); } });
    return () => { active = false; };
  }, [onTokenChange]);

  useEffect(() => {
    if (!scriptReady || !containerRef.current || !window.turnstile) return;

    const id = window.turnstile.render(containerRef.current, {
      sitekey: SITE_KEY,
      theme,
      language: 'es',
      size: 'flexible',
      callback: (token) => onTokenChange(token),
      'expired-callback': () => onTokenChange(null),
      'error-callback': () => onTokenChange(null),
    });
    setWidgetId(id);

    return () => {
      onTokenChange(null);
      window.turnstile?.remove(id);
      setWidgetId(null);
    };
  }, [scriptReady, theme, onTokenChange]);

  useEffect(() => {
    if (lastResetRef.current === resetTrigger) return;
    lastResetRef.current = resetTrigger;
    if (!widgetId || !window.turnstile) return;
    window.turnstile.reset(widgetId);
    onTokenChange(null);
  }, [resetTrigger, widgetId, onTokenChange]);

  if (scriptError) {
    return <p role="alert" className="rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{LOAD_ERROR_MESSAGE}</p>;
  }

  return (
    <div role="group" aria-label="Verificación de seguridad" className={className}>
      <div ref={containerRef} className="min-h-[65px] w-full" />
    </div>
  );
}

/** Widget opcional: sin VITE_TURNSTILE_SITE_KEY no renderiza ni carga scripts. */
export function TurnstileWidget(props: TurnstileWidgetProps) {
  if (!isTurnstileEnabled) return null;
  return <TurnstileWidgetEnabled {...props} />;
}
