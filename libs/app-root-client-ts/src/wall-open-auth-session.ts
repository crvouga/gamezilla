import type { OpenAuthSession } from '@pkgs/auth-root-shared-ts/open-auth-session';

export type {
  OpenAuthSession,
  OpenAuthSessionResult,
} from '@pkgs/auth-root-shared-ts/open-auth-session';

export function createWallOpenAuthSession(): OpenAuthSession {
  return (authorizationUrl) => {
    window.location.assign(authorizationUrl);
    return new Promise<never>(() => undefined);
  };
}
