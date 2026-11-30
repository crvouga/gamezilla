import { useUnlock } from '@libs/permissions-client-ts/unlock';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';

export function useFramePlayerPress(
  myId: () => string
): (person: string) => (() => void) | undefined {
  const decision = useDecision(PERMISSION.friendsUse);
  const unlock = useUnlock();
  const router = useRouter();
  const opens = new Map<string, () => void>();
  const unlocks = new Map<string, () => void>();
  const once = (
    cache: Map<string, () => void>,
    person: string,
    make: () => () => void
  ): (() => void) => {
    const known = cache.get(person);
    if (known !== undefined) return known;
    const made = make();
    cache.set(person, made);
    return made;
  };
  return (person) => {
    if (person === '' || person === myId()) return undefined;
    const current = decision();
    if (current.allowed)
      return once(
        opens,
        person,
        () => () =>
          router.push({
            pathname: '/profile/user/[userId]',
            params: { userId: person },
          })
      );
    if (unlock.label(current) === undefined) return undefined;
    return once(unlocks, person, () => () => unlock.run(decision()));
  };
}
