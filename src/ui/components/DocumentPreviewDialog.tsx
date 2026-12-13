import { useEffect, useState } from 'react';
import { Download, FileWarning, Loader2, Pencil, X } from 'lucide-react';
import { Button } from './Button.tsx';
import { useModalFit } from './useModalFit.ts';
import { Money } from './Money.tsx';
import { formatDocumentSize } from '../../domain/fileValidation.ts';
import { formatGuarani } from '../../domain/formatters.ts';
import type { FinancialDocument } from '../../domain/types.ts';
import type { DocumentAdapter } from '../ports.ts';
import { documentTypeLabel, formatDocumentDate } from '../documentMeta.ts';

/** Vista previa privada: descarga a blob y revoca la URL al cerrar. */
export function DocumentPreviewDialog({ doc, documents, onClose, onEdit }: {
  doc: FinancialDocument; documents: DocumentAdapter; onClose: () => void; onEdit?: () => void;
}) {
  const dialogRef = useModalFit(true);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [intrinsic, setIntrinsic] = useState({ width: 1200, height: 900 });

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);
    setUrl(null);

    void documents.download(doc)
      .then((blob) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : 'No se pudo abrir el comprobante.');
      })
      .finally(() => { if (alive) setLoading(false); });

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc, documents]);

  const isPdf = doc.mime_type === 'application/pdf';

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="doc-preview-title" className="m-auto w-[calc(100%-16px)] max-w-3xl">
      <header className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] p-4">
        <div className="min-w-0">
          <h2 id="doc-preview-title" className="truncate text-lg font-semibold">{doc.title}</h2>
          <p className="truncate text-xs text-[var(--ink-secondary)]">{documentTypeLabel(doc.doc_type)} · {formatDocumentDate(doc.document_date)} · {formatDocumentSize(doc.file_size_bytes)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onEdit ? (
            <Button variant="ghost" size="sm" onClick={onEdit} aria-label="Editar datos del comprobante">
              <Pencil size={17} aria-hidden="true" /><span className="hidden sm:inline">Editar datos</span>
            </Button>
          ) : null}
          <button type="button" onClick={() => dialogRef.current?.close()} aria-label="Cerrar vista previa" className="touch grid size-11 place-items-center rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"><X size={22} aria-hidden="true" /></button>
        </div>
      </header>

      <div data-modal-body className="min-h-0 flex-1 overflow-y-auto p-4">
        {loading ? <p className="flex min-h-[240px] items-center justify-center gap-2 text-[var(--ink-secondary)]"><Loader2 size={20} className="animate-spin" aria-hidden="true" /> Abriendo comprobante…</p> : null}
        {error ? <p role="alert" className="flex items-start gap-2 rounded-lg border border-[var(--semantic-negative)] bg-[var(--semantic-negative)]/10 p-3 text-sm text-[var(--semantic-negative)]"><FileWarning size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}</p> : null}

        {!loading && !error && url ? (
          isPdf ? (
            <iframe src={url} title={'Comprobante: ' + doc.title} className="h-[62dvh] w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]" />
          ) : (
            <img
              src={url}
              alt={'Comprobante: ' + doc.title}
              width={intrinsic.width}
              height={intrinsic.height}
              onLoad={(event) => {
                const image = event.currentTarget;
                if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                  setIntrinsic({ width: image.naturalWidth, height: image.naturalHeight });
                }
              }}
              className="mx-auto w-auto h-auto max-w-full max-h-[75vh] rounded-lg border border-[var(--border-hairline)] object-contain bg-[var(--bg-canvas)]"
            />
          )
        ) : null}

        <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          {doc.issuer_name ? <div><dt className="text-xs text-[var(--ink-muted)]">Comercio o empresa</dt><dd>{doc.issuer_name}</dd></div> : null}
          {doc.issuer_ruc ? <div><dt className="text-xs text-[var(--ink-muted)]">RUC</dt><dd className="num">{doc.issuer_ruc}</dd></div> : null}
          <div><dt className="text-xs text-[var(--ink-muted)]">Total</dt><dd>{doc.total_amount === null ? 'Sin monto' : <Money amount={doc.total_amount} />}</dd></div>
          <div><dt className="text-xs text-[var(--ink-muted)]">IVA 10 / IVA 5</dt><dd className="num">{[doc.iva_10_amount, doc.iva_5_amount].map((v) => v === null ? '—' : formatGuarani(v)).join(' / ')}</dd></div>
          <div><dt className="text-xs text-[var(--ink-muted)]">Archivo</dt><dd className="truncate" title={doc.file_name}>{doc.file_name}</dd></div>
          <div><dt className="text-xs text-[var(--ink-muted)]">Vínculo</dt><dd>{doc.transaction_id ? 'Vinculado a un movimiento' : 'Sin movimiento vinculado'}</dd></div>
        </dl>
        {doc.notes ? <p className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--ink-secondary)]">{doc.notes}</p> : null}
      </div>

      <footer className="flex justify-end gap-2 border-t border-[var(--border-hairline)] p-4">
        <Button variant="ghost" onClick={() => dialogRef.current?.close()}>Cerrar</Button>
        {url ? (
          <a href={url} download={doc.file_name} className="touch inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[var(--bg-elevated)] px-4 text-sm text-[var(--ink-primary)] hover:border-[var(--border-strong)]">
            <Download size={17} aria-hidden="true" /> Descargar
          </a>
        ) : null}
      </footer>
    </dialog>
  );
}
