import { SESSION_TOKEN_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import type { GetFreshTokenOptions } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { createSecureStorageItem } from '@pkgs/secure-storage-root-client-ts/solid';
import type { Accessor } from 'solid-js';
import { useAuthClientPort } from './auth-client-provider';

export function useFreshAuthToken(): Accessor<string | null> {
  const item = createSecureStorageItem(SESSION_TOKEN_KEY);
  return () => item.value() || null;
}

export type GetFreshAuthTokenFn = (
  options?: GetFreshTokenOptions
) => Promise<string | null>;

export function useGetFreshAuthToken(): GetFreshAuthTokenFn {
  const port = useAuthClientPort();
  return (options) => port.getFreshToken(options);
}
