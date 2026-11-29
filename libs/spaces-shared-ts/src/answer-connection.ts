/** How long a connection check may wait on a query sweep before the action proceeds. */
export const CONNECTION_CHECK_BUDGET_MS = 3_000;

const ignore = (): undefined => undefined;

/**
 * Whether the server can be reached, without letting a sweep that never
 * finishes hold the action. A hung sweep used to leave Join on "Joining…",
 * so End never appeared and a leftover hosted space stayed live.
 *
 * The sweep waits for the server's address to answer first. Until it has,
 * the app refuses requests to it without sending them, so a sweep made
 * while the app is still opening would report a connected device offline.
 */
export async function onlineAfterRefresh(args: {
  /** Settles once the server's address has answered (or the wait is given up). */
  readonly originAnswered: (giveUp: AbortSignal) => Promise<void>;
  readonly refresh: () => Promise<void>;
  readonly online: () => boolean;
  readonly budgetMs: number;
  readonly schedule: (ms: number, run: () => void) => () => void;
}): Promise<boolean> {
  const giveUp = new AbortController();
  let cancel = (): void => undefined;
  const budget = new Promise<void>((resolve) => {
    cancel = args.schedule(args.budgetMs, resolve);
  });
  const sweep = async (): Promise<void> => {
    await args.originAnswered(giveUp.signal);
    await args.refresh();
  };
  await Promise.race([sweep().then(ignore, ignore), budget]);
  cancel();
  giveUp.abort();
  return args.online();
}
