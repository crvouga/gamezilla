import { type Accessor, createMemo } from 'solid-js';
import { GameScreenHistory } from './game-screen-history';
import { useOptionalSpaceOpenRooms } from './space-open-rooms-store';
import { useSpaceRoomSessionId } from './space-room-context';

export type ModeVisit = {
  readonly shows: (id: string, over: boolean, resume?: boolean) => boolean;
  readonly spent: () => Map<string, number>;
};

export function useModeVisit(): ModeVisit {
  const rooms = useOptionalSpaceOpenRooms();
  const history = rooms?.history ?? new GameScreenHistory();
  const space = useSpaceRoomSessionId();
  const key = (): string => space() ?? '';
  return {
    shows: (id, over, resume) => history.shows(key(), id, over, resume),
    spent: () => history.spent(key()),
  };
}

export function useShownInMode<T>(
  item: Accessor<T | null>,
  id: (value: T) => string,
  over: (value: T) => boolean,
  resume?: Accessor<boolean>
): Accessor<T | null> {
  const visit = useModeVisit();
  return createMemo(() => {
    const value = item();
    if (value === null) return null;
    return visit.shows(id(value), over(value), resume?.()) ? value : null;
  });
}
