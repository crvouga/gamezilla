export function shouldEnterOwnLiveSpace(args: {
  readonly isHost: boolean;
  readonly spaceStopped: boolean;
}): boolean {
  return args.isHost && !args.spaceStopped;
}
