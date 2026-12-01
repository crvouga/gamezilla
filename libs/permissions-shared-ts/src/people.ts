import { DEFAULT_BILLING_GRACE_PERIOD_MS } from '@libs/app-config-shared-ts/client-config-defaults';
import type { Facts } from '@pkgs/permissions-shared-ts/facts';

import type { AccessInputs, SubscriptionRow } from './access-facts';
import { governingSubscription, resolveAccessFacts } from './access-facts';
import type { SpacePresenceRole } from './permission-catalog';
import type { AccessIdentity } from './read-access';

export const DMN_INPUT = {
  who: 'who is asking',
  capability: 'what they want to do',
  payments: 'payments are offered',
  place: 'their place in the space',
  open: 'open spaces they host',
  today: 'rated puzzles started today',
  earlier: 'rated puzzles started before today',
  matchedToday: 'matched games begun today',
  matchedEarlier: 'matched games begun before today',
} as const;

export type CaseInput = Readonly<Record<string, unknown>>;

export type Person = 'guest' | 'free account' | 'Plus member';

export const CASE_NOW_MS = Date.parse('2026-09-19T12:00:00.000Z');

const DAY_MS = 86_400_000;

const ACCOUNT_ID = '00000000-0000-4000-8000-00000000acc0';

const GUEST_ACTOR_ID = '00000000-0000-4000-8000-000000000e57';

export const DEVICE_ID = '00000000-0000-4000-8000-0000000de71c';

function stringInput(input: CaseInput, name: string): string {
  const value = input[name];
  if (typeof value !== 'string') {
    throw new Error(`conformance: case has no "${name}"`);
  }
  return value;
}

export function countInput(input: CaseInput, name: string): number {
  const value = input[name];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`conformance: case has no count "${name}"`);
  }
  return value;
}

export function personOf(input: CaseInput): Person {
  const who = stringInput(input, DMN_INPUT.who);
  if (who === 'guest' || who === 'free account' || who === 'Plus member') {
    return who;
  }
  throw new Error(`conformance: unknown person "${who}"`);
}

export function capabilityOf(input: CaseInput): string {
  return stringInput(input, DMN_INPUT.capability);
}

export function paymentsOfferedOf(input: CaseInput): boolean {
  if (!Object.hasOwn(input, DMN_INPUT.payments)) return true;
  const payments = stringInput(input, DMN_INPUT.payments);
  if (payments === 'yes') return true;
  if (payments === 'no') return false;
  throw new Error(`conformance: unknown payments answer "${payments}"`);
}

export function spacePresenceOf(input: CaseInput): SpacePresenceRole | null {
  const place = stringInput(input, DMN_INPUT.place);
  if (place === 'host') return 'host';
  if (place === 'joined') return 'guest';
  if (place === 'not in it') return null;
  throw new Error(`conformance: unknown place "${place}"`);
}

export function membershipRowsFor(
  person: Person,
  nowMs: number
): readonly SubscriptionRow[] {
  if (person !== 'Plus member') return [];
  return [
    {
      status: 'active',
      current_period_end: new Date(nowMs + 30 * DAY_MS).toISOString(),
      cancel_at_period_end: 0,
      confirmed_at: new Date(nowMs).toISOString(),
    },
  ];
}

export function identityFor(person: Person): AccessIdentity {
  return person === 'guest'
    ? { actorId: GUEST_ACTOR_ID, accountId: null, isAnon: true }
    : { actorId: ACCOUNT_ID, accountId: ACCOUNT_ID, isAnon: false };
}

export function accessInputsFor(
  person: Person,
  at: { readonly nowMs: number; readonly paymentsOffered: boolean }
): AccessInputs {
  return {
    signedIn: person !== 'guest',
    subscription: governingSubscription(membershipRowsFor(person, at.nowMs)),
    nowMs: at.nowMs,
    graceMs: DEFAULT_BILLING_GRACE_PERIOD_MS,
    confirmedAtMs: at.nowMs,
    billingEnabled: at.paymentsOffered,
  };
}

export function factsOf(input: CaseInput, nowMs: number): Facts {
  return resolveAccessFacts(
    accessInputsFor(personOf(input), {
      nowMs,
      paymentsOffered: paymentsOfferedOf(input),
    })
  );
}
