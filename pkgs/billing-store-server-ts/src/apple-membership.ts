import type {
  CallbackResult,
  MembershipBilling,
  MembershipChange,
  MembershipListPage,
  MembershipListRequest,
  MembershipPayment,
  MembershipStatus,
  OpenPortalInput,
  PaidCheckout,
  ReadCallbackInput,
  StartCheckoutInput,
  StartCheckoutResult,
} from '@pkgs/billing-root-shared-ts/membership';
import type { PlusMembershipOffer } from '@pkgs/billing-root-shared-ts/offer';
import type { MembershipProviderFetch } from '@pkgs/billing-root-shared-ts/provider-module';
import {
  type AppleJwsVerifier,
  createAppleJwsVerifier,
  signEs256Jwt,
} from './store-jwt';
import {
  isRecord,
  readNumber,
  readString,
  resolveOfferPriceKey,
} from './store-offer-map';

export const APPLE_PROVIDER = 'apple';
const APPLE_PROD_API = 'https://api.storekit.itunes.apple.com';
const APPLE_SANDBOX_API = 'https://api.storekit-sandbox.itunes.apple.com';
const APPLE_MANAGE_URL = 'https://apps.apple.com/account/subscriptions';
const APPLE_TRANSACTION_NOT_FOUND = 4040010;
const APPLE_SUBSCRIPTION_NOT_FOUND = 4040010;

export type AppleMembershipConfig = {
  readonly keyId: string;
  readonly issuerId: string;
  readonly privateKeyPem: string;
  readonly bundleId: string;
  readonly environment?: 'production' | 'sandbox';
  readonly offer: PlusMembershipOffer;
  readonly now: () => number;
  readonly fetch: MembershipProviderFetch;
  readonly verifyJws?: AppleJwsVerifier;
};

type DecodedAppleTx = {
  readonly originalTransactionId: string;
  readonly productId: string | null;
  readonly bundleId: string | null;
  readonly expiresDate: number | null;
  readonly revocationDate: number | null;
  readonly offerType: number | null;
  readonly appAccountToken: string | null;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeAccountToken(value: string | null): string | null {
  if (value === null) return null;
  return UUID_PATTERN.test(value) ? value.toLowerCase() : value;
}

function parseAppleTransaction(
  payload: Record<string, unknown>
): DecodedAppleTx | null {
  const originalTransactionId = readString(payload, 'originalTransactionId');
  if (originalTransactionId === null) return null;
  return {
    originalTransactionId,
    productId: readString(payload, 'productId'),
    bundleId: readString(payload, 'bundleId'),
    expiresDate: readNumber(payload, 'expiresDate'),
    revocationDate: readNumber(payload, 'revocationDate'),
    offerType: readNumber(payload, 'offerType'),
    appAccountToken: normalizeAccountToken(
      readString(payload, 'appAccountToken')
    ),
  };
}

function liveAppleStatus(tx: DecodedAppleTx): MembershipStatus {
  return tx.offerType === 1 ? 'trialing' : 'active';
}

function mapAppleStatus(args: {
  readonly statusCode: number | null;
  readonly tx: DecodedAppleTx;
  readonly nowMs: number;
}): MembershipStatus {
  if (args.tx.revocationDate !== null) return 'ended';
  if (args.statusCode === 1 || args.statusCode === 4) {
    return liveAppleStatus(args.tx);
  }
  if (args.statusCode === 3) return 'delinquent';
  if (args.statusCode === 2 || args.statusCode === 5) return 'ended';
  return args.tx.expiresDate !== null && args.tx.expiresDate > args.nowMs
    ? liveAppleStatus(args.tx)
    : 'ended';
}

function toAppleMembershipChange(args: {
  readonly offer: PlusMembershipOffer;
  readonly tx: DecodedAppleTx;
  readonly statusCode: number | null;
  readonly autoRenewStatus: number | null;
  readonly nowMs: number;
}): MembershipChange {
  const status = mapAppleStatus({
    statusCode: args.statusCode,
    tx: args.tx,
    nowMs: args.nowMs,
  });
  return {
    provider: APPLE_PROVIDER,
    customerId: args.tx.originalTransactionId,
    subscriptionId: args.tx.originalTransactionId,
    offerPriceKey: resolveOfferPriceKey(args.offer, args.tx.productId),
    membership: {
      status,
      periodEndMs: args.tx.expiresDate,
      endsAtPeriodEnd: status === 'ended' ? false : args.autoRenewStatus === 0,
    },
  };
}

function extractAutoRenewStatus(
  renewal: Record<string, unknown> | null
): number | null {
  return renewal === null ? null : readNumber(renewal, 'autoRenewStatus');
}

function findSubscriptionEntry(
  body: unknown,
  originalTransactionId: string
): {
  readonly status: number | null;
  readonly signedTransactionInfo: string | null;
  readonly signedRenewalInfo: string | null;
} | null {
  if (!isRecord(body) || !Array.isArray(body['data'])) return null;
  for (const group of body['data']) {
    if (!isRecord(group) || !Array.isArray(group['lastTransactions'])) continue;
    for (const item of group['lastTransactions']) {
      if (!isRecord(item)) continue;
      if (
        readString(item, 'originalTransactionId') === originalTransactionId ||
        group['lastTransactions'].length === 1
      ) {
        return {
          status: readNumber(item, 'status'),
          signedTransactionInfo: readString(item, 'signedTransactionInfo'),
          signedRenewalInfo: readString(item, 'signedRenewalInfo'),
        };
      }
    }
  }
  return null;
}

const LIFECYCLE_NOTIFICATIONS = new Set([
  'SUBSCRIBED',
  'DID_RENEW',
  'DID_CHANGE_RENEWAL_STATUS',
  'DID_FAIL_TO_RENEW',
  'GRACE_PERIOD_EXPIRED',
  'EXPIRED',
  'REVOKE',
  'REFUND',
  'OFFER_REDEEMED',
  'RENEWAL_EXTENDED',
  'PRICE_INCREASE',
]);

function notificationStatusCode(
  notificationType: string,
  data: Record<string, unknown>
): number | null {
  if (notificationType === 'REVOKE' || notificationType === 'REFUND') return 5;
  if (
    notificationType === 'EXPIRED' ||
    notificationType === 'GRACE_PERIOD_EXPIRED'
  ) {
    return 2;
  }
  if (notificationType === 'DID_FAIL_TO_RENEW') return 3;
  return readNumber(data, 'status');
}

function extractSignedPayload(rawBody: string): string | null {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    return isRecord(parsed) ? readString(parsed, 'signedPayload') : null;
  } catch {
    return null;
  }
}

async function isAppleNotFoundFallback(response: Response): Promise<boolean> {
  const body: unknown = await response.json().catch(() => null);
  const code = isRecord(body) ? readNumber(body, 'errorCode') : null;
  return (
    code === APPLE_TRANSACTION_NOT_FOUND ||
    code === APPLE_SUBSCRIPTION_NOT_FOUND
  );
}

export class AppleMembershipBilling implements MembershipBilling {
  readonly provider = APPLE_PROVIDER;
  private readonly verifyJws: AppleJwsVerifier;

  constructor(private readonly config: AppleMembershipConfig) {
    this.verifyJws =
      config.verifyJws ?? createAppleJwsVerifier({ now: config.now });
  }

  private async apiBearer(): Promise<string> {
    return await signEs256Jwt({
      keyId: this.config.keyId,
      privateKeyPem: this.config.privateKeyPem,
      nowMs: this.config.now(),
      ttlSeconds: 300,
      payload: {
        iss: this.config.issuerId,
        aud: 'appstoreconnect-v1',
        bid: this.config.bundleId,
      },
    });
  }

  private async fetchAppleJson(path: string): Promise<unknown | null> {
    const origins =
      this.config.environment === 'sandbox'
        ? [APPLE_SANDBOX_API]
        : [APPLE_PROD_API, APPLE_SANDBOX_API];
    const token = await this.apiBearer();
    for (let i = 0; i < origins.length; i += 1) {
      const response = await this.config.fetch(
        `${origins[i] ?? APPLE_PROD_API}${path}`,
        { method: 'GET', headers: { Authorization: `Bearer ${token}` } }
      );
      if (response.ok) return await response.json();
      if (response.status !== 404) {
        throw new Error(
          `Apple StoreKit API returned ${String(response.status)}`
        );
      }
      if (
        i === 0 &&
        origins.length > 1 &&
        (await isAppleNotFoundFallback(response))
      ) {
        continue;
      }
      return null;
    }
    return null;
  }

  private async verifyTransaction(
    signedTransactionInfo: string
  ): Promise<DecodedAppleTx | null> {
    const payload = await this.verifyJws(signedTransactionInfo);
    if (payload === null) return null;
    const tx = parseAppleTransaction(payload);
    if (tx === null) return null;
    if (tx.bundleId !== null && tx.bundleId !== this.config.bundleId) {
      return null;
    }
    return tx;
  }

  private async readSubscriptionStatus(originalTransactionId: string): Promise<{
    readonly tx: DecodedAppleTx;
    readonly change: MembershipChange;
  } | null> {
    const body = await this.fetchAppleJson(
      `/inApps/v1/subscriptions/${encodeURIComponent(originalTransactionId)}`
    );
    const entry = findSubscriptionEntry(body, originalTransactionId);
    if (entry === null || entry.signedTransactionInfo === null) return null;
    const tx = await this.verifyTransaction(entry.signedTransactionInfo);
    if (tx === null) return null;
    const renewal =
      entry.signedRenewalInfo === null
        ? null
        : await this.verifyJws(entry.signedRenewalInfo);
    return {
      tx,
      change: toAppleMembershipChange({
        offer: this.config.offer,
        tx,
        statusCode: entry.status,
        autoRenewStatus: extractAutoRenewStatus(renewal),
        nowMs: this.config.now(),
      }),
    };
  }

  async readPaidCheckout(sessionId: string): Promise<PaidCheckout | null> {
    const body = await this.fetchAppleJson(
      `/inApps/v1/transactions/${encodeURIComponent(sessionId)}`
    );
    const signedTx = isRecord(body)
      ? readString(body, 'signedTransactionInfo')
      : null;
    if (signedTx === null) return null;
    const tx = await this.verifyTransaction(signedTx);
    if (tx === null) return null;
    const authoritative = await this.readSubscriptionStatus(
      tx.originalTransactionId
    );
    if (authoritative !== null) {
      return {
        accountId: authoritative.tx.appAccountToken ?? tx.appAccountToken,
        change: authoritative.change,
      };
    }
    return {
      accountId: tx.appAccountToken,
      change: toAppleMembershipChange({
        offer: this.config.offer,
        tx,
        statusCode: null,
        autoRenewStatus: null,
        nowMs: this.config.now(),
      }),
    };
  }

  async readMembership(
    subscriptionId: string
  ): Promise<MembershipChange | null> {
    const authoritative = await this.readSubscriptionStatus(subscriptionId);
    return authoritative?.change ?? null;
  }

  async readLiveMembership(
    customerId: string
  ): Promise<MembershipChange | null> {
    const change = await this.readMembership(customerId);
    if (change === null || change.membership.status === 'ended') return null;
    return change;
  }

  private extractNotificationData(notification: Record<string, unknown>):
    | {
        readonly kind: 'ok';
        readonly notificationType: string;
        readonly data: Record<string, unknown>;
        readonly signedTx: string;
      }
    | { readonly kind: 'ignored' | 'unverified' } {
    const notificationType = readString(notification, 'notificationType');
    const data = isRecord(notification['data']) ? notification['data'] : null;
    if (
      notificationType === null ||
      !LIFECYCLE_NOTIFICATIONS.has(notificationType) ||
      data === null
    ) {
      return { kind: 'ignored' };
    }
    const bundleId = readString(data, 'bundleId');
    if (bundleId !== null && bundleId !== this.config.bundleId) {
      return { kind: 'unverified' };
    }
    const signedTx = readString(data, 'signedTransactionInfo');
    return signedTx === null
      ? { kind: 'ignored' }
      : { kind: 'ok', notificationType, data, signedTx };
  }

  async readCallback(input: ReadCallbackInput): Promise<CallbackResult> {
    const signedPayload = extractSignedPayload(input.rawBody);
    if (signedPayload === null) return { kind: 'unverified' };
    const notification = await this.verifyJws(signedPayload);
    if (notification === null) return { kind: 'unverified' };
    const extracted = this.extractNotificationData(notification);
    if (extracted.kind !== 'ok') return extracted;
    const tx = await this.verifyTransaction(extracted.signedTx);
    if (tx === null) return { kind: 'unverified' };
    const signedRenewal = readString(extracted.data, 'signedRenewalInfo');
    const renewal =
      signedRenewal === null ? null : await this.verifyJws(signedRenewal);
    return {
      kind: 'membership',
      ...toAppleMembershipChange({
        offer: this.config.offer,
        tx,
        statusCode: notificationStatusCode(
          extracted.notificationType,
          extracted.data
        ),
        autoRenewStatus: extractAutoRenewStatus(renewal),
        nowMs: this.config.now(),
      }),
    };
  }

  async openPortal(_input: OpenPortalInput): Promise<{ readonly url: string }> {
    return { url: APPLE_MANAGE_URL };
  }

  async closeCheckouts(customerId: string): Promise<MembershipChange | null> {
    return await this.readLiveMembership(customerId);
  }

  async startCheckout(
    _input: StartCheckoutInput
  ): Promise<StartCheckoutResult> {
    throw new Error(
      'Apple StoreKit subscriptions must be initiated from the iOS app'
    );
  }

  async cancelMembership(_subscriptionId: string): Promise<void> {}

  async readPayments(
    _customerId: string
  ): Promise<readonly MembershipPayment[]> {
    return [];
  }

  async refundPayment(_paymentId: string): Promise<void> {}

  async listMemberships(
    _request: MembershipListRequest
  ): Promise<MembershipListPage> {
    return { memberships: [], cursor: null };
  }
}
