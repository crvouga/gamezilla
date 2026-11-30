export function shouldEnterOwnLiveSpace(args: {
  readonly isHost: boolean;
  readonly spaceEnded: boolean;
}): boolean {
  return args.isHost && !args.spaceEnded;
}
