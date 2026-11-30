import type { ResolveInfisicalAccessTokenOptions } from './oidc-access-token';
import { resolveInfisicalAccessTokenForWrites } from './oidc-access-token';

export type ResolveWriteAccessTokenOptions = ResolveInfisicalAccessTokenOptions;

export async function resolveWriteAccessToken(
  options: ResolveWriteAccessTokenOptions
): Promise<string | null> {
  return resolveInfisicalAccessTokenForWrites(options);
}
