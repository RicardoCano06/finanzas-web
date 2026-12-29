import { useSyncExternalStore, type ReactNode } from 'react';
import { readTheme, subscribeTheme, type Theme } from '../theme.ts';

function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => 'dark' as Theme);
}

/**
 * Logo por tema: el modo rosita usa su propia variante rosa del logo;
 * el resto de los temas usa el logo original.
 */
export function LogoImage({ size, className, alt = '', children }: {
  size: number; className?: string; alt?: string; children?: ReactNode;
}) {
  const theme = useTheme();
  const src = theme === 'rosa' ? '/logo-rosa.jpg' : '/logo.jpg';
  return (
    <>
      <img src={src} alt={alt} width={size} height={size} className={className} translate="no" />
      {children}
    </>
  );
}
