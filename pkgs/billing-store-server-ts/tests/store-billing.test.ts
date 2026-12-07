// @io-wall-ok random
import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { CONTRACT_OFFER } from '@pkgs/billing-root-shared-ts/contract-fixtures';
import { AppleMembershipBilling } from '@pkgs/billing-store-server-ts/apple-membership';
import { GoogleMembershipBilling } from '@pkgs/billing-store-server-ts/google-membership';
import { timingSafeEqualStrings } from '@pkgs/billing-store-server-ts/store-jwt';

const { privateKey: ecPrivateKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const { privateKey: rsaPrivateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const NOW_MS = 1_750_000_000_000;
const FUTURE_MS = NOW_MS + 30 * 86_400_000;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeAppleBilling(args: {
  readonly jwsMap: Readonly<Record<string, Record<string, unknown>>>;
  readonly fetch: (input: RequestInfo | URL) => Promise<Response>;
}): AppleMembershipBilling {
  return new AppleMembershipBilling({
    keyId: 'KEY1234567',
    issuerId: 'issuer-uuid',
    privateKeyPem: ecPrivateKey,
    bundleId: 'app.exampleproduct.mobile',
    offer: CONTRACT_OFFER,
    now: () => NOW_MS,
    verifyJws: async (jws) => args.jwsMap[jws] ?? null,
    fetch: args.fetch,
  });
}

function makeGoogleBilling(onAck: () => void): GoogleMembershipBilling {
  return new GoogleMembershipBilling({
    packageName: 'app.exampleproduct.mobile',
    serviceAccount: {
      clientEmail: 'billing@exampleproduct.iam.gserviceaccount.com',
      privateKey: rsaPrivateKey,
    },
    pubsubVerificationToken: 'rtdn-secret-token',
    offer: CONTRACT_OFFER,
    now: () => NOW_MS,
    fetch: async (input) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse({ access_token: 'ya29.test', expires_in: 3600 });
      }
      if (url.endsWith(':acknowledge')) {
        onAck();
        return new Response(null, { status: 204 });
      }
      if (url.includes('/purchases/subscriptionsv2/tokens/tok_abc')) {
        return jsonResponse({
          subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
          acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
          externalAccountIdentifiers: {
            obfuscatedExternalAccountId: 'acc-999',
          },
          lineItems: [
            {
              productId: 'subscription_monthly',
              expiryTime: new Date(FUTURE_MS).toISOString(),
              autoRenewingPlan: { autoRenewEnabled: true },
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    },
  });
}

test('AppleMembershipBilling verifies purchase with sandbox fallback', async () => {
  const calls: string[] = [];
  const billing = makeAppleBilling({
    jwsMap: {
      'tx-jws': {
        originalTransactionId: 'orig_1001',
        productId: 'subscription_monthly',
        bundleId: 'app.exampleproduct.mobile',
        expiresDate: FUTURE_MS,
        appAccountToken: 'acc-123',
      },
      'ren-jws': { autoRenewStatus: 1 },
    },
    fetch: async (input) => {
      const url = String(input);
      calls.push(url);
      if (
        url.startsWith(
          'https://api.storekit.itunes.apple.com/inApps/v1/transactions/'
        )
      ) {
        return jsonResponse({ errorCode: 4040010 }, 404);
      }
      if (url.includes('/inApps/v1/transactions/tx_55')) {
        return jsonResponse({ signedTransactionInfo: 'tx-jws' });
      }
      return jsonResponse({
        data: [
          {
            lastTransactions: [
              {
                originalTransactionId: 'orig_1001',
                status: 1,
                signedTransactionInfo: 'tx-jws',
                signedRenewalInfo: 'ren-jws',
              },
            ],
          },
        ],
      });
    },
  });

  const paid = await billing.readPaidCheckout('tx_55');
  expect(paid?.accountId).toBe('acc-123');
  expect(paid?.change.offerPriceKey).toBe('subscription_monthly');
  expect(paid?.change.membership.status).toBe('active');
  expect(
    calls.some((u) => u.includes('storekit-sandbox.itunes.apple.com'))
  ).toBe(true);
});

test('AppleMembershipBilling handles ASSN v2 cancel, refund, and rejects forged JWS', async () => {
  const billing = makeAppleBilling({
    jwsMap: {
      'payload-cancel': {
        notificationType: 'DID_CHANGE_RENEWAL_STATUS',
        data: {
          bundleId: 'app.exampleproduct.mobile',
          status: 1,
          signedTransactionInfo: 'tx-active',
          signedRenewalInfo: 'ren-off',
        },
      },
      'payload-refund': {
        notificationType: 'REFUND',
        data: {
          bundleId: 'app.exampleproduct.mobile',
          signedTransactionInfo: 'tx-revoked',
          signedRenewalInfo: 'ren-off',
        },
      },
      'tx-active': {
        originalTransactionId: 'orig_2002',
        productId: 'subscription_yearly',
        bundleId: 'app.exampleproduct.mobile',
        expiresDate: FUTURE_MS,
      },
      'tx-revoked': {
        originalTransactionId: 'orig_2002',
        productId: 'subscription_yearly',
        bundleId: 'app.exampleproduct.mobile',
        expiresDate: FUTURE_MS,
        revocationDate: NOW_MS,
      },
      'ren-off': { autoRenewStatus: 0 },
    },
    fetch: async () => jsonResponse({}, 500),
  });

  const canceled = await billing.readCallback({
    headers: new Headers(),
    rawBody: JSON.stringify({ signedPayload: 'payload-cancel' }),
  });
  expect(canceled.kind).toBe('membership');
  if (canceled.kind === 'membership') {
    expect(canceled.membership.endsAtPeriodEnd).toBe(true);
    expect(canceled.offerPriceKey).toBe('subscription_yearly');
  }

  const refunded = await billing.readCallback({
    headers: new Headers(),
    rawBody: JSON.stringify({ signedPayload: 'payload-refund' }),
  });
  expect(refunded.kind).toBe('membership');
  if (refunded.kind === 'membership') {
    expect(refunded.membership.status).toBe('ended');
  }

  const invalid = await billing.readCallback({
    headers: new Headers(),
    rawBody: JSON.stringify({ signedPayload: 'forged-jws' }),
  });
  expect(invalid).toEqual({ kind: 'unverified' });
});

test('GoogleMembershipBilling verifies purchase, acknowledges, and handles RTDN callbacks', async () => {
  let acknowledged = false;
  const billing = makeGoogleBilling(() => {
    acknowledged = true;
  });

  const paid = await billing.readPaidCheckout('tok_abc');
  expect(acknowledged).toBe(true);
  expect(paid?.accountId).toBe('acc-999');
  expect(paid?.change.offerPriceKey).toBe('subscription_monthly');
  expect(paid?.change.membership.status).toBe('active');

  const rtdnData = Buffer.from(
    JSON.stringify({
      packageName: 'app.exampleproduct.mobile',
      subscriptionNotification: {
        notificationType: 2,
        purchaseToken: 'tok_abc',
      },
    })
  ).toString('base64');
  const cb = await billing.readCallback({
    headers: new Headers({ Authorization: 'Bearer rtdn-secret-token' }),
    rawBody: JSON.stringify({ message: { data: rtdnData } }),
  });
  expect(cb.kind).toBe('membership');

  const badAuth = await billing.readCallback({
    headers: new Headers({ Authorization: 'Bearer wrong-token' }),
    rawBody: JSON.stringify({ message: { data: rtdnData } }),
  });
  expect(badAuth).toEqual({ kind: 'unverified' });
  expect(timingSafeEqualStrings('abc', 'abc')).toBe(true);
  expect(timingSafeEqualStrings('abc', 'abd')).toBe(false);
});

test('AppleMembershipBilling normalizes uppercase StoreKit UUID appAccountToken', async () => {
  const billing = makeAppleBilling({
    jwsMap: {
      'tx-uuid': {
        originalTransactionId: 'orig_3003',
        productId: 'subscription_monthly',
        bundleId: 'app.exampleproduct.mobile',
        expiresDate: FUTURE_MS,
        appAccountToken: '550E8400-E29B-41D4-A716-446655440000',
      },
    },
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('/inApps/v1/transactions/tx_uuid')) {
        return jsonResponse({ signedTransactionInfo: 'tx-uuid' });
      }
      return jsonResponse({}, 404);
    },
  });

  const paid = await billing.readPaidCheckout('tx_uuid');
  expect(paid?.accountId).toBe('550e8400-e29b-41d4-a716-446655440000');
});
