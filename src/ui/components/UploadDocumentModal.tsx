import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { FileText, Image as ImageIcon, Loader2, UploadCloud, X } from 'lucide-react';
import { useFinance } from '../FinanceContext.tsx';
import { Button } from './Button.tsx';
import { ConfirmDialog } from './FormDialog.tsx';
import { useModalFit } from './useModalFit.ts';
import { MoneyInput, SelectField, TextField } from './Inputs.tsx';
import { evaluatePygExpression } from '../../domain/currency.ts';
import { formatDatePY, formatGuarani, todayAsuncionIso } from '../../domain/formatters.ts';
import { MAX_DOCUMENT_BYTES, formatDocumentSize, inspectFileSignature, isAllowedDocumentSize } from '../../domain/fileValidation.ts';
import type { DocumentType, FinancialDocument, TransactionType } from '../../domain/types.ts';
import type { NewFinancialDocumentInput } from '../../domain/schemas.ts';
import { DOCUMENT_TYPE_OPTIONS } from '../documentMeta.ts';

const TX_LABEL: Record<TransactionType, string> = {
  income: 'Ingreso',
  expense: 'Gasto',
  transfer: 'Transferencia',
  savings_contribution: 'Aporte',
  receivable_outflow: 'Préstamo',
  receivable_repayment: 'Reembolso',
};

function optionalPyg(raw: string): number | null | undefined {
  if (!raw.trim()) return null;
  const value = evaluatePygExpression(raw);
  if (value === null || !Number.isFinite(value) || value < 0) return undefined;
  return Math.trunc(value);
}

function titleFromFile(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 100);
}

export function UploadDocumentModal({ open, onClose, onUploaded }: {
  open: boolean; onClose: () => void; onUploaded: (doc: FinancialDocument) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useModalFit(open);
  const fileId = useId();
  const { snapshot, userId, documents } = useFinance();

  const [docType, setDocType] = useState<DocumentType>('receipt');
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [ruc, setRuc] = useState('');
  const [documentDate, setDocumentDate] = useState(todayAsuncionIso);
  const [totalRaw, setTotalRaw] = useState('');
  const [iva10Raw, setIva10Raw] = useState('');
  const [iva5Raw, setIva5Raw] = useState('');
  const [notes, setNotes] = useState('');
  const [transactionId, setTransactionId] = useState('');

  const [file, setFile] = useState<File | null>(null);
  const [detected, setDetected] = useState<{ mime_type: string; extension: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setDocType('receipt');
    setTitle('');
    setIssuer('');
    setRuc('');
    setDocumentDate(todayAsuncionIso());
    setTotalRaw('');
    setIva10Raw('');
    setIva5Raw('');
    setNotes('');
    setTransactionId('');
    setFile(null);
    setDetected(null);
    setFileError(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  }, [open]);

  const transactionOptions = useMemo(() => {
    const recent = [...snapshot.transactions]
      .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on))
      .slice(0, 60);
    return [
      { value: '', label: 'Sin vincular' },
      ...recent.map((t) => ({
        value: t.id,
        label: TX_LABEL[t.type] + ' · ' + formatDatePY(t.occurred_on) + ' · ' + formatGuarani(t.amount),
      })),
    ];
  }, [snapshot.transactions]);

  async function acceptFile(next: File | null | undefined) {
    setFileError(null);
    setError(null);
    if (!next) { setFile(null); setDetected(null); return; }
    if (!isAllowedDocumentSize(next.size)) {
      setFile(null); setDetected(null);
      setFileError('El archivo debe pesar entre 1 byte y 5 MB.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    const head = new Uint8Array(await next.slice(0, 16).arrayBuffer());
    const signature = inspectFileSignature(head);
    if (!signature) {
      setFile(null); setDetected(null);
      setFileError('Formato no válido. Subí un PDF o una imagen JPG, PNG o WebP.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setFile(next);
    setDetected(signature);
    if (!title.trim()) setTitle(titleFromFile(next.name));
  }

  // Descarte con datos sin guardar: confirmación antes de perder el formulario.
  const dirty = Boolean(file || title.trim() || issuer.trim() || ruc.trim() || totalRaw.trim() || iva10Raw.trim() || iva5Raw.trim() || notes.trim());
  function requestClose() {
    if (dirty && !busy) { setConfirmDiscard(true); return; }
    onClose();
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    void acceptFile(e.dataTransfer.files?.[0]);
  }

  function focusField(name: string) {
    dialogRef.current?.querySelector<HTMLElement>('[name="' + name + '"]')?.focus();
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFileError(null);
    if (!file) {
      setFileError('Elegí un archivo PDF, JPG, PNG o WebP.');
      inputRef.current?.focus();
      return;
    }
    if (!title.trim()) { setError('Escribí un título para reconocer el comprobante.'); focusField('title'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) { setError('Elegí una fecha válida.'); focusField('document_date'); return; }
    if (ruc.trim() && !/^[0-9]{5,10}-[0-9]$/.test(ruc.trim())) { setError('El RUC debe tener el formato 1234567-8.'); focusField('issuer_ruc'); return; }

    const total = optionalPyg(totalRaw);
    const iva10 = optionalPyg(iva10Raw);
    const iva5 = optionalPyg(iva5Raw);
    if (total === undefined || iva10 === undefined || iva5 === undefined) { setError('Revisá los montos: deben ser números enteros mayores o iguales a cero.'); focusField('total_amount'); return; }

    const input: NewFinancialDocumentInput = {
      doc_type: docType,
      title: title.trim(),
      issuer_name: issuer.trim() || null,
      issuer_ruc: ruc.trim() || null,
      document_date: documentDate,
      total_amount: total,
      iva_10_amount: iva10,
      iva_5_amount: iva5,
      notes: notes.trim() || null,
      transaction_id: transactionId || null,
    };

    setBusy(true);
    try {
      const doc = await documents.upload(userId, file, input);
      onUploaded(doc);
      onClose();
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'No se pudo subir el comprobante.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} onClose={onClose} onCancel={(e) => { if (dirty && !busy) { e.preventDefault(); setConfirmDiscard(true); } }} aria-labelledby="upload-doc-title" className="m-auto w-[calc(100%-16px)] max-w-2xl">
      <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--border-hairline)] p-4">
          <div>
            <h2 id="upload-doc-title" className="text-lg font-semibold">Subir comprobante</h2>
            <p className="text-xs text-[var(--ink-secondary)]">PDF, JPG, PNG o WebP · hasta 5 MB · revisamos el formato del archivo.</p>
          </div>
          <button type="button" onClick={requestClose} aria-label="Cerrar" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"><X size={22} aria-hidden="true" /></button>
        </header>

        <div data-modal-body className="min-h-0 flex-1 overflow-y-auto p-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={'mb-4 rounded-lg border-2 border-dashed p-5 text-center transition-colors ' + (dragging ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)]' : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]')}
          >
            <label htmlFor={fileId} className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-transparent p-1 focus-within:border-[var(--border-strong)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)] focus-within:ring-offset-2 focus-within:ring-offset-[var(--bg-canvas)]">
              <input
                ref={inputRef}
                id={fileId}
                name="document_file"
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-describedby={fileError ? 'upload-file-error' : undefined}
                aria-invalid={fileError ? true : undefined}
                onChange={(e) => void acceptFile(e.target.files?.[0])}
              />
              {detected ? (
                detected.mime_type === 'application/pdf' ? <FileText size={30} className="text-[var(--ink-secondary)]" aria-hidden="true" /> : <ImageIcon size={30} className="text-[var(--ink-secondary)]" aria-hidden="true" />
              ) : (
                <UploadCloud size={30} className="text-[var(--ink-secondary)]" aria-hidden="true" />
              )}
              <span className="text-sm font-medium">{file ? file.name : 'Arrastra un archivo o toca para elegirlo'}</span>
              <span className="text-xs text-[var(--ink-secondary)]">
                {file && detected ? formatDocumentSize(file.size) + ' · ' + (detected.mime_type === 'application/pdf' ? 'PDF' : 'Imagen') : 'Máximo ' + formatDocumentSize(MAX_DOCUMENT_BYTES) + ' · sin ejecutables'}
              </span>
            </label>
            {file ? (
              <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => { setFile(null); setDetected(null); if (inputRef.current) inputRef.current.value = ''; }}>Quitar archivo</Button>
            ) : null}
          </div>
          {fileError ? <p id="upload-file-error" role="alert" className="mb-4 rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{fileError}</p> : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField label="Tipo" name="doc_type" value={docType} onChange={(v) => setDocType(v as DocumentType)} options={DOCUMENT_TYPE_OPTIONS} required />
            <TextField label="Título" name="title" value={title} onChange={setTitle} maxLength={120} required />
            <TextField label="Comercio o empresa (opcional)" name="issuer_name" value={issuer} onChange={setIssuer} maxLength={120} />
            <TextField label="RUC del comercio (opcional)" name="issuer_ruc" spellCheck={false} value={ruc} onChange={setRuc} placeholder="1234567-8" maxLength={12} hint="Formato 1234567-8." />
            <TextField label="Fecha del documento" type="date" name="document_date" value={documentDate} onChange={setDocumentDate} required />
            <SelectField label="Vincular a movimiento (opcional)" name="transaction_id" value={transactionId} onChange={setTransactionId} options={transactionOptions} />
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <MoneyInput label="Total (₲)" name="total_amount" raw={totalRaw} onRawChange={setTotalRaw} hint="Opcional." />
            <MoneyInput label="IVA 10 (₲)" name="iva_10_amount" raw={iva10Raw} onRawChange={setIva10Raw} hint="Opcional." />
            <MoneyInput label="IVA 5 (₲)" name="iva_5_amount" raw={iva5Raw} onRawChange={setIva5Raw} hint="Opcional." />
          </div>

          <div className="mt-3"><TextField label="Notas (opcional)" name="notes" value={notes} onChange={setNotes} maxLength={500} placeholder="Ej. factura de servicios…" /></div>
          {error ? <p role="alert" className="mt-3 rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{error}</p> : null}
        </div>

        <footer className="flex gap-2 border-t border-[var(--border-hairline)] p-4">
          <Button type="button" variant="ghost" onClick={requestClose} className="flex-1">Cancelar</Button>
          <Button type="submit" variant="primary" size="lg" className="flex-1" disabled={busy}>{busy ? <><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Subiendo…</> : 'Subir comprobante'}</Button>
        </footer>
      </form>
      <ConfirmDialog
        open={confirmDiscard}
        title="Descartar comprobante"
        confirmLabel="Descartar"
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); onClose(); }}
        message={<p>Hay datos escritos que se pierden si cerrás ahora.</p>}
      />
    </dialog>
  );
}
