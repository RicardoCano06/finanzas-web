import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountUp } from '../useCountUp.ts';

interface RafHarness {
  ids: number[];
  callbacks: Map<number, (now: number) => void>;
  now: number;
  cancelled: number[];
  advance: (ms: number) => void;
}

let raf: RafHarness;
let matchMediaMock: ReturnType<typeof vi.fn> | null = null;

beforeEach(() => {
  raf = {
    ids: [],
    callbacks: new Map(),
    now: 0,
    cancelled: [],
    advance(ms: number) {
      raf.now += ms;
      const pending = [...raf.callbacks.values()];
      raf.callbacks.clear();
      for (const callback of pending) callback(raf.now);
    },
  };
  const stub = vi.fn((callback: (now: number) => void) => {
    const id = raf.ids.length + 1;
    raf.ids.push(id);
    raf.callbacks.set(id, callback);
    return id;
  }) as unknown as typeof requestAnimationFrame;
  vi.stubGlobal('requestAnimationFrame', stub);
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => { raf.callbacks.delete(id); raf.cancelled.push(id); }));
  matchMediaMock = null;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  matchMediaMock = null;
});

function stubMatchMedia(matches: boolean) {
  matchMediaMock = vi.fn().mockReturnValue({ matches });
  vi.stubGlobal('matchMedia', matchMediaMock);
}

/** Corre frames de rAF hasta que la animación termina (o se agota el tope de seguridad). */
function runFrames(msPerFrame = 60, maxFrames = 60) {
  for (let i = 0; i < maxFrames && raf.callbacks.size > 0; i += 1) {
    act(() => { raf.advance(msPerFrame); });
  }
}

describe('useCountUp', () => {
  it('retorna el valor final al instante cuando skip es true', () => {
    const { result } = renderHook(() => useCountUp(42_480, { skip: true }));
    expect(result.current).toBe(42_480);
    expect(raf.ids).toHaveLength(0);
  });

  it('cuenta de 0 al valor final y termina exacto en el target', () => {
    const { result } = renderHook(() => useCountUp(1_000, { duration: 500 }));
    expect(result.current).toBe(0);
    act(() => { raf.advance(0); });
    expect(result.current).toBe(0);
    const partial: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      act(() => { raf.advance(100); });
      partial.push(result.current);
    }
    expect(partial[0]!).toBeGreaterThan(0);
    expect(partial[0]!).toBeLessThan(1_000);
    expect(partial[1]!).toBeGreaterThanOrEqual(partial[0]!);
    expect(partial[1]!).toBeLessThan(1_000);
    expect(partial[2]!).toBeLessThan(1_000);
    runFrames();
    expect(result.current).toBe(1_000);
    expect(raf.callbacks.size).toBe(0);
  });

  it('se re-anima desde el valor mostrado cuando cambia el target', () => {
    const { result, rerender } = renderHook(({ target }: { target: number }) => useCountUp(target, { duration: 100 }), {
      initialProps: { target: 1_000 },
    });
    runFrames();
    expect(result.current).toBe(1_000);
    rerender({ target: 2_000 });
    act(() => { raf.advance(50); });
    act(() => { raf.advance(50); });
    expect(result.current).toBeGreaterThanOrEqual(1_000);
    expect(result.current).toBeLessThan(2_000);
    runFrames();
    expect(result.current).toBe(2_000);
  });

  it('cancela el rAF al desmontar', () => {
    const { unmount } = renderHook(() => useCountUp(5_000));
    expect(raf.ids.length).toBeGreaterThan(0);
    unmount();
    expect(raf.cancelled.length).toBeGreaterThan(0);
  });

  it('respeta prefers-reduced-motion y va directo al valor final', () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useCountUp(9_900));
    expect(result.current).toBe(9_900);
    expect(raf.ids).toHaveLength(0);
  });
});
