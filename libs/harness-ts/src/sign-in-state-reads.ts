import { SESSION_TOKEN_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import type { ProductHarness } from './harness';

export async function deviceShowsSignedIn(
  s: ProductHarness,
  device: string
): Promise<boolean> {
  const actor = s.actors.get(device);
  const token =
    actor !== undefined
      ? await actor.sessionToken()
      : (await s.harness.client(device)).secureStorage.getValue(
          SESSION_TOKEN_KEY
        );
  return typeof token === 'string' && token.length > 0;
}
