/**
 * Decide si un atajo global de teclado debe ignorarse.
 * Se ignora al escribir, al componer texto (IME), al usar Ctrl/Cmd y
 * mientras haya un <dialog> modal abierto.
 */
export function isShortcutBlocked(
  event: Pick<KeyboardEvent, 'target' | 'metaKey' | 'ctrlKey' | 'isComposing'>,
  doc: Document = document,
): boolean {
  if (event.metaKey || event.ctrlKey || event.isComposing) return true;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (target && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))) return true;
  return Boolean(doc.querySelector('dialog[open]'));
}
