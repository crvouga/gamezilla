import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { usernameText } from '@libs/moderation-shared-ts/display';
import {
  useProfileColumn,
  useProfileUsername,
} from '@libs/profile-client-ts/use-profile-column';
import { type Accessor, createMemo, mapArray } from 'solid-js';
import type { SpacePerson } from './space-person-view';

export function useSpacePerson(
  profileId: Accessor<string | null>
): Accessor<SpacePerson | null> {
  const id = (): string => profileId() ?? '';
  const username = useProfileUsername(id);
  const avatarConfig = useProfileColumn(id, 'avatarConfig');
  const kind = useProfileColumn(id, 'accountKind');
  const moderation = useModeration();
  return createMemo(() => {
    const current = profileId();
    if (current === null || current.length === 0) return null;
    if (username.isLoading() || avatarConfig.isLoading() || kind.isLoading())
      return null;
    return {
      id: current,
      name: usernameText(moderation(), username.value(), current),
      avatarConfig: avatarConfig.value(),
      bot: kind.value() === 'synthetic',
    };
  });
}

export function useSpacePeople(
  profileIds: Accessor<readonly string[]>
): Accessor<readonly SpacePerson[]> {
  const people = mapArray(profileIds, (id) => useSpacePerson(() => id));
  return createMemo(() =>
    people()
      .map((person) => person())
      .filter((person): person is SpacePerson => person !== null)
  );
}
