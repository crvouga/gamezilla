import { type Accessor, createContext, createMemo, useContext } from 'solid-js';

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

export type BoardPlayerFocus = {
  selected: () => string | null;
  toggle: (side: string) => void;
};
export const BoardPlayerContext = createContext<{
  register: (focus: BoardPlayerFocus | null) => void;
  current: Accessor<BoardPlayerFocus | null>;
} | null>(null);
