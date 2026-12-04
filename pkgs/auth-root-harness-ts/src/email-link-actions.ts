import type { EmailLinkMail } from '@pkgs/auth-inhouse-server-ts/email-link-delivery';
import type { SignInMethodId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { isOauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import sql from '@pkgs/sql-root-shared-ts/sql';

import { signOutFlow } from './account-flows';
import { openEmailLinkFlow, requestEmailLinkFlow } from './email-link-flows';
import { mailboxAddress } from './model';
import type { AuthSurface } from './types';
import { requireActor } from './types';

export type EmailLinkArgs = {
  readonly clientId: string;
  readonly email: string;
};

function mailedTo(s: AuthSurface, email: string): EmailLinkMail {
  const mail = s.store.inbox.latest(email);
  if (mail === null) throw new Error(`no sign-in link was mailed to ${email}`);
  return mail;
}

export const requestEmailLink = defineAction({
  name: 'requestEmailLink',
  pool: false,
  act: async (s: AuthSurface, args: EmailLinkArgs) => {
    const actor = requireActor(s.clients, args.clientId);
    await requestEmailLinkFlow(s, actor, { email: args.email, prove: false });
  },
});

export const requestEmailLinkAsProof = defineAction({
  name: 'requestEmailLinkAsProof',
  pool: false,
  act: async (s: AuthSurface, args: EmailLinkArgs) => {
    const actor = requireActor(s.clients, args.clientId);
    await requestEmailLinkFlow(s, actor, { email: args.email, prove: true });
  },
});

export const openEmailLink = defineAction({
  name: 'openEmailLink',
  pool: false,
  act: async (s: AuthSurface, args: EmailLinkArgs) => {
    const actor = requireActor(s.clients, args.clientId);
    await openEmailLinkFlow(s, actor, mailedTo(s, args.email));
  },
});

export const openEmailLinkNumber = defineAction({
  name: 'openEmailLinkNumber',
  pool: false,
  act: async (
    s: AuthSurface,
    args: { readonly clientId: string; readonly number: number }
  ) => {
    const mail = s.store.inbox.all()[args.number - 1];
    if (mail === undefined) {
      throw new Error(`no sign-in link number ${String(args.number)}`);
    }
    await openEmailLinkFlow(s, requireActor(s.clients, args.clientId), mail);
  },
});

export const setupEmailAccount = defineAction({
  name: 'setupEmailAccount',
  pool: false,
  act: async (s: AuthSurface, args: EmailLinkArgs) => {
    const actor = requireActor(s.clients, args.clientId);
    await requestEmailLinkFlow(s, actor, { email: args.email, prove: false });
    await openEmailLinkFlow(s, actor, mailedTo(s, args.email));
    await signOutFlow(s, actor);
  },
});

export const setMailAvailable = defineAction({
  name: 'setMailAvailable',
  pool: false,
  act: (s: AuthSurface, available: boolean) => {
    s.store.mail.available = available;
  },
});

export const startSigningIn = defineAction({
  name: 'startSigningIn',
  pool: false,
  act: async (s: AuthSurface, clientId: string) => {
    const actor = requireActor(s.clients, clientId);
    actor.offered = await signInMethodsOffered(s);
  },
});

export function emailLinksMailed(s: AuthSurface): readonly EmailLinkMail[] {
  return s.store.inbox.all();
}

export function latestEmailLink(
  s: AuthSurface,
  email: string
): EmailLinkMail | null {
  return s.store.inbox.latest(email);
}

export async function emailAccount(
  s: AuthSurface,
  email: string
): Promise<string | null> {
  const address = mailboxAddress(email);
  if (address === null) return null;
  const rows = await s.store.sql.query(sql<{ user_id: string }>`
    SELECT user_id FROM idp_accounts
    WHERE provider = ${'email'} AND provider_user_id = ${address}
    LIMIT 1
  `);
  return rows[0]?.user_id ?? null;
}

function providerIdsOf(body: object): string[] {
  if (!('providers' in body) || !Array.isArray(body.providers)) return [];
  return body.providers.filter((id): id is string => typeof id === 'string');
}

function providersBodyOf(body: unknown): {
  readonly providerIds: string[];
  readonly emailLinks: boolean;
} {
  if (typeof body !== 'object' || body === null) {
    return { providerIds: [], emailLinks: false };
  }
  return {
    providerIds: providerIdsOf(body),
    emailLinks: 'emailLinks' in body && body.emailLinks === true,
  };
}

export async function signInMethodsOffered(
  s: AuthSurface
): Promise<SignInMethodId[]> {
  const res = await s.store.fetch('/auth/providers');
  const body: unknown = await res.json();
  const { providerIds, emailLinks } = providersBodyOf(body);
  return [
    ...providerIds.filter(isOauthProviderId),
    ...(emailLinks ? (['email'] as const) : []),
  ];
}

export function signInMethodsOfferedTo(
  s: AuthSurface,
  clientId: string
): readonly SignInMethodId[] | null {
  return requireActor(s.clients, clientId).offered;
}
