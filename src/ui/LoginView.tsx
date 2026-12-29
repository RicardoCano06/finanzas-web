import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CheckCircle2, KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { Button } from './components/Button.tsx';
import { LogoImage } from './components/LogoImage.tsx';
import { TextField } from './components/Inputs.tsx';
import { PasswordField } from './components/PasswordField.tsx';
import { TurnstileWidget, isTurnstileEnabled } from './components/TurnstileWidget.tsx';
import type { AuthAdapter } from './ports.ts';

type Mode = 'signin' | 'signup';

const CAPTCHA_REQUIRED_MESSAGE = 'Completá la verificación de seguridad antes de continuar.';

function formatInviteInput(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24).replace(/-+/g, '-');
  if (clean.includes('-')) return clean;
  return clean.length > 4 ? clean.slice(0, 4) + '-' + clean.slice(4) : clean;
}

/** Acceso (email + contrasena) y alta solo con invitacion. Sin PII en URLs. */
export function LoginView({ auth, recoveryLinkError = null, onDismissRecoveryError }: {
  auth: AuthAdapter;
  recoveryLinkError?: string | null;
  onDismissRecoveryError?: () => void;
}) {
  const [mode, setMode] = useState<Mode>('signin');
  const consentId = useId();
  const signinTabRef = useRef<HTMLButtonElement>(null);
  const signupTabRef = useRef<HTMLButtonElement>(null);

  // ingreso
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // alta
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [consent, setConsent] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // recuperación
  const [recoveryOpen, setRecoveryOpen] = useState(Boolean(recoveryLinkError));
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(recoveryLinkError);
  const [recoveryFieldError, setRecoveryFieldError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);
  const [recoveryCooldown, setRecoveryCooldown] = useState(0);

  // Turnstile: token de un solo uso y trigger para resetear el widget.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const onCaptchaToken = useCallback((token: string | null) => {
    setCaptchaToken(token);
    if (token) {
      setError((current) => current === CAPTCHA_REQUIRED_MESSAGE ? null : current);
      setRecoveryError((current) => current === CAPTCHA_REQUIRED_MESSAGE ? null : current);
    }
  }, []);
  const resetCaptcha = useCallback(() => {
    setCaptchaToken(null);
    setCaptchaReset((value) => value + 1);
  }, []);
  function consumeCaptcha(): string | null {
    const token = captchaToken;
    setCaptchaToken(null);
    setCaptchaReset((value) => value + 1);
    return token;
  }


  useEffect(() => {
    if (!recoveryLinkError) return;
    setMode('signin');
    setRecoveryOpen(true);
    setRecoveryError(recoveryLinkError);
    resetCaptcha();
  }, [recoveryLinkError, resetCaptcha]);

  useEffect(() => {
    if (recoveryCooldown <= 0) return;
    const timer = window.setTimeout(() => setRecoveryCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [recoveryCooldown]);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
    resetCaptcha();
  }

  function openRecovery() {
    setMode('signin');
    setError(null);
    setNotice(null);
    setRecoveryOpen(true);
    setRecoveryEmail(email);
    setRecoveryError(recoveryLinkError);
    setRecoveryFieldError(null);
    setRecoveryNotice(null);
    setRecoveryCooldown(0);
    resetCaptcha();
  }

  function closeRecovery() {
    setRecoveryOpen(false);
    setRecoveryError(null);
    setRecoveryFieldError(null);
    setRecoveryNotice(null);
    setRecoveryCooldown(0);
    resetCaptcha();
    onDismissRecoveryError?.();
  }

  async function onRecoverySubmit(event: FormEvent) {
    event.preventDefault();
    if (recoverySubmitting || recoveryCooldown > 0) return;

    const captcha = isTurnstileEnabled ? consumeCaptcha() : null;
    setRecoveryError(null);
    setRecoveryNotice(null);
    setRecoveryFieldError(null);

    if (isTurnstileEnabled && !captcha) {
      setRecoveryError(CAPTCHA_REQUIRED_MESSAGE);
      return;
    }

    const cleanEmail = recoveryEmail.trim();
    if (!/^[^s@]+@[^s@]+.[^s@]+$/.test(cleanEmail)) {
      setRecoveryFieldError('Ingresá un correo electrónico válido.');
      document.getElementById('recovery-email')?.focus();
      return;
    }

    setRecoveryFieldError(null);
    setRecoverySubmitting(true);
    try {
      await auth.requestPasswordReset(cleanEmail, captcha ?? undefined);
      setRecoveryError(null);
      setRecoveryNotice('Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña. Revisá tu bandeja de entrada o correo no deseado.');
      setRecoveryCooldown(60);
      onDismissRecoveryError?.();
    } catch (e) {
      setRecoveryError(e instanceof Error ? e.message : 'No se pudo enviar el enlace. Intentá de nuevo.');
    } finally {
      setRecoverySubmitting(false);
    }
  }

  function onTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: Mode = mode === 'signin' ? 'signup' : 'signin';
    switchMode(next);
    const target = next === 'signin' ? signinTabRef : signupTabRef;
    window.requestAnimationFrame(() => target.current?.focus());
  }

  async function onSignIn(e: FormEvent) {
    e.preventDefault();
    if (busy) return;

    const captcha = isTurnstileEnabled ? consumeCaptcha() : null;
    setError(null);
    if (isTurnstileEnabled && !captcha) {
      setError(CAPTCHA_REQUIRED_MESSAGE);
      return;
    }

    setBusy(true);
    try {
      const res = await auth.signInWithPassword(email, password, captcha ?? undefined);
      if (!res.ok) setError(res.error ?? 'No se pudo iniciar sesión.');
    } catch {
      setError('No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  }

  async function onSignUp(e: FormEvent) {
    e.preventDefault();
    if (busy) return;

    const captcha = isTurnstileEnabled ? consumeCaptcha() : null;
    setError(null);
    setNotice(null);

    if (isTurnstileEnabled && !captcha) {
      setError(CAPTCHA_REQUIRED_MESSAGE);
      return;
    }
    if (newPassword !== confirmPassword) { setError('Las contraseñas no coinciden.'); return; }
    if (!consent) { setError('Tenés que autorizar el tratamiento de tus datos para crear la cuenta.'); return; }
    setBusy(true);
    try {
      const res = await auth.signUpWithInvite({ email: newEmail, password: newPassword, inviteCode, displayName, captchaToken: captcha ?? undefined });
      if (!res.ok) { setError(res.error ?? 'No se pudo crear la cuenta.'); return; }
      if (res.needsConfirmation) {
        setNotice('Cuenta creada. Revisá tu correo y confirmá el enlace para ingresar.');
        setMode('signin');
        setEmail(newEmail);
        setPassword('');
      } else {
        setNotice('Cuenta creada. Preparando tu espacio…');
      }
    } catch {
      setError('No se pudo crear la cuenta.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <header className="enter flex flex-col items-center gap-3 text-center">
        <LogoImage size={56} alt="weno vank" className="size-14 rounded-lg border border-[var(--border-hairline)] object-cover" />
        <div>
          <h1 className="text-2xl font-bold" translate="no">weno vank</h1>
          <p className="text-[var(--ink-secondary)]">Tus finanzas, billeteras y metas en <span className="num">₲</span>.</p>
        </div>
      </header>

      <div className="card enter-1 flex flex-col gap-4 p-5 sm:p-6">
      {!recoveryOpen ? (
        <div role="tablist" aria-label="Acceso" className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
          <button ref={signinTabRef} type="button" role="tab" aria-selected={mode === 'signin'} aria-controls="panel-signin" id="tab-signin"
            tabIndex={mode === 'signin' ? 0 : -1} onKeyDown={onTabKeyDown}
            onClick={() => switchMode('signin')}
            className={'touch flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ' + (mode === 'signin' ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]')}>
            <LogIn size={17} aria-hidden="true" /> Ingresar
          </button>
          <button ref={signupTabRef} type="button" role="tab" aria-selected={mode === 'signup'} aria-controls="panel-signup" id="tab-signup"
            tabIndex={mode === 'signup' ? 0 : -1} onKeyDown={onTabKeyDown}
            onClick={() => switchMode('signup')}
            className={'touch flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ' + (mode === 'signup' ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]')}>
            <UserPlus size={17} aria-hidden="true" /> Con invitación
          </button>
        </div>
      ) : null}

      {!recoveryOpen && error ? <p role="alert" className="badge badge-negative rounded-xl px-3 py-2" style={{ whiteSpace: 'normal' }}>{error}</p> : null}
      {!recoveryOpen && notice ? <p role="status" className="flex items-start gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3 text-sm text-[var(--ink-primary)]"><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[var(--semantic-positive)]" aria-hidden="true" /> <span>{notice}</span></p> : null}

      {recoveryOpen ? (
        <form id="panel-recovery" noValidate onSubmit={(event) => void onRecoverySubmit(event)} aria-labelledby="recovery-title" className="flex flex-col gap-4">
          <div>
            <h2 id="recovery-title" className="text-xl font-semibold">Recuperar contraseña</h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">Ingresá tu correo y te enviaremos un enlace para crear una nueva contraseña.</p>
          </div>

          {recoveryError ? <p role="alert" className="rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{recoveryError}</p> : null}

          <TextField
            id="recovery-email"
            label="Correo electrónico"
            type="email"
            name="recovery_email"
            value={recoveryEmail}
            onChange={(value) => { setRecoveryEmail(value); setRecoveryFieldError(null); setRecoveryNotice(null); }}
            autoComplete="email"
            inputMode="email"
            required
            autoFocus
            error={recoveryFieldError ?? undefined}
          />

          {isTurnstileEnabled ? <TurnstileWidget onTokenChange={onCaptchaToken} resetTrigger={captchaReset} /> : null}

          <Button type="submit" variant="primary" size="lg" disabled={recoverySubmitting || recoveryCooldown > 0}>
            {recoverySubmitting ? 'Enviando…' : recoveryCooldown > 0 ? 'Esperá ' + recoveryCooldown + ' s' : 'Enviar enlace de recuperación'}
          </Button>

          {recoveryNotice ? <p role="status" className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3 text-sm text-[var(--ink-primary)]">{recoveryNotice}</p> : null}

          <Button type="button" variant="ghost" size="lg" onClick={closeRecovery}>Volver a ingresar</Button>
        </form>
      ) : mode === 'signin' ? (
        <form id="panel-signin" role="tabpanel" aria-labelledby="tab-signin" onSubmit={onSignIn} noValidate className="flex flex-col gap-4">
          <h2 className="sr-only">Iniciar sesión</h2>
          <TextField label="Correo" type="email" name="email" value={email} onChange={setEmail} autoComplete="username" inputMode="email" required autoFocus />
          <PasswordField label="Contraseña" name="password" value={password} onChange={setPassword} autoComplete="current-password" required />
          <button
            type="button"
            onClick={openRecovery}
            className="touch min-h-11 self-start text-sm text-[var(--ink-secondary)] underline-offset-4 hover:text-[var(--ink-primary)] hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </button>
          {isTurnstileEnabled ? <TurnstileWidget onTokenChange={onCaptchaToken} resetTrigger={captchaReset} /> : null}
          <Button type="submit" variant="primary" size="lg" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</Button>
          <p className="text-center text-xs text-[var(--ink-muted)]">No hay registro público: para crear una cuenta necesitás una invitación de un administrador.</p>
        </form>
      ) : (
        <form id="panel-signup" role="tabpanel" aria-labelledby="tab-signup" onSubmit={onSignUp} noValidate className="flex flex-col gap-4">
          <h2 className="sr-only">Crear cuenta con invitación</h2>
          <div className="flex items-start gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--ink-secondary)]">
            <KeyRound size={16} className="mt-0.5 shrink-0 text-[var(--ink-secondary)]" aria-hidden="true" />
            <p>La invitación es de un solo uso. Si no tenés una, pedísela al administrador de tu espacio.</p>
          </div>
          <TextField label="Código de invitación" name="invite_code" spellCheck={false} value={inviteCode} onChange={(v) => setInviteCode(formatInviteInput(v))}
            placeholder="ABCD-2345" autoComplete="one-time-code" inputMode="text" maxLength={24} required autoFocus
            hint="Formato XXXX-XXXX o código válido de 6 a 24 caracteres." />
          <TextField label="Alias o apodo (opcional)" name="display_name" value={displayName} onChange={setDisplayName} autoComplete="nickname" maxLength={60} placeholder="Ej: Ale (si lo dejás vacío se usa 'Usuario')" hint="Solo se muestra dentro de tu propia sesión; no pedimos tu nombre real." />
          <TextField label="Correo" type="email" name="email" value={newEmail} onChange={setNewEmail} autoComplete="email" inputMode="email" required />
          <PasswordField label="Contraseña" name="new_password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" required hint="Mínimo 6 caracteres." />
          <PasswordField label="Confirmar contraseña" name="confirm_password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" required />
          <label htmlFor={consentId} className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--ink-secondary)]">
            <input id={consentId} type="checkbox" name="consent" autoComplete="off" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--ink-primary)]" />
            <span>Autorizo el tratamiento de mis datos personales para crear mi cuenta y guardar mis comprobantes (Ley 6534/20).</span>
          </label>
          {isTurnstileEnabled ? <TurnstileWidget onTokenChange={onCaptchaToken} resetTrigger={captchaReset} /> : null}
          <Button type="submit" variant="primary" size="lg" disabled={busy}>{busy ? 'Creando cuenta…' : 'Crear cuenta'}</Button>
        </form>
      )}
      </div>

      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-[var(--ink-muted)]">
        <ShieldCheck size={14} aria-hidden="true" /> Nunca ponemos datos personales en la URL.
      </p>
    </main>
  );
}
