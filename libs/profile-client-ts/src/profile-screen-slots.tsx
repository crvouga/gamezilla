import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';

export type ProfileScreenSlots = {
  readonly matchActivity?: (userId?: string) => JSX.Element;
  readonly leaderboard?: (userId?: string) => JSX.Element;
  readonly stats?: () => JSX.Element;
  readonly openFriends?: () => void;
  readonly count?: () => JSX.Element;
  readonly actions?: () => JSX.Element;
  readonly playing?: () => JSX.Element;
  readonly recommendedFriends?: () => JSX.Element;
  readonly socialEnabled?: boolean;
  readonly gameArt?: (gameId: string) => JSX.Element;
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

export function useProfileScreenSlots(): ProfileScreenSlots {
  return ProfileScreenSlotsContext.useOptional() ?? {};
}
