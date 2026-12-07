import { useMemo, useState } from 'react';
import { FormDialog } from './FormDialog.tsx';
import { MoneyInput, SelectField, TextField } from './Inputs.tsx';
import { useFinance } from '../FinanceContext.tsx';
import { evaluatePygExpression } from '../../domain/currency.ts';
import { formatDatePY, formatGuarani } from '../../domain/formatters.ts';
import type { DocumentMetadataUpdateInput } from '../../domain/schemas.ts';
import type { DocumentType, FinancialDocument, TransactionType } from '../../domain/types.ts';
import { DOCUMENT_TYPE_OPTIONS } from '../documentMeta.ts';

const TX_LABEL: Record<TransactionType, string> = {
  income: 'Ingreso',
  expense: 'Gasto',
  transfer: 'Transferencia',
  savings_contribution: 'Aporte',
  receivable_outflow: 'Gasto compartido',
  receivable_repayment: 'Reembolso',
};

function optionalAmount(raw: string): number | null | undefined {
  if (!raw.trim()) return null;
  const value = evaluatePygExpression(raw);
  if (value === null || !Number.isFinite(value) || value < 0) return undefined;
  return Math.trunc(value);
}

/** Corrige metadatos de un comprobante ya subido, sin tocar el archivo. */
export function DocumentMetadataDialog({ doc, onClose, onSaved }: {
  doc: FinancialDocument;
  onClose: () => void;
  onSaved: (doc: FinancialDocument) => void;
}) {
  const { snapshot, userId, documents } = useFinance();
  const [docType, setDocType] = useState<DocumentType>(doc.doc_type);
  const [title, setTitle] = useState(doc.title);
  const [issuer, setIssuer] = useState(doc.issuer_name ?? '');
  const [ruc, setRuc] = useState(doc.issuer_ruc ?? '');
  const [documentDate, setDocumentDate] = useState(doc.document_date);
  const [totalRaw, setTotalRaw] = useState(doc.total_amount === null ? '' : String(doc.total_amount));
  const [iva10Raw, setIva10Raw] = useState(doc.iva_10_amount === null ? '' : String(doc.iva_10_amount));
  const [iva5Raw, setIva5Raw] = useState(doc.iva_5_amount === null ? '' : String(doc.iva_5_amount));
  const [transactionId, setTransactionId] = useState(doc.transaction_id ?? '');
  const [notes, setNotes] = useState(doc.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transactionOptions = useMemo(() => {
    const recent = [...snapshot.transactions]
      .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at))
      .slice(0, 80);
    const linked = doc.transaction_id ? snapshot.transactions.find((tx) => tx.id === doc.transaction_id) : undefined;
    const rows = linked && !recent.some((tx) => tx.id === linked.id) ? [linked, ...recent] : recent;
    return [
      { value: '', label: 'Sin vincular' },
      ...rows.map((tx) => ({
        value: tx.id,
        label: TX_LABEL[tx.type] + ' · ' + formatDatePY(tx.occurred_on) + ' · ' + formatGuarani(tx.amount),
      })),
    ];
  }, [snapshot.transactions, doc.transaction_id]);

  async function submit() {
    if (!title.trim()) { setError('Escribí un título para el comprobante.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) { setError('Elegí una fecha válida.'); return; }
    if (ruc.trim() && !/^[0-9]{5,10}-[0-9]$/.test(ruc.trim())) { setError('El RUC debe tener el formato 1234567-8.'); return; }
    const total = optionalAmount(totalRaw);
    const iva10 = optionalAmount(iva10Raw);
    const iva5 = optionalAmount(iva5Raw);
    if (total === undefined || iva10 === undefined || iva5 === undefined) {
      setError('Revisá los montos: deben ser enteros mayores o iguales a cero, o quedar vacíos.');
      return;
    }
    const input: DocumentMetadataUpdateInput = {
      doc_type: docType,
      title: title.trim(),
      issuer_name: issuer.trim() || null,
      issuer_ruc: ruc.trim() || null,
      document_date: documentDate,
      total_amount: total,
      iva_10_amount: iva10,
      iva_5_amount: iva5,
      transaction_id: transactionId || null,
      notes: notes.trim() || null,
    };
    setBusy(true);
    setError(null);
    try {
      const updated = await documents.updateMetadata(userId, doc.id, input);
      onSaved(updated);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron guardar los datos.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog open title="Editar datos del comprobante" onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} submitLabel="Guardar datos" size="lg">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField label="Tipo" value={docType} onChange={(value) => setDocType(value as DocumentType)} options={DOCUMENT_TYPE_OPTIONS} />
          <TextField label="Fecha" type="date" value={documentDate} onChange={setDocumentDate} required />
        </div>
        <TextField label="Título" value={title} onChange={setTitle} maxLength={120} required autoFocus />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Comercio o empresa" value={issuer} onChange={setIssuer} maxLength={120} />
          <TextField label="RUC" value={ruc} onChange={setRuc} maxLength={12} spellCheck={false} placeholder="1234567-8" hint="Formato 1234567-8. Dejalo vacío si no figura." />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <MoneyInput label="Total (₲)" raw={totalRaw} onRawChange={setTotalRaw} hint="Vacío = sin monto." />
          <MoneyInput label="IVA 10 (₲)" raw={iva10Raw} onRawChange={setIva10Raw} hint="Vacío = sin IVA 10." />
          <MoneyInput label="IVA 5 (₲)" raw={iva5Raw} onRawChange={setIva5Raw} hint="Vacío = sin IVA 5." />
        </div>
        <SelectField label="Movimiento vinculado" value={transactionId} onChange={setTransactionId} options={transactionOptions} />
        <TextField label="Nota" value={notes} onChange={setNotes} maxLength={500} placeholder="Detalle opcional…" />
        <p className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
          El archivo, su huella digital y la fecha de carga no cambian. Solo se corrigen los datos que ves en la ficha.
        </p>
      </div>
    </FormDialog>
  );
}
