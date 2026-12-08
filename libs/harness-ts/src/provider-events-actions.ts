import { HARNESS_APPLE_CLIENT_ID } from '@libs/sub-shared-ts/harness-constants';
import { scenarioAction } from './actor-ui';
import type { ProductHarness } from './harness';
import { productExtra } from './harness';
import type { AppleAccountKind } from './identity';
import { actorAppleEmail } from './identity';
import type { HarnessIdpAccount, HarnessIdpProvider } from './idp';
import { harnessIdpAccountId } from './idp';
import { postStackIdpAdmin } from './stack-idp-accounts';

async function idpAdmin(
  s: ProductHarness,
  provider: HarnessIdpProvider,
  path: string,
  body: unknown
): Promise<void> {
  const http = productExtra(s).http;
  if (http.kind === 'stack') {
    await postStackIdpAdmin({
      origin: http.idpOrigins[provider],
      path,
      body,
    });
    return;
  }
  const idp = s.harness.idps[provider];
  const response = await idp.fetch(`${idp.origin}/__admin${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `${provider} ${path} → ${String(response.status)}: ${await response.text()}`
    );
  }
}

export const appleRevokesApp = scenarioAction({
  name: 'appleRevokesApp',
  act: async (s, actorId: string, account: AppleAccountKind = 'gmail') => {
    await idpAdmin(s, 'apple', '/consents/revoke', {
      clientId: HARNESS_APPLE_CLIENT_ID,
      accountId: harnessIdpAccountId(actorAppleEmail(s, actorId, account)),
    });
  },
});

export const appleDeletesAccount = scenarioAction({
  name: 'appleDeletesAccount',
  act: async (s, actorId: string, account: AppleAccountKind = 'gmail') => {
    await idpAdmin(s, 'apple', '/accounts/delete', {
      accountId: harnessIdpAccountId(actorAppleEmail(s, actorId, account)),
    });
  },
});

export const seedProviderAccount = scenarioAction({
  name: 'seedProviderAccount',
  act: async (s, provider: HarnessIdpProvider, account: HarnessIdpAccount) => {
    const http = productExtra(s).http;
    if (http.kind === 'stack') {
      await postStackIdpAdmin({
        origin: http.idpOrigins[provider],
        path: '/accounts',
        body: {
          id: harnessIdpAccountId(account.email),
          ...account,
        },
      });
      return;
    }
    s.harness.idps[provider].addAccount(account);
  },
});
