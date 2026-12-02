import type { HarnessActor } from '@libs/harness-ts/harness';
import type { ProviderHarness } from '@libs/harness-ts/provider-walk';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createVirtualClock } from '@pkgs/harness-root-shared-ts/clock';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { unwired } from './unwired-driver';

type ProviderBrowser = NonNullable<HarnessActor['browser']>;

export function providerBrowser(
  parts: Pick<ProviderBrowser, 'readyDocument' | 'documentControls'> &
    Partial<Pick<ProviderBrowser, 'currentUrl' | 'waitForNavigation'>>
): ProviderBrowser {
  return { currentUrl: unwired, waitForNavigation: unwired, ...parts };
}

type Session = ProviderHarness['session'];

export type ProviderHarnessArgs = {
  readonly actorId: string;
  readonly browser: ProviderBrowser;
  readonly ui: Driver;
  readonly app: string;
  readonly google: string;
  readonly api?: string;
  readonly timers?: Session['ports']['timers'];
  readonly scheduler?: Session['scheduler'];
  readonly advanceTime?: Session['advanceTime'];
};

export function virtualScheduler(): Session['scheduler'] {
  return {
    virtual: true,
    clock: createVirtualClock(),
    starvedAdvances: () => 0,
  };
}

export function providerHarness(args: ProviderHarnessArgs): ProviderHarness {
  return {
    actors: new Map([[args.actorId, { browser: args.browser, ui: args.ui }]]),
    session: {
      ports: {
        timers: args.timers ?? createHarnessClock().timers,
        ui: { kind: 'bun-webview', webOrigin: args.app },
        http: {
          kind: 'stack',
          origin: args.api ?? 'http://api.test',
          billingOrigin: 'http://billing.test',
          idpOrigins: { google: args.google, apple: 'http://apple.test' },
          accountTag: 'test',
        },
      },
      scheduler: args.scheduler ?? virtualScheduler(),
      advanceTime: args.advanceTime ?? (async () => {}),
      waitForIdle: async () => {},
    },
  };
}
