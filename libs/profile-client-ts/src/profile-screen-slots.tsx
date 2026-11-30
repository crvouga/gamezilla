/** @jsxImportSource @solidjs/web */
/** Matchmaking and friends each contribute the parts of a profile they own. */

import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';

export type ProfileScreenSlots = {
  /** Personal match statistics and the recent results feed. */
  readonly matchActivity?: () => JSX.Element;
  /** The standings among people at the owner's finished tables. */
  readonly leaderboard?: () => JSX.Element;
  /** The friends panel's row to the friends list, with their faces. */
  readonly stats?: () => JSX.Element;
  /** How many friends: the number the identity's Friends fact shows. */
  readonly count?: () => JSX.Element;
  /** The way to find another person by username. */
  readonly actions?: () => JSX.Element;
  /** The rooms friends are playing in now: the main section, before the friends panel. */
  readonly playing?: () => JSX.Element;
};

const ProfileScreenSlotsContext =
  defineContext<ProfileScreenSlots>('ProfileScreenSlots');

export function ProfileScreenSlotsProvider(props: {
  readonly value: ProfileScreenSlots;
  readonly children: JSX.Element;
}): JSX.Element {
  const inherited = useProfileScreenSlots();
  const slots = { ...inherited, ...untrack(() => props.value) };
  return (
    <ProfileScreenSlotsContext.Provider value={slots}>
      {props.children}
    </ProfileScreenSlotsContext.Provider>
  );
}

/** Slots filled by other subs, or an empty set when none are composed. */
export function useProfileScreenSlots(): ProfileScreenSlots {
  return ProfileScreenSlotsContext.useOptional() ?? {};
}
