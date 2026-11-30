import { HARNESS_APPLE_CLIENT_ID } from '@libs/sub-shared-ts/harness-constants';
import { scenarioAction } from './actor-ui';
import type { ProductHarness } from './harness';
import type { AppleAccountKind } from './identity';
import { actorAppleEmail } from './identity';
import type { HarnessIdpAccount, HarnessIdpProvider } from './idp';
import { harnessIdpAccountId } from './idp';

async function appleAdmin(
  s: ProductHarness,
  path: string,
  body: unknown
): Promise<void> {
  const apple = s.harness.idps.apple;
  const response = await apple.fetch(`${apple.origin}/__admin${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `apple ${path} → ${String(response.status)}: ${await response.text()}`
    );
  }
}

export const appleRevokesApp = scenarioAction({
  name: 'appleRevokesApp',
  act: async (s, actorId: string, account: AppleAccountKind = 'gmail') => {
    await appleAdmin(s, '/consents/revoke', {
      clientId: HARNESS_APPLE_CLIENT_ID,
      accountId: harnessIdpAccountId(actorAppleEmail(s, actorId, account)),
    });
  },
});

export const appleDeletesAccount = scenarioAction({
  name: 'appleDeletesAccount',
  act: async (s, actorId: string, account: AppleAccountKind = 'gmail') => {
    await appleAdmin(s, '/accounts/delete', {
      accountId: harnessIdpAccountId(actorAppleEmail(s, actorId, account)),
    });
  },
});

export const seedProviderAccount = scenarioAction({
  name: 'seedProviderAccount',
  act: (s, provider: HarnessIdpProvider, account: HarnessIdpAccount) => {
    s.harness.idps[provider].addAccount(account);
  },
});
