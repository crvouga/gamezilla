import type { Logger } from '@pkgs/logger-shared-ts/logger';

import type { MembershipBilling } from './membership';
import type { PlusMembershipOffer } from './offer';

export type MembershipProviderFetch = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

export type MembershipProviderSecretDef = {
  readonly name: string;
  readonly hint: string;
  readonly optional: true;
  readonly pushToApiWorker: boolean;
  validate(input: {
    readonly secretValue: string;
    readonly fetch: MembershipProviderFetch;
  }): Promise<void>;
};

export type MembershipProviderEnv = {
  readonly readSecret: (name: string) => Promise<string | null>;
  readonly offer: PlusMembershipOffer;
  readonly now: () => number;
  readonly fetch: MembershipProviderFetch;
};

export type MembershipProviderModule = {
  readonly provider: string;
  readonly secrets: readonly MembershipProviderSecretDef[];
  create(env: MembershipProviderEnv): Promise<MembershipBilling | null>;
  reconcile?(
    env: MembershipProviderEnv & {
      readonly callbackUrl: string;
      readonly log: Logger;
    }
  ): Promise<Readonly<Record<string, unknown>> | null>;
};
