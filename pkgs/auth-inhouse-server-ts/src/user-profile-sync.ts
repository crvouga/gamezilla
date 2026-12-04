import type { IdentityRepository, IdentityRow } from './identity-repository';
import type { IdpRepository } from './idp-repository';

function firstLinkedValue<Row>(
  rows: readonly Row[],
  valueOf: (row: Row) => string | null
): string | null {
  for (const row of rows) {
    const value = valueOf(row);
    if (value !== null) return value;
  }
  return null;
}

function linkedEmail(rows: readonly IdentityRow[]): string | null {
  const verified = rows.find(
    (row) => row.email !== null && row.emailVerified && !row.isPrivateEmail
  );
  return verified?.email ?? firstLinkedValue(rows, (row) => row.email);
}

export async function syncUserProfile(args: {
  readonly users: IdpRepository;
  readonly identities: IdentityRepository;
  readonly userId: string;
}): Promise<void> {
  const user = await args.users.findUserById(args.userId);
  if (user === null) return;
  const rows = await args.identities.listForUser(args.userId);
  const email = linkedEmail(rows);
  const name = user.name ?? firstLinkedValue(rows, (row) => row.name);
  const image = user.image ?? firstLinkedValue(rows, (row) => row.picture);
  if (email === user.email && name === user.name && image === user.image)
    return;
  await args.users.updateUserProfile({ id: user.id, email, name, image });
}
