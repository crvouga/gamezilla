import { type Accessor, createMemo, createSignal, untrack } from 'solid-js';
import {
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

export function useScreenPlace<Stage extends string, Place extends ScreenPlace>(
  places: ScreenPlaces<Stage, Place>,
  stage: Accessor<Stage>
): ScreenPlaceNavigation<Place> {
  const current = createMemo(stage);
  const [opened, setOpened] = createSignal<OpenedPlace<Stage, Place> | null>(
    () => {
      current();
      return null;
    }
  );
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
