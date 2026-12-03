export const CONNECTION_CHECK_BUDGET_MS = 3_000;

const ignore = (): undefined => undefined;

export async function onlineAfterRefresh(args: {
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
