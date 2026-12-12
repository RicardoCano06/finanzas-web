import { useId } from 'react';
import { evaluatePygExpression } from '../../domain/currency.ts';
import { formatGuarani } from '../../domain/formatters.ts';
import { cn } from '../cn.ts';

export interface TextFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'email' | 'password' | 'number' | 'tel' | 'search' | 'date' | 'month';
  name?: string;
  id?: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
  required?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  step?: number;
  enterKeyHint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
  spellCheck?: boolean;
}

export function TextField({ label, value, onChange, type = 'text', name, id, hint, error, placeholder, autoComplete, inputMode, required, autoFocus, disabled, maxLength, min, max, step, enterKeyHint, spellCheck }: TextFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const descId = hint ? `${fieldId}-hint` : undefined;
  const errId = error ? `${fieldId}-error` : undefined;
  const describedBy = [descId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--ink-secondary)]">{label}{required ? <span aria-hidden="true" className="text-[var(--semantic-negative)]"> *</span> : null}</label>
      <input
        id={fieldId}
        name={name ?? fieldId}
        lang="es-PY"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete ?? 'off'}
        inputMode={inputMode}
        required={required}
        autoFocus={autoFocus}
        disabled={disabled}
        maxLength={maxLength}
        min={min}
        max={max}
        step={step}
        enterKeyHint={enterKeyHint}
        spellCheck={spellCheck ?? (type === 'email' || type === 'password' ? false : undefined)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn('touch min-h-[48px] w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink-primary)] transition-colors placeholder:text-[var(--ink-secondary)] focus:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40', error ? 'border-[var(--semantic-negative)]' : 'border-[var(--border-hairline)]', disabled ? 'opacity-60' : '')}
      />
      {hint ? <p id={descId} className="text-xs text-[var(--ink-muted)]">{hint}</p> : null}
      {error ? <p id={errId} role="alert" className="text-xs font-medium text-[var(--semantic-negative)]">{error}</p> : null}
    </div>
  );
}

export interface SelectFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  name?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
}

export function SelectField({ label, value, onChange, options, name, id, required, disabled }: SelectFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--ink-secondary)]">{label}</label>
      <select id={fieldId} lang="es-PY" name={name ?? fieldId} value={value} onChange={(e) => onChange(e.target.value)} required={required} disabled={disabled}
        className="touch min-h-[48px] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink-primary)] transition-colors focus:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

/** Input numérico con calculadora integrada (+ - * /, puntos de miles) y resultado en vivo. */
export function MoneyInput({ label, raw, onRawChange, hint, error, name, id, autoFocus }: { label: string; raw: string; onRawChange: (v: string) => void; hint?: string; error?: string; name?: string; id?: string; autoFocus?: boolean }) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const evaluated = raw.trim() === '' ? null : evaluatePygExpression(raw);
  const isExpression = /[+\-*/]/.test(raw);
  const descId = `${fieldId}-result`;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [descId, errorId].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--ink-secondary)]">{label}</label>
      <input
        id={fieldId}
        name={name ?? fieldId}
        lang="es-PY"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={raw}
        onChange={(e) => onRawChange(e.target.value)}
        autoFocus={autoFocus}
        placeholder="35.000 + 12.000"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn('touch num min-h-[52px] w-full rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 text-lg text-[var(--ink-primary)] transition-colors placeholder:text-[var(--ink-secondary)] focus:border-[var(--border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40', error ? 'border-[var(--semantic-negative)]' : 'border-[var(--border-hairline)]')}
      />
      <p id={descId} className="num text-xs" aria-live="polite">
        {raw.trim() === '' ? (hint ?? 'Podés usar + − * / y puntos de miles.') : evaluated === null ? <span className="text-[var(--semantic-negative)]">Expresión inválida</span> : <span className="text-[var(--ink-primary)]">= {formatGuarani(evaluated)}{isExpression ? '' : ''}</span>}
      </p>
      {error ? <p id={errorId} role="alert" className="text-xs font-medium text-[var(--semantic-negative)]">{error}</p> : null}
    </div>
  );
}
