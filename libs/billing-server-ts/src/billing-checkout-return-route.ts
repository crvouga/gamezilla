import { zValidator } from '@hono/zod-validator';
import { paidCheckoutSource } from '@pkgs/billing-root-shared-ts/membership-source';
import type { MembershipProviders } from '@pkgs/billing-root-shared-ts/providers';
import { readableSource } from '@pkgs/notification-adapter-shared-ts/authoritative-source';
import type {
  NotificationReading,
  NotificationReceipt,
  NotificationReply,
} from '@pkgs/notification-adapter-shared-ts/notification-route';
import { defineNotificationRoute } from '@pkgs/notification-adapter-shared-ts/notification-route';
import { Hono } from 'hono';
import { z } from 'zod';
import type {
  CheckoutReturnHint,
  ConfirmPaidCheckoutResult,
  ReconcileCheckoutReturn,
} from './confirm-paid-checkout';

export type BillingCheckoutReturnAdapterDeps = {
  readonly billing: MembershipProviders | null;
  readonly reconcile: ReconcileCheckoutReturn;
};

const returnBodySchema = z.object({
  sessionId: z.string().min(1).max(255),
});

function parsedJson(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody);
  } catch {
    return null;
  }
}

async function readCheckoutReturn(
  billing: MembershipProviders | null,
  receipt: NotificationReceipt
): Promise<NotificationReading<CheckoutReturnHint>> {
  const body = returnBodySchema.safeParse(parsedJson(receipt.rawBody));
  if (!body.success) {
    return {
      kind: 'reply',
      reply: { status: 400, body: { error: 'Invalid checkout return' } },
    };
  }
  if (billing === null) {
    return {
      kind: 'reply',
      reply: { status: 503, body: { error: 'Billing is not configured' } },
    };
  }
  return {
    kind: 'hint',
    hint: {
      request: receipt.request,
      provider: billing.checkout,
      sessionId: body.data.sessionId,
    },
  };
}

function replyTo(outcome: ConfirmPaidCheckoutResult): NotificationReply {
  if (outcome.kind === 'unavailable') {
    return {
      status: 503,
      body: {
        error: 'Billing provider unavailable',
        code: 'provider_unavailable',
      },
    };
  }
  if (outcome.kind === 'taken') {
    return {
      status: 409,
      body: { error: 'Billing customer belongs to another account' },
    };
  }
  return { status: 200, body: { confirmed: outcome.kind === 'confirmed' } };
}

export class BillingCheckoutReturnRoutes {
  constructor(private readonly deps: BillingCheckoutReturnAdapterDeps) {}

  build(): Hono {
    const { billing, reconcile } = this.deps;
    return new Hono().post(
      '/billing/checkout/return',
      zValidator('json', returnBodySchema),
      defineNotificationRoute({
        name: 'checkout return',
        source: readableSource(paidCheckoutSource(billing)),
        read: (receipt) => readCheckoutReturn(billing, receipt),
        reconcile,
        reply: replyTo,
      })
    );
  }
}
