import { expect, test } from 'bun:test';
import { ClientEnvProvider } from '@libs/app-env-client-ts/client-env-context';
import { createAppSyncEnginePool } from '@libs/app-env-client-ts/sync-engine-pool';
import SsoCallbackRoute from '@libs/app-root-client-ts/sso-callback';
import { AuthClientProvider } from '@libs/auth-client-ts/auth-client-provider';
import { SIGN_IN_PENDING_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { i18n } from '@lingui/core';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import type { AppRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { hrefToPath } from '@pkgs/ui-root-shared-ts/href';
import { authClientPortDouble } from './auth-client-port-double';
import { clientEnvDouble } from './client-env-double';
import { renderChrome } from './render-chrome';

test.each(['success', 'failure'] as const)(
  'the callback waits for %s before restoring the original screen',
  async (outcome) => {
    const env = clientEnvDouble();
    await env.secureStorage.write(
      SIGN_IN_PENDING_KEY,
      JSON.stringify({
        startedAt: '1970-01-01T00:00:00.000Z',
        returnHref: '/space/original?tab=players',
      })
    );
    const pool = createAppSyncEnginePool({
      loadMutations: () => Promise.resolve({}),
    });
    const completion = Promise.withResolvers<undefined>();
    const calls: string[] = [];
    const port = authClientPortDouble({
      completeHostedAuthRedirect: () => {
        calls.push('exchange');
        return completion.promise;
      },
    });
    const router: AppRouter = {
      push: () => {
        throw new Error('The callback must replace its history entry');
      },
      replace: (href) => calls.push(hrefToPath(href)),
      back: () => {
        throw new Error('The callback must restore the stored screen');
      },
      canGoBack: () => false,
    };
    renderChrome(() => (
      <ClientEnvProvider env={env} syncEnginePool={pool}>
        <I18nProvider i18n={i18n}>
          <AuthClientProvider port={port}>
            <StaticAppRouterProvider router={router}>
              <SsoCallbackRoute />
            </StaticAppRouterProvider>
          </AuthClientProvider>
        </I18nProvider>
      </ClientEnvProvider>
    ));
    expect(calls).toEqual(['exchange']);
    await env.secureStorage.write(SIGN_IN_PENDING_KEY, null);
    if (outcome === 'success') completion.resolve(undefined);
    else completion.reject(new Error('provider_failed'));
    await completion.promise.catch(() => undefined);
    await Promise.resolve();
    expect(calls).toEqual(['exchange', '/space/original?tab=players']);
  }
);
