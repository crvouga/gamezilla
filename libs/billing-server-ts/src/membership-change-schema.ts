import { z } from 'zod';

const membershipStatus = z.enum([
  'incomplete',
  'trialing',
  'active',
  'delinquent',
  'ended',
]);

export const membershipChangeShape = z.object({
  provider: z.string(),
  customerId: z.string(),
  subscriptionId: z.string(),
  offerPriceKey: z.string().nullable(),
  membership: z.object({
    periodEndMs: z.number().nullable(),
    endsAtPeriodEnd: z.boolean(),
    status: membershipStatus,
  }),
  creditCents: z.number().exactOptional(),
});

export const membershipChangeSchema = membershipChangeShape;

export const nullableChangeSchema = membershipChangeSchema.nullable();

const startCheckoutResultShape = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('checkout'),
    customerId: z.string(),
    url: z.string(),
  }),
  z.object({
    kind: z.literal('live_membership'),
    customerId: z.string(),
    change: membershipChangeShape,
  }),
]);

export const portalSchema = z.object({ url: z.string() });

export const startCheckoutResultSchema = startCheckoutResultShape;
