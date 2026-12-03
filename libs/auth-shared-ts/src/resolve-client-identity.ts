export function resolveIsSignedIn(
  userId: string | null,
  token: string | null,
  isAnon: boolean
): boolean {
  return userId !== null && token !== null && !isAnon;
}

export function resolveMyId(userId: string | null): string {
  return userId ?? '';
}

export function shouldClearAccountOnExternalUserChange(
  previousExternalUserId: string | null,
  nextExternalUserId: string | null,
  isSessionSignedIn: boolean
): boolean {
  return (
    isSessionSignedIn &&
    previousExternalUserId !== null &&
    nextExternalUserId !== null &&
    previousExternalUserId !== nextExternalUserId
  );
}

export function shouldBindAnonUserAfterEnsure(
  sessionToken: string | null
): boolean {
  return sessionToken === null;
}

export function shouldClearCapabilityOnBaSignedOut(args: {
  readonly storedToken: string | null;
  readonly wasBaSignedIn: boolean;
}): boolean {
  if (args.storedToken === null) return true;
  return args.wasBaSignedIn;
}
