import {
  type Accessor,
  createContext,
  createMemo,
  createSignal,
  useContext,
} from 'solid-js';

export const GameBoardPreviewContext = createContext<Accessor<boolean>>(
  () => false
);

export function useGameBoardPreview(): Accessor<boolean> {
  return useContext(GameBoardPreviewContext);
}

export function createBoardArrival(
  present: Accessor<boolean>
): Accessor<boolean> {
  const phase = createMemo<'empty' | 'present' | 'arrived'>((previous) => {
    if (!present()) return 'empty';
    return previous === 'empty' ? 'arrived' : (previous ?? 'present');
  });
  return () => phase() === 'arrived';
}

export function createDiscFocus() {
  const [side, setSide] = createSignal<1 | 2 | null>(null);
  return {
    side,
    toggle: (target: 1 | 2) =>
      setSide((previous) => (previous === target ? null : target)),
  };
}

export const DiscFocusContext = createContext<ReturnType<
  typeof createDiscFocus
> | null>(null);
