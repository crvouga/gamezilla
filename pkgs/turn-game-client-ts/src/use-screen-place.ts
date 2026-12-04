import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import {
  isStageOf,
  type OpenedPlace,
  placeBehind,
  placeIn,
  type ScreenPlace,
  type ScreenPlaces,
} from './screen-places';

export type ScreenPlaceNavigation<Place extends ScreenPlace> = {
  readonly place: Accessor<Place>;
  readonly open: (place: Place) => void;
  readonly back: () => boolean;
  readonly home: () => void;
};

export type ScreenPlaceStore = {
  readonly value: Accessor<string | undefined>;
  readonly set: (value: string | undefined) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseStored(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function decodeOpened<Stage extends string, Place extends ScreenPlace>(
  places: ScreenPlaces<Stage, Place>,
  text: string | undefined
): OpenedPlace<Stage, Place> | null {
  if (text === undefined) return null;
  const parsed = parseStored(text);
  if (!isRecord(parsed)) return null;
  const stage = parsed['stage'];
  const place = parsed['place'];
  if (!isStageOf(places, stage) || !places.isPlace(place)) return null;
  return { stage, place };
}

export function useScreenPlace<Stage extends string, Place extends ScreenPlace>(
  places: ScreenPlaces<Stage, Place>,
  stage: Accessor<Stage>,
  store?: ScreenPlaceStore
): ScreenPlaceNavigation<Place> {
  const current = createMemo(stage);
  const [remembered, remember] = createSignal<OpenedPlace<Stage, Place> | null>(
    () => {
      current();
      return null;
    }
  );
  const stored = createMemo(() => decodeOpened(places, store?.value()));
  const opened = (): OpenedPlace<Stage, Place> | null =>
    store === undefined ? remembered() : stored();
  const setOpened = (next: OpenedPlace<Stage, Place> | null): void => {
    if (store === undefined) remember(next);
    else store.set(next === null ? undefined : JSON.stringify(next));
  };
  if (store !== undefined)
    createEffect(current, (now, before) => {
      if (
        before !== undefined &&
        before !== now &&
        untrack(stored)?.stage === before
      )
        store.set(undefined);
    });
  const place = createMemo(() => placeIn(places, current(), opened()));
  const standing = () => untrack(() => ({ stage: current(), place: place() }));
  return {
    place,
    open: (next) => {
      setOpened({ stage: standing().stage, place: next });
    },
    back: () => {
      const { stage: from, place: shown } = standing();
      const behind = placeBehind(places, from, shown);
      if (behind === null) return false;
      setOpened({ stage: from, place: behind });
      return true;
    },
    home: () => {
      setOpened(null);
    },
  };
}
