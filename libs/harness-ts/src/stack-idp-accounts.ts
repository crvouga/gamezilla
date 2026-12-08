// @io-wall-ok network
import { harnessIdpAccountId } from './idp';

export type StackIdpOrigins = {
  readonly google: string;
  readonly apple: string;
};

export async function postStackIdpAdmin(args: {
  readonly origin: string;
  readonly path: string;
  readonly body: unknown;
}): Promise<void> {
  const response = await fetch(`${args.origin}/__admin${args.path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', connection: 'close' },
    body: JSON.stringify(args.body),
  });
  if (!response.ok) {
    throw new Error(
      `stack IdP ${args.origin}${args.path} → ${String(response.status)}: ${await response.text()}`
    );
  }
  await response.body?.cancel();
}

async function addAccount(
  origin: string,
  handle: string,
  email: string
): Promise<void> {
  const givenName = handle.charAt(0).toUpperCase() + handle.slice(1);
  await postStackIdpAdmin({
    origin,
    path: '/accounts',
    body: {
      id: harnessIdpAccountId(email),
      email,
      name: `${givenName} Tester`,
      givenName,
      familyName: 'Tester',
    },
  });
}

export async function ensureStackIdpAccounts(args: {
  readonly idpOrigins: StackIdpOrigins;
  readonly actorId: string;
  readonly email: string;
}): Promise<void> {
  const { idpOrigins, actorId, email } = args;
  const icloud = `${email.slice(0, email.indexOf('@'))}@icloud.com`;
  await addAccount(idpOrigins.google, actorId, email);
  await addAccount(idpOrigins.apple, actorId, email);
  await addAccount(idpOrigins.apple, actorId, icloud);
}
