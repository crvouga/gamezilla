import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { type Accessor, createMemo } from 'solid-js';

export function useMyProfileId(): Accessor<string | null> {
  const id = useMyId();
  return createMemo(() => {
    const value = id();
    return value.length > 0 ? value : null;
  });
}
