import { type Accessor, createMemo } from 'solid-js';
import { GameScreenHistory } from './game-screen-history';
import { useOptionalSpaceOpenRooms } from './space-open-rooms-store';
import { useSpaceRoomSessionId } from './space-room-context';

export type ModeVisit = {
  readonly shows: (id: string, over: boolean) => boolean;
  readonly showsPuzzle: (id: string, over: boolean) => boolean;
  readonly dismiss: (id: string) => void;
  readonly spent: () => Map<string, number>;
};

export function useModeVisit(): ModeVisit {
  const rooms = useOptionalSpaceOpenRooms();
  const history = rooms?.history ?? new GameScreenHistory();
  const space = useSpaceRoomSessionId();
  const key = (): string => space() ?? '';
  return {
    shows: (id, over) => history.shows(key(), id, over),
    showsPuzzle: (id, over) => history.showsPuzzle(key(), id, over),
    dismiss: (id) => history.dismiss(key(), id),
    spent: () => history.spent(key()),
  };
}

export function useShownInMode<T>(
  item: Accessor<T | null>,
  id: (value: T) => string,
  over: (value: T) => boolean
): Accessor<T | null> {
  const visit = useModeVisit();
  return createMemo(() => {
    const value = item();
    if (value === null) return null;
    return visit.shows(id(value), over(value)) ? value : null;
  });
}
