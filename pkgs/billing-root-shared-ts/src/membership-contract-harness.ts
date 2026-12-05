import type { ContractSituation } from './contract-fixtures';
import type { MembershipBilling, ReadCallbackInput } from './membership';

export type ContractSubscription = {
  readonly id: string;
  readonly customerId: string;
  readonly priceKey: string | null;
  readonly situation: ContractSituation;
  readonly accountId?: string;
};

export type ContractUnreachable = Readonly<
  Partial<Record<ContractSituation, string>>
>;

export type ContractSignature =
  | 'valid'
  | 'missing'
  | 'wrong_secret'
  | 'tampered'
  | 'stale';

export type ContractCallbackKind =
  | 'subscription_changed'
  | 'subscription_ended'
  | 'subscription_paused'
  | 'subscription_resumed'
  | 'unrelated';

export type MembershipBillingContractHarness = {
  readonly billing: MembershipBilling;
  setSubscription(subscription: ContractSubscription): void;
  setUnavailable(unavailable: boolean): void;
  callback(args: {
    readonly subscriptionId: string;
    readonly kind: ContractCallbackKind;
    readonly signature: ContractSignature;
  }): Promise<ReadCallbackInput>;
};
