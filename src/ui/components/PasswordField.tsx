import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../cn.ts';

export interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  name?: string;
  id?: string;
  autoComplete?: 'current-password' | 'new-password' | 'one-time-code';
  required?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  maxLength?: number;
  hint?: string;
  error?: string;
}

/**
 * Campo de contraseña con botón "ojito" interno.
 * El botón es type="button" para no interceptar Enter y cumple 44x44 px.
 */
export function PasswordField({
  label, value, onChange, name, id, autoComplete, required, autoFocus, disabled, maxLength, hint, error,
}: PasswordFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const [visible, setVisible] = useState(false);
  const hintId = hint ? fieldId + '-hint' : undefined;
  const errorId = error ? fieldId + '-error' : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--ink-secondary)]">
        {label}{required ? <span aria-hidden="true" className="text-[var(--semantic-negative)]"> *</span> : null}
      </label>
      <div className="relative">
        <input
          id={fieldId}
          name={name ?? fieldId}
          lang="es-PY"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete ?? 'current-password'}
          required={required}
          autoFocus={autoFocus}
          disabled={disabled}
          maxLength={maxLength}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="none"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'touch min-h-[48px] w-full rounded-lg border bg-[var(--bg-elevated)] py-2 pl-3 pr-12 text-[var(--ink-primary)] transition-colors placeholder:text-[var(--ink-secondary)] focus:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40',
            error ? 'border-[var(--semantic-negative)]' : 'border-[var(--border-hairline)]',
            disabled ? 'opacity-60' : '',
          )}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          aria-controls={fieldId}
          title={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          disabled={disabled}
          className="absolute right-0.5 top-1/2 grid min-h-11 min-w-11 -translate-y-1/2 place-items-center rounded-md text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] disabled:opacity-50"
        >
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {hint ? <p id={hintId} className="text-xs text-[var(--ink-muted)]">{hint}</p> : null}
      {error ? <p id={errorId} role="alert" className="text-xs font-medium text-[var(--semantic-negative)]">{error}</p> : null}
    </div>
  );
}
