import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { type Accessor, createEffect } from 'solid-js';

export type PeopleReading = {
  readonly ids: readonly string[];
  readonly live: boolean;
  readonly selfId: string | null;
};

export type PeopleWatch = {
  readonly known: ReadonlySet<string> | undefined;
  readonly joined: boolean;
  readonly left: boolean;
};

export function watchPeople(
  known: ReadonlySet<string> | undefined,
  reading: PeopleReading
): PeopleWatch {
  if (!reading.live || reading.ids.length === 0) {
    return { known, joined: false, left: false };
  }
  const others = new Set(reading.ids.filter((id) => id !== reading.selfId));
  if (known === undefined) return { known: others, joined: false, left: false };
  return {
    known: others,
    joined: [...others].some((id) => !known.has(id)),
    left: [...known].some((id) => !others.has(id)),
  };
}

export function useSpacePersonCues(input: {
  readonly people: Accessor<readonly string[]>;
  readonly live: Accessor<boolean>;
  readonly selfId: Accessor<string | null>;
}): void {
  const cue = useUiCue();
  let known: ReadonlySet<string> | undefined;
  createEffect(
    () => ({
      ids: input.people(),
      live: input.live(),
      selfId: input.selfId(),
    }),
    (reading) => {
      const watch = watchPeople(known, reading);
      known = watch.known;
      if (watch.joined) cue('space-person-joined');
      if (watch.left) cue('space-person-left');
    }
  );
}
