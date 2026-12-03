import { useId } from 'react';
import { evaluatePygExpression } from '../../domain/currency.ts';
import { formatPyg } from '../../domain/currency.ts';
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
}

export function TextField({ label, value, onChange, type = 'text', name, id, hint, error, placeholder, autoComplete, inputMode, required, autoFocus, disabled, maxLength, min, max, step, enterKeyHint }: TextFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const descId = hint ? `${fieldId}-hint` : undefined;
  const errId = error ? `${fieldId}-error` : undefined;
  const describedBy = [descId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--ink-muted)]">{label}{required ? <span aria-hidden="true" className="text-[var(--coral)]"> *</span> : null}</label>
      <input
        id={fieldId}
        name={name ?? fieldId}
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
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn('touch min-h-[48px] w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-[var(--ink)] placeholder:text-[var(--ink-subtle)]', error ? 'border-[var(--coral)]' : 'border-[var(--border)]', disabled ? 'opacity-60' : '')}
      />
      {hint ? <p id={descId} className="text-xs text-[var(--ink-subtle)]">{hint}</p> : null}
      {error ? <p id={errId} role="alert" className="text-xs font-medium text-[var(--coral)]">{error}</p> : null}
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
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--ink-muted)]">{label}</label>
      <select id={fieldId} name={name ?? fieldId} value={value} onChange={(e) => onChange(e.target.value)} required={required} disabled={disabled}
        className="touch min-h-[48px] w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--ink)]">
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
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-[var(--ink-muted)]">{label}</label>
      <input
        id={fieldId}
        name={name ?? fieldId}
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
        aria-describedby={descId}
        className={cn('touch num min-h-[52px] w-full rounded-lg border bg-[var(--bg)] px-3 py-2 text-lg text-[var(--ink)] placeholder:text-[var(--ink-subtle)]', error ? 'border-[var(--coral)]' : 'border-[var(--border)]')}
      />
      <p id={descId} className="num text-xs" aria-live="polite">
        {raw.trim() === '' ? (hint ?? 'Podés usar + − * / y puntos de miles.') : evaluated === null ? <span className="text-[var(--coral)]">Expresión inválida</span> : <span className="text-[var(--emerald)]">= {formatPyg(evaluated)}{isExpression ? '' : ''}</span>}
      </p>
      {error ? <p role="alert" className="text-xs font-medium text-[var(--coral)]">{error}</p> : null}
    </div>
  );
}
