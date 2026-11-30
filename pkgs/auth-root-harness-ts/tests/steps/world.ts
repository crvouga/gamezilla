import type { ProviderStepArgs } from '@pkgs/auth-root-harness-ts/actions';
import { auth } from '@pkgs/auth-root-harness-ts/system';
import type {
  AuthSurface,
  ProviderAnswers,
} from '@pkgs/auth-root-harness-ts/types';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { ScenarioContext } from '@pkgs/gherkin-shared-ts/registry';
import { setWorld, stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';

const DEVICE_COUNT = 4;

const OUTSIDE_ACCOUNTS: Readonly<
  Record<OauthProviderId, Readonly<Record<string, string>>>
> = {
  google: {
    alice: 'alice@gmail.com',
    bob: 'bob@gmail.com',
    carol: 'uma@unverified.test',
    eve: 'chris@gmail.com',
  },
  apple: {
    alice: 'alice@icloud.com',
    carol: 'uma@unverified.test',
    dave: 'dan@icloud.com',
    eve: 'chris@gmail.com',
  },
};

export const SECOND_GOOGLE_ACCOUNT = 'wendy@workspace.test';

export type SignInWorld = {
  readonly ctx: ScenarioContext;
  readonly s: Run<AuthSurface>;
  readonly devices: Map<string, string>;
  readonly accounts: Map<string, string>;
  readonly moved: Map<string, string>;
  readonly asked: string[];
  readonly links: Map<string, number>;
};

export const { Given, When, Then } = stepsFor<SignInWorld>();

export function emailOf(actor: string, provider: OauthProviderId): string {
  const email = OUTSIDE_ACCOUNTS[provider][actor];
  if (email === undefined) {
    throw new Error(`${actor} has no ${provider} account in these scenarios`);
  }
  return email;
}

export function device(w: SignInWorld, actor: string, nth = 1): string {
  const key = nth === 1 ? actor : `${actor}#${String(nth)}`;
  const known = w.devices.get(key);
  if (known !== undefined) return known;
  if (w.devices.size >= DEVICE_COUNT) {
    throw new Error(`no device left for ${key}`);
  }
  const id = `c${String(new Set(w.devices.values()).size)}`;
  w.devices.set(key, id);
  return id;
}

export function handOver(w: SignInWorld, from: string, to: string): string {
  const id = device(w, from);
  w.devices.set(to, id);
  return id;
}

export function currentEmailOf(
  w: SignInWorld,
  actor: string,
  provider: OauthProviderId
): string {
  return w.moved.get(`${actor}:${provider}`) ?? emailOf(actor, provider);
}

export function answers(
  w: SignInWorld,
  actor: string,
  provider: OauthProviderId,
  extra: Partial<ProviderAnswers> = {}
): ProviderAnswers {
  return {
    email: currentEmailOf(w, actor, provider),
    consent: 'allow',
    emailChoice: 'share',
    ...extra,
  };
}

export function onDevice(
  w: SignInWorld,
  actor: string,
  provider: OauthProviderId,
  options: {
    readonly extra?: Partial<ProviderAnswers>;
    readonly nth?: number;
  } = {}
): ProviderStepArgs {
  const { extra = {}, nth = 1 } = options;
  return {
    clientId: device(w, actor, nth),
    provider,
    answers: answers(w, actor, provider, extra),
  };
}

export function ownEmailAddress(actor: string): string {
  return `${actor}@example.com`;
}

export function linkOf(w: SignInWorld, actor: string): number {
  const link = w.links.get(actor);
  if (link === undefined) {
    throw new Error(`no earlier step had ${actor} ask for a sign-in link`);
  }
  return link;
}

export function accountOf(w: SignInWorld, actor: string): string {
  const account = w.accounts.get(actor);
  if (account === undefined) {
    throw new Error(`no earlier step signed ${actor} into an account`);
  }
  return account;
}

export function useSignInWorld(): void {
  setWorld<SignInWorld>({
    create: async (ctx) => ({
      ctx,
      s: await auth.run({
        seed: ctx.testId,
        args: { fabric: 'mockingbird-sqlite', clientCount: DEVICE_COUNT },
      }),
      devices: new Map(),
      accounts: new Map(),
      moved: new Map(),
      asked: [],
      links: new Map(),
    }),
    dispose: async (w) => {
      await w.s[Symbol.asyncDispose]();
    },
  });
}
