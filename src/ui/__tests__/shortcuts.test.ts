import { afterEach, describe, expect, it } from 'vitest';
import { isShortcutBlocked } from '../shortcuts.ts';

function eventOn(target: EventTarget | null, extra: Partial<KeyboardEvent> = {}) {
  return { target, metaKey: false, ctrlKey: false, isComposing: false, ...extra };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('isShortcutBlocked', () => {
  it('bloquea al escribir en input, textarea y select', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    document.body.append(input, textarea, select);
    expect(isShortcutBlocked(eventOn(input))).toBe(true);
    expect(isShortcutBlocked(eventOn(textarea))).toBe(true);
    expect(isShortcutBlocked(eventOn(select))).toBe(true);
  });

  it('bloquea dentro de un área editable, incluido un hijo', () => {
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const child = document.createElement('span');
    editable.append(child);
    document.body.append(editable);
    expect(isShortcutBlocked(eventOn(editable))).toBe(true);
    expect(isShortcutBlocked(eventOn(child))).toBe(true);
  });

  it('no bloquea por contenteditable="false"', () => {
    const host = document.createElement('div');
    host.setAttribute('contenteditable', 'false');
    const child = document.createElement('p');
    host.append(child);
    document.body.append(host);
    expect(isShortcutBlocked(eventOn(child))).toBe(false);
  });

  it('bloquea mientras hay un dialog abierto', () => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    expect(isShortcutBlocked(eventOn(document.body))).toBe(true);
  });

  it('bloquea con Ctrl/Cmd o composición IME', () => {
    expect(isShortcutBlocked(eventOn(document.body, { ctrlKey: true }))).toBe(true);
    expect(isShortcutBlocked(eventOn(document.body, { metaKey: true }))).toBe(true);
    expect(isShortcutBlocked(eventOn(document.body, { isComposing: true }))).toBe(true);
  });

  it('permite el atajo en el cuerpo sin modal', () => {
    expect(isShortcutBlocked(eventOn(document.body))).toBe(false);
    expect(isShortcutBlocked(eventOn(null))).toBe(false);
  });
});
