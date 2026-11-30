/**
 * Whether the welcome is due. A live membership that this account has not
 * dismissed yet. An ended membership, and one still loading, do not welcome
 * anyone.
 */
export function plusWelcomeDue(args: {
  readonly state: string;
  readonly welcomed: boolean;
}): boolean {
  if (args.welcomed) return false;
  return args.state === 'trialing' || args.state === 'active';
}
