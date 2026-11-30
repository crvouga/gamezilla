import { GOOGLE_PROVIDER } from '@libs/auth-shared-ts/auth-entities';

const PROVIDER_LABELS: Record<string, string> = {
  [GOOGLE_PROVIDER]: 'Google',
};

export function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider;
}
