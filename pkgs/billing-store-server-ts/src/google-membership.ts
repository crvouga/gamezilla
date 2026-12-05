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
import { signRs256Jwt, timingSafeEqualStrings } from './store-jwt';
import {
  isRecord,
  readNumber,
  readString,
  resolveOfferPriceKey,
} from './store-offer-map';

export const GOOGLE_PROVIDER = 'google';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_PLAY_API = 'https://androidpublisher.googleapis.com';
const ANDROID_PUBLISHER_SCOPE =
  'https://www.googleapis.com/auth/androidpublisher';

export type GoogleServiceAccount = {
  readonly clientEmail: string;
  readonly privateKey: string;
  readonly tokenUri?: string;
};

export type GoogleMembershipConfig = {
  readonly packageName: string;
  readonly serviceAccount: GoogleServiceAccount;
  readonly pubsubVerificationToken: string | null;
  readonly offer: PlusMembershipOffer;
  readonly now: () => number;
  readonly fetch: MembershipProviderFetch;
};

export function parseGoogleServiceAccount(raw: string): GoogleServiceAccount {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) throw new Error('Invalid Google service account JSON');
  const clientEmail = readString(parsed, 'client_email');
  const privateKey = readString(parsed, 'private_key');
  const tokenUri = readString(parsed, 'token_uri');
  if (clientEmail === null || privateKey === null) {
    throw new Error(
      'Google service account JSON requires client_email and private_key'
    );
  }
  return tokenUri === null
    ? { clientEmail, privateKey }
    : { clientEmail, privateKey, tokenUri };
}

type GoogleSubscriptionLineItem = {
  readonly productId: string | null;
  readonly expiryMs: number | null;
  readonly autoRenewing: boolean;
  readonly inTrial: boolean;
};

function readLineItem(
  body: Record<string, unknown>
): GoogleSubscriptionLineItem {
  const items = Array.isArray(body['lineItems']) ? body['lineItems'] : [];
  const first = items.find(isRecord);
  if (!first) {
    return {
      productId: null,
      expiryMs: null,
      autoRenewing: false,
      inTrial: false,
    };
  }
  const expiryRaw = readString(first, 'expiryTime');
  const parsedExpiry = expiryRaw === null ? Number.NaN : Date.parse(expiryRaw);
  const autoRenewingPlan = isRecord(first['autoRenewingPlan'])
    ? first['autoRenewingPlan']
    : null;
  const offerDetails = isRecord(first['offerDetails'])
    ? first['offerDetails']
    : null;
  const offerTags =
    offerDetails !== null && Array.isArray(offerDetails['offerTags'])
      ? offerDetails['offerTags']
      : [];
  return {
    productId: readString(first, 'productId'),
    expiryMs: Number.isFinite(parsedExpiry) ? parsedExpiry : null,
    autoRenewing: autoRenewingPlan?.['autoRenewEnabled'] === true,
    inTrial: offerTags.some(
      (tag) => typeof tag === 'string' && tag.toLowerCase().includes('trial')
    ),
  };
}

function activeGoogleStatus(
  lineItem: GoogleSubscriptionLineItem
): MembershipStatus {
  return lineItem.inTrial ? 'trialing' : 'active';
}

function mapGoogleState(args: {
  readonly state: string | null;
  readonly lineItem: GoogleSubscriptionLineItem;
  readonly nowMs: number;
}): { readonly status: MembershipStatus; readonly endsAtPeriodEnd: boolean } {
  if (
    args.state === 'SUBSCRIPTION_STATE_ACTIVE' ||
    args.state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'
  ) {
    return {
      status: activeGoogleStatus(args.lineItem),
      endsAtPeriodEnd: !args.lineItem.autoRenewing,
    };
  }
  if (
    args.state === 'SUBSCRIPTION_STATE_ON_HOLD' ||
    args.state === 'SUBSCRIPTION_STATE_PAUSED'
  ) {
    return { status: 'delinquent', endsAtPeriodEnd: false };
  }
  if (args.state === 'SUBSCRIPTION_STATE_CANCELED') {
    const stillActive =
      args.lineItem.expiryMs !== null && args.lineItem.expiryMs > args.nowMs;
    return stillActive
      ? { status: activeGoogleStatus(args.lineItem), endsAtPeriodEnd: true }
      : { status: 'ended', endsAtPeriodEnd: false };
  }
  if (args.state === 'SUBSCRIPTION_STATE_PENDING') {
    return { status: 'incomplete', endsAtPeriodEnd: false };
  }
  return { status: 'ended', endsAtPeriodEnd: false };
}

function readExternalAccountId(body: Record<string, unknown>): string | null {
  const ext = isRecord(body['externalAccountIdentifiers'])
    ? body['externalAccountIdentifiers']
    : null;
  return ext === null ? null : readString(ext, 'obfuscatedExternalAccountId');
}

function decodePubSubNotification(
  rawBody: string
):
  | { readonly kind: 'ok'; readonly notification: Record<string, unknown> }
  | { readonly kind: 'ignored' | 'unverified' } {
  let envelope: unknown;
  try {
    envelope = JSON.parse(rawBody);
  } catch {
    return { kind: 'unverified' };
  }
  const message =
    isRecord(envelope) && isRecord(envelope['message'])
      ? envelope['message']
      : null;
  const encoded = message === null ? null : readString(message, 'data');
  if (encoded === null) return { kind: 'ignored' };
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(encoded, 'base64').toString('utf8')
    );
    return isRecord(parsed)
      ? { kind: 'ok', notification: parsed }
      : { kind: 'ignored' };
  } catch {
    return { kind: 'unverified' };
  }
}

function isAuthorizedPubSub(
  headers: Headers,
  expected: string | null
): boolean {
  if (expected === null) return false;
  const auth = headers.get('authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  return timingSafeEqualStrings(bearer, expected);
}

function extractRtdnToken(
  notification: Record<string, unknown>,
  expectedPackage: string
):
  | { readonly kind: 'ok'; readonly token: string }
  | { readonly kind: 'ignored' | 'unverified' } {
  const pkg = readString(notification, 'packageName');
  if (pkg !== null && pkg !== expectedPackage) return { kind: 'unverified' };
  const sub = isRecord(notification['subscriptionNotification'])
    ? notification['subscriptionNotification']
    : null;
  const token = sub === null ? null : readString(sub, 'purchaseToken');
  return token === null ? { kind: 'ignored' } : { kind: 'ok', token };
}

export class GoogleMembershipBilling implements MembershipBilling {
  readonly provider = GOOGLE_PROVIDER;
  private cachedToken: {
    readonly value: string;
    readonly expiresAtMs: number;
  } | null = null;

  constructor(private readonly config: GoogleMembershipConfig) {}

  private async accessToken(): Promise<string> {
    const nowMs = this.config.now();
    if (
      this.cachedToken !== null &&
      nowMs < this.cachedToken.expiresAtMs - 60_000
    ) {
      return this.cachedToken.value;
    }
    const tokenUri = this.config.serviceAccount.tokenUri ?? GOOGLE_TOKEN_URL;
    const assertion = await signRs256Jwt({
      privateKeyPem: this.config.serviceAccount.privateKey,
      nowMs,
      ttlSeconds: 3600,
      payload: {
        iss: this.config.serviceAccount.clientEmail,
        scope: ANDROID_PUBLISHER_SCOPE,
        aud: tokenUri,
      },
    });
    const response = await this.config.fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    if (!response.ok) {
      throw new Error(
        `Google OAuth token request returned ${String(response.status)}`
      );
    }
    const json: unknown = await response.json();
    const accessToken = isRecord(json)
      ? readString(json, 'access_token')
      : null;
    const expiresIn = isRecord(json) ? readNumber(json, 'expires_in') : null;
    if (accessToken === null) {
      throw new Error('Google OAuth token response missing access_token');
    }
    this.cachedToken = {
      value: accessToken,
      expiresAtMs: nowMs + (expiresIn ?? 3600) * 1000,
    };
    return accessToken;
  }

  private async fetchSubscriptionV2(
    purchaseToken: string
  ): Promise<Record<string, unknown> | null> {
    const token = await this.accessToken();
    const url = `${GOOGLE_PLAY_API}/androidpublisher/v3/applications/${encodeURIComponent(this.config.packageName)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`;
    const response = await this.config.fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) {
      throw new Error(
        `Google Play subscriptionsv2 API returned ${String(response.status)}`
      );
    }
    const body: unknown = await response.json();
    return isRecord(body) ? body : null;
  }

  private async acknowledgeIfPending(
    body: Record<string, unknown>,
    productId: string | null,
    purchaseToken: string
  ): Promise<void> {
    if (
      productId === null ||
      readString(body, 'acknowledgementState') !==
        'ACKNOWLEDGEMENT_STATE_PENDING'
    ) {
      return;
    }
    const token = await this.accessToken();
    const url = `${GOOGLE_PLAY_API}/androidpublisher/v3/applications/${encodeURIComponent(this.config.packageName)}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`;
    const response = await this.config.fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    if (!response.ok && response.status !== 204) {
      throw new Error(
        `Google Play acknowledge returned ${String(response.status)}`
      );
    }
  }

  private toMembershipChange(
    purchaseToken: string,
    body: Record<string, unknown>
  ): MembershipChange {
    const lineItem = readLineItem(body);
    const mapped = mapGoogleState({
      state: readString(body, 'subscriptionState'),
      lineItem,
      nowMs: this.config.now(),
    });
    return {
      provider: GOOGLE_PROVIDER,
      customerId: purchaseToken,
      subscriptionId: purchaseToken,
      offerPriceKey: resolveOfferPriceKey(
        this.config.offer,
        lineItem.productId
      ),
      membership: {
        status: mapped.status,
        periodEndMs: lineItem.expiryMs,
        endsAtPeriodEnd: mapped.endsAtPeriodEnd,
      },
    };
  }

  async readPaidCheckout(sessionId: string): Promise<PaidCheckout | null> {
    const body = await this.fetchSubscriptionV2(sessionId);
    if (body === null) return null;
    const lineItem = readLineItem(body);
    await this.acknowledgeIfPending(body, lineItem.productId, sessionId);
    return {
      accountId: readExternalAccountId(body),
      change: this.toMembershipChange(sessionId, body),
    };
  }

  async readMembership(
    subscriptionId: string
  ): Promise<MembershipChange | null> {
    const body = await this.fetchSubscriptionV2(subscriptionId);
    return body === null ? null : this.toMembershipChange(subscriptionId, body);
  }

  async readLiveMembership(
    customerId: string
  ): Promise<MembershipChange | null> {
    const change = await this.readMembership(customerId);
    if (change === null || change.membership.status === 'ended') return null;
    return change;
  }

  async readCallback(input: ReadCallbackInput): Promise<CallbackResult> {
    if (
      !isAuthorizedPubSub(input.headers, this.config.pubsubVerificationToken)
    ) {
      return { kind: 'unverified' };
    }
    const decoded = decodePubSubNotification(input.rawBody);
    if (decoded.kind !== 'ok') return decoded;
    const extracted = extractRtdnToken(
      decoded.notification,
      this.config.packageName
    );
    if (extracted.kind !== 'ok') return extracted;
    const change = await this.readMembership(extracted.token);
    return change === null
      ? { kind: 'ignored' }
      : { kind: 'membership', ...change };
  }

  async openPortal(_input: OpenPortalInput): Promise<{ readonly url: string }> {
    return {
      url: `https://play.google.com/store/account/subscriptions?package=${encodeURIComponent(this.config.packageName)}`,
    };
  }

  async closeCheckouts(customerId: string): Promise<MembershipChange | null> {
    return await this.readLiveMembership(customerId);
  }

  async startCheckout(
    _input: StartCheckoutInput
  ): Promise<StartCheckoutResult> {
    throw new Error(
      'Google Play subscriptions must be initiated from the Android app'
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
