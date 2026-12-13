import { useEffect, useId } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button.tsx';
import { useModalFit } from './useModalFit.ts';

export interface FormDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  submitLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  danger?: boolean;
  error?: string | null;
  children: ReactNode;
  size?: 'md' | 'lg';
}

/**
 * Modal nativo con formulario, encabezado fijo y cuerpo desplazable.
 * El navegador aporta foco, Escape, backdrop e inercia del resto de la página.
 */
export function FormDialog({
  open, title, onClose, onSubmit, submitLabel = 'Guardar', cancelLabel = 'Cancelar',
  busy = false, danger = false, error = null, children, size = 'md',
}: FormDialogProps) {
  const titleId = useId();
  const dialogRef = useModalFit(open);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      const firstField = dialog.querySelector<HTMLElement>('input:not([type="hidden"]):not([type="color"]), select, textarea');
      const safeAction = dialog.querySelector<HTMLElement>('footer button');
      (firstField ?? safeAction)?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!error) return;
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    const invalid = dialog.querySelector<HTMLElement>('[aria-invalid="true"]');
    const fallback = dialog.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea');
    (invalid ?? fallback)?.focus();
  }, [error]);

  function close() {
    if (busy) return;
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={() => { if (open) onClose(); }}
      onCancel={(event) => { if (busy) event.preventDefault(); }}
      aria-labelledby={titleId}
      aria-busy={busy || undefined}
      className={'m-auto ' + (size === 'lg' ? 'max-w-2xl' : 'max-w-lg')}
    >
      <form
        noValidate
        onSubmit={onSubmit ? (event) => { event.preventDefault(); if (!busy) onSubmit(event); } : (event) => event.preventDefault()}
        className="flex min-h-0 flex-1 flex-col"
      >
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] p-4">
          <h2 id={titleId} className="min-w-0 text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={close}
            aria-label="Cerrar"
            disabled={busy}
            className="touch grid size-11 shrink-0 place-items-center rounded-md text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-50"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </header>

        <div data-modal-body className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {error ? (
            <p role="alert" className="mb-4 rounded-md border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">
              {error}
            </p>
          ) : null}
          {children}
        </div>

        <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-hairline)] p-4">
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>{cancelLabel}</Button>
          {onSubmit ? (
            <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={busy}>
              {busy ? 'Guardando…' : submitLabel}
            </Button>
          ) : null}
        </footer>
      </form>
    </dialog>
  );
}

export function ConfirmDialog({
  open, title, message, confirmLabel = 'Eliminar', onClose, onConfirm, busy = false, error = null,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
  error?: string | null;
}) {
  return (
    <FormDialog
      open={open}
      title={title}
      onClose={onClose}
      onSubmit={() => onConfirm()}
      submitLabel={confirmLabel}
      busy={busy}
      danger
      error={error}
    >
      <div className="text-sm leading-relaxed text-[var(--ink-secondary)]">{message}</div>
    </FormDialog>
  );
}
