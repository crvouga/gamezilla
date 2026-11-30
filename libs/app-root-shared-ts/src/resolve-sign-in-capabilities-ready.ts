export function resolveSignInCapabilitiesReady(args: {
  readonly isLoading: boolean;
  readonly methodsKnown: boolean;
  readonly configRowCount: number;
}): boolean {
  if (args.isLoading) return false;
  return args.methodsKnown || args.configRowCount > 0;
}
