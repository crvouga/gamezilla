// @io-wall-ok network
import { harnessIdpAccountId } from './idp';

export type StackIdpOrigins = {
  readonly google: string;
  readonly apple: string;
};

async function addAccount(
  origin: string,
  handle: string,
  email: string
): Promise<void> {
  const givenName = handle.charAt(0).toUpperCase() + handle.slice(1);
  const response = await fetch(`${origin}/__admin/accounts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', connection: 'close' },
    body: JSON.stringify({
      id: harnessIdpAccountId(email),
      email,
      name: `${givenName} Tester`,
      givenName,
      familyName: 'Tester',
    }),
  });
  if (!response.ok) {
    throw new Error(
      `stack IdP ${origin}: adding ${email} failed (${String(response.status)}: ${await response.text()})`
    );
  }
  await response.body?.cancel();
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
