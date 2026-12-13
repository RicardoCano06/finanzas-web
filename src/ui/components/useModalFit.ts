import { useEffect, useRef } from 'react';

/**
 * Ajusta la altura del <dialog> a su contenido real: height = min(contenido, 92dvh).
 * Medición explícita (chrome + cuerpo scrollable) con ResizeObserver. Algunos
 * motores no reducen el dialog al contenido cuando este es más corto que el
 * max-height, dejando un vacío bajo el footer; con la altura explícita el
 * footer queda pegado al borde inferior en cualquier navegador.
 */
// Varios modales pueden coexistir (ConfirmDialog sobre el principal): contador.
let openModals = 0;
function lockPageScroll() {
  openModals += 1;
  document.documentElement.classList.add('modal-open');
}
function unlockPageScroll() {
  openModals = Math.max(0, openModals - 1);
  if (openModals === 0) document.documentElement.classList.remove('modal-open');
}

export function useModalFit(open: boolean) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    lockPageScroll();
    const apply = () => {
      if (!dialog.open) return; // sin abrir no hay layout que medir
      if (dialog.scrollTop !== 0) dialog.scrollTop = 0; // el scroll interno lo lleva el cuerpo
      const body = dialog.querySelector<HTMLElement>('[data-modal-body]');
      if (!body) return;
      const bodyCs = getComputedStyle(body);
      let content = body.scrollHeight; // altura del contenido aunque el cuerpo esté flexado
      if (content <= body.clientHeight) {
        // El contenido cabe (el flex puede estar estirándolo): medir por hijos.
        const first = body.firstElementChild?.getBoundingClientRect();
        const last = body.lastElementChild?.getBoundingClientRect();
        if (first && last) {
          const padTop = parseFloat(bodyCs.paddingTop) || 0;
          const padBottom = parseFloat(bodyCs.paddingBottom) || 0;
          const lastMb = body.lastElementChild ? (parseFloat(getComputedStyle(body.lastElementChild).marginBottom) || 0) : 0;
          const children = last.bottom - first.top + padTop + padBottom + lastMb;
          content = Math.min(content, children);
        }
      }
      const header = dialog.querySelector<HTMLElement>('header');
      const footer = dialog.querySelector<HTMLElement>('footer');
      const chrome = (header?.offsetHeight ?? 0) + (footer?.offsetHeight ?? 0) + 2; // + bordes
      const max = Math.round(window.innerHeight * 0.92);
      dialog.style.height = Math.min(chrome + content, max) + 'px';
    };

    // medir recién abierto (showModal corre en otro effect): primer frame + RO
    const keepAtTop = () => { if (dialog.scrollTop !== 0) dialog.scrollTop = 0; };
    dialog.addEventListener('scroll', keepAtTop, { passive: true });
    const frame = requestAnimationFrame(apply);
    const observer = new ResizeObserver(apply);
    const body = dialog.querySelector('[data-modal-body]');
    if (body) observer.observe(body);
    window.addEventListener('resize', apply);
    return () => {
      cancelAnimationFrame(frame);
      dialog.removeEventListener('scroll', keepAtTop);
      observer.disconnect();
      window.removeEventListener('resize', apply);
      dialog.style.height = '';
      unlockPageScroll();
    };
  }, [open]);

  return dialogRef;
}
