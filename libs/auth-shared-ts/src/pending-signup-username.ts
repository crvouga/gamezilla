const pendingUsernames = new WeakMap<object, string>();
const wrappedClients = new WeakMap<object, object>();

const MAX_WRAPPED_CLIENT_DEPTH = 32;

function owningClient(client: object): object {
  let owner = client;
  for (let depth = 0; depth < MAX_WRAPPED_CLIENT_DEPTH; depth++) {
    const inner = wrappedClients.get(owner);
    if (inner === undefined) return owner;
    owner = inner;
  }
  throw new Error(
    `pending signup client wrapper chain exceeds ${MAX_WRAPPED_CLIENT_DEPTH} links`
  );
}

export function sharePendingSignupUsername(
  wrapper: object,
  inner: object
): void {
  wrappedClients.set(wrapper, inner);
}

export function setPendingSignupUsername(
  owner: object,
  username: string
): void {
  const next = username.trim();
  if (next.length === 0) pendingUsernames.delete(owningClient(owner));
  else pendingUsernames.set(owningClient(owner), next);
}

export function peekPendingSignupUsername(
  owner: object,
  externalUserId: string | null
): string | null {
  if (externalUserId === null || externalUserId.length === 0) return null;
  return pendingUsernames.get(owningClient(owner)) ?? null;
}

export function takePendingSignupUsername(owner: object): string | null {
  const client = owningClient(owner);
  const value = pendingUsernames.get(client) ?? null;
  pendingUsernames.delete(client);
  return value;
}

export function clearPendingSignupUsername(owner: object): void {
  pendingUsernames.delete(owningClient(owner));
}
