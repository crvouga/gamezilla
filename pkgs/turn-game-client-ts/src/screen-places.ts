export type ScreenPlace = { readonly screen: string };

export type ScreenPlaces<Stage extends string, Place extends ScreenPlace> = {
  readonly home: Readonly<Record<Stage, Place>>;
  readonly screens: Readonly<Record<Stage, readonly Place['screen'][]>>;
  readonly parent: (place: Place) => Place | null;
  readonly isPlace: (value: unknown) => value is Place;
};

export type OpenedPlace<Stage extends string, Place extends ScreenPlace> = {
  readonly stage: Stage;
  readonly place: Place;
};

function stagesOf<Stage extends string>(
  record: Readonly<Record<Stage, unknown>>
): readonly Stage[] {
  return Object.keys(record).filter((key): key is Stage =>
    Object.hasOwn(record, key)
  );
}

export function isStageOf<Stage extends string, Place extends ScreenPlace>(
  places: ScreenPlaces<Stage, Place>,
  value: unknown
): value is Stage {
  return typeof value === 'string' && Object.hasOwn(places.home, value);
}

export function defineScreenPlaces<
  Stage extends string,
  Place extends ScreenPlace,
>(places: ScreenPlaces<Stage, Place>): ScreenPlaces<Stage, Place> {
  for (const stage of stagesOf(places.home)) {
    const screens = places.screens[stage];
    const home = places.home[stage].screen;
    if (!screens.includes(home))
      throw new Error(`${stage}: its home "${home}" is not one of its screens`);
    if (new Set(screens).size !== screens.length)
      throw new Error(`${stage}: a screen is listed twice`);
  }
  return places;
}

export function stageShows<Stage extends string, Place extends ScreenPlace>(
  places: ScreenPlaces<Stage, Place>,
  stage: Stage,
  place: Place
): boolean {
  return places.screens[stage].includes(place.screen);
}

export function placeIn<Stage extends string, Place extends ScreenPlace>(
  places: ScreenPlaces<Stage, Place>,
  stage: Stage,
  opened: OpenedPlace<Stage, Place> | null
): Place {
  if (
    opened === null ||
    opened.stage !== stage ||
    !stageShows(places, stage, opened.place)
  )
    return places.home[stage];
  return opened.place;
}

export function placeBehind<Stage extends string, Place extends ScreenPlace>(
  places: ScreenPlaces<Stage, Place>,
  stage: Stage,
  place: Place
): Place | null {
  const home = places.home[stage];
  if (place.screen === home.screen) return null;
  const parent = places.parent(place);
  return parent !== null && stageShows(places, stage, parent) ? parent : home;
}
