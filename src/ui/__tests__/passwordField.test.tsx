import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PasswordField } from '../components/PasswordField.tsx';

afterEach(cleanup);

describe('PasswordField', () => {
  it('alterna la visibilidad con un botón type=button y aria-pressed', () => {
    render(<PasswordField label="Contraseña" value="secreta" onChange={() => undefined} autoComplete="current-password" />);

    const input = screen.getByLabelText(/Contraseña/) as HTMLInputElement;
    expect(input.type).toBe('password');
    expect(input.getAttribute('autocomplete')).toBe('current-password');

    const show = screen.getByRole('button', { name: 'Mostrar contraseña' });
    expect(show.getAttribute('type')).toBe('button');
    expect(show.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(show);
    expect(input.type).toBe('text');

    const hide = screen.getByRole('button', { name: 'Ocultar contraseña' });
    expect(hide.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(hide);
    expect(input.type).toBe('password');
    expect(screen.getByRole('button', { name: 'Mostrar contraseña' }).getAttribute('aria-pressed')).toBe('false');
  });
});
