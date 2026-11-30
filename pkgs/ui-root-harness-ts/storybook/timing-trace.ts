// @io-wall-ok

export const timingTrace = {
  mode: 'on',
  snapshots: false,
  screenshots: true,
  sources: true,
} as const;

export const TRACE_SNAPSHOT_GLOBAL_PREFIX = '__playwright_snapshot_streamer_';

export function refuseTraceSnapshots() {
  const snapshotter = Object.keys(window).find((key) =>
    key.startsWith('__playwright_snapshot_streamer_')
  );
  if (snapshotter)
    throw new Error(
      `Playwright trace DOM snapshots (${snapshotter}) run on this page's main thread and would be timed as the game's work; record this suite with timingTrace from storybook/timing-trace.ts`
    );
}
