import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, FileText, Image as ImageIcon, Inbox, Loader2, Paperclip, Pencil, Receipt, Search, Trash2, Upload } from 'lucide-react';
import { useFinance } from './FinanceContext.tsx';
import { Button } from './components/Button.tsx';
import { Card } from './components/Card.tsx';
import { KpiCard } from './components/KpiCard.tsx';
import { Money } from './components/Money.tsx';
import { SelectField, TextField } from './components/Inputs.tsx';
import { UploadDocumentModal } from './components/UploadDocumentModal.tsx';
import { DocumentPreviewDialog } from './components/DocumentPreviewDialog.tsx';
import { DocumentMetadataDialog } from './components/DocumentMetadataDialog.tsx';
import { ConfirmDialog } from './components/FormDialog.tsx';
import { computeDocumentTotals, formatDocumentSize } from '../domain/fileValidation.ts';
import { formatMonthYearPY } from '../domain/formatters.ts';
import type { DocumentType, FinancialDocument } from '../domain/types.ts';
import { DOCUMENT_TYPE_OPTIONS, documentTypeLabel, formatDocumentDate } from './documentMeta.ts';
import { readUrlParam, replaceUrlParams } from './urlState.ts';

function docIcon(doc: FinancialDocument) {
  const icon = doc.mime_type === 'application/pdf'
    ? <FileText size={18} aria-hidden="true" />
    : <ImageIcon size={18} aria-hidden="true" />;
  const tone = doc.mime_type === 'application/pdf'
    ? 'bg-[var(--tone-warning-soft)] text-[var(--semantic-warning)]'
    : 'bg-[var(--bg-elevated)] text-[var(--ink-secondary)]';
  return { icon, tone };
}

/** Archivo de comprobantes: resumen del mes, filtros, vista previa y borrado. */
export function DocumentsView({ month, privacy }: { month: string; privacy: boolean }) {
  const { userId, documents } = useFinance();
  const [docs, setDocs] = useState<FinancialDocument[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [filterMonth, setFilterMonth] = useState(month);
  const [filterType, setFilterType] = useState<'all' | DocumentType>(() => {
    const value = readUrlParam('doc_tipo');
    return value && DOCUMENT_TYPE_OPTIONS.some((option) => option.value === value) ? value as DocumentType : 'all';
  });
  const [search, setSearch] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [preview, setPreview] = useState<FinancialDocument | null>(null);
  const [editing, setEditing] = useState<FinancialDocument | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinancialDocument | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => { setFilterMonth(month); }, [month]);

  useEffect(() => {
    replaceUrlParams({ doc_tipo: filterType === 'all' ? null : filterType });
  }, [filterType]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await documents.list(userId);
      setDocs(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los comprobantes.');
    } finally {
      setLoading(false);
    }
  }, [documents, userId]);

  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => computeDocumentTotals(docs ?? [], filterMonth), [docs, filterMonth]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (docs ?? []).filter((doc) => {
      if (doc.document_date.slice(0, 7) !== filterMonth) return false;
      if (filterType !== 'all' && doc.doc_type !== filterType) return false;
      if (!term) return true;
      return [doc.title, doc.issuer_name ?? '', doc.file_name, doc.notes ?? '']
        .some((value) => value.toLowerCase().includes(term));
    });
  }, [docs, filterMonth, filterType, search]);

  async function removeDoc() {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    setDeleteBusy(true);
    setDeleteError(null);
    setError(null);
    try {
      await documents.remove(userId, deleteTarget);
      setNotice('Comprobante borrado.');
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'No se pudo borrar el comprobante.');
    } finally {
      setDeletingId(null);
      setDeleteBusy(false);
    }
  }

  function metadataSaved(updated: FinancialDocument) {
    setDocs((current) => current ? current.map((doc) => doc.id === updated.id ? updated : doc) : [updated]);
    setNotice('Datos del comprobante actualizados.');
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Comprobantes</h1>
          <p className="text-sm text-[var(--ink-secondary)]">Comprobantes privados: facturas, recibos y liquidaciones. Solo vos podés verlos.</p>
        </div>
        <Button variant="primary" onClick={() => setUploadOpen(true)}><Upload size={17} aria-hidden="true" /> Subir comprobante</Button>
      </header>

      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Comprobantes" icon={<Receipt size={14} aria-hidden="true" />}>
          <p className="num text-[22px] font-semibold leading-none tracking-tight sm:text-[26px]">{totals.count}</p>
          <p className="truncate text-xs text-[var(--ink-secondary)]">{formatMonthYearPY(filterMonth)}</p>
        </KpiCard>
        <KpiCard label="Total documentado" icon={<Paperclip size={14} aria-hidden="true" />}>
          <Money amount={totals.total} masked={privacy} animated className="text-[22px] font-semibold leading-none tracking-tight sm:text-[26px]" />
          <p className="text-xs text-[var(--ink-secondary)]">Suma de totales</p>
        </KpiCard>
        <KpiCard label="IVA 10" icon={<Search size={14} aria-hidden="true" />}>
          <Money amount={totals.iva_10} masked={privacy} animated className="text-[22px] font-semibold leading-none tracking-tight sm:text-[26px]" />
          <p className="text-xs text-[var(--ink-secondary)]">Crédito fiscal 10 %</p>
        </KpiCard>
        <KpiCard label="IVA 5" icon={<Search size={14} aria-hidden="true" />}>
          <Money amount={totals.iva_5} masked={privacy} animated className="text-[22px] font-semibold leading-none tracking-tight sm:text-[26px]" />
          <p className="text-xs text-[var(--ink-secondary)]">Crédito fiscal 5 %</p>
        </KpiCard>
      </div>

      <Card as="search" ariaLabel="Filtros de comprobantes">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TextField label="Buscar" type="search" value={search} onChange={setSearch} placeholder="Título, comercio o archivo…" />
          <TextField label="Mes" type="month" value={filterMonth} onChange={setFilterMonth} hint={formatMonthYearPY(filterMonth)} />
          <SelectField label="Tipo" value={filterType} onChange={(v) => setFilterType(v as 'all' | DocumentType)}
            options={[{ value: 'all', label: 'Todos' }, ...DOCUMENT_TYPE_OPTIONS]} />
          <div className="flex items-end">
            <Button variant="secondary" className="w-full" onClick={() => { setFilterMonth(month); setFilterType('all'); setSearch(''); }}>Limpiar filtros</Button>
          </div>
        </div>
      </Card>

      {notice ? <p role="status" className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-3 text-sm text-[var(--semantic-positive)]">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]">{error}</p> : null}

      <section aria-label="Lista de comprobantes" className="flex flex-col gap-2">
        {loading && !docs ? <p className="flex items-center gap-2 p-4 text-[var(--ink-secondary)]"><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Cargando comprobantes…</p> : null}

        {!loading && filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
            <Inbox size={30} className="text-[var(--ink-secondary)]" aria-hidden="true" />
            <p className="font-medium">No hay comprobantes con estos filtros.</p>
            <p className="max-w-sm text-sm text-[var(--ink-secondary)]">Subí una factura, recibo o liquidación. Se guarda en tu archivo privado de comprobantes y podés vincularla a un movimiento.</p>
            <Button variant="primary" className="mt-1" onClick={() => setUploadOpen(true)}><Upload size={17} aria-hidden="true" /> Subir el primero</Button>
          </div>
        ) : null}

        <ul>
          {filtered.map((doc) => (
            <li key={doc.id} className="flex flex-col gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-[var(--bg-elevated)]/50 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className={'grid size-10 shrink-0 place-items-center rounded-lg ' + docIcon(doc).tone}>{docIcon(doc).icon}</span>
                <div className="min-w-0">
                  <p className="truncate font-medium" title={doc.title}>{doc.title}</p>
                  <p className="truncate text-xs text-[var(--ink-secondary)]">
                    {documentTypeLabel(doc.doc_type)} · {formatDocumentDate(doc.document_date)} · {formatDocumentSize(doc.file_size_bytes)}
                  </p>
                  {doc.issuer_name || doc.issuer_ruc ? (
                    <p className="truncate text-xs text-[var(--ink-muted)]">{[doc.issuer_name, doc.issuer_ruc].filter(Boolean).join(' · ')}</p>
                  ) : null}
                  {doc.transaction_id ? <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]"><Paperclip size={11} aria-hidden="true" /> Vinculado a movimiento</span> : null}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
                <Money amount={doc.total_amount ?? 0} masked={privacy || doc.total_amount === null} className="font-semibold" />
                <div className="flex flex-wrap justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setPreview(doc)} aria-label={'Ver ' + doc.title} title="Ver comprobante"><Eye size={17} aria-hidden="true" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(doc)} aria-label={'Editar datos de ' + doc.title} title="Editar datos">
                    <Pencil size={17} aria-hidden="true" /><span className="hidden sm:inline">Editar datos</span>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => { setDeleteError(null); setDeleteTarget(doc); }} disabled={deletingId === doc.id} aria-label={'Borrar ' + doc.title} title="Borrar comprobante" className="text-[var(--semantic-negative)]">
                    {deletingId === doc.id ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Trash2 size={17} aria-hidden="true" />}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <UploadDocumentModal open={uploadOpen} onClose={() => setUploadOpen(false)} onUploaded={() => { setNotice('Comprobante subido.'); void load(); }} />
      {preview ? <DocumentPreviewDialog doc={preview} documents={documents} onClose={() => setPreview(null)} onEdit={() => { const doc = preview; setPreview(null); setEditing(doc); }} /> : null}
      {editing ? <DocumentMetadataDialog doc={editing} onClose={() => setEditing(null)} onSaved={metadataSaved} /> : null}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Eliminar comprobante"
        confirmLabel="Eliminar"
        onClose={() => { if (!deleteBusy) setDeleteTarget(null); }}
        onConfirm={() => void removeDoc()}
        busy={deleteBusy}
        error={deleteError}
        message={deleteTarget ? (
          <div className="flex flex-col gap-2">
            <p>Se va a borrar <strong className="text-[var(--ink-primary)]">{deleteTarget.title}</strong> de tu archivo privado.</p>
            <p>El PDF o la imagen se elimina y no se puede recuperar.</p>
          </div>
        ) : null}
      />
    </div>
  );
}
