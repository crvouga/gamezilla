export type EdgeLatency = {
  readonly ms: number;
  sleep(ms: number): Promise<void>;
};

export const NO_EDGE_LATENCY: EdgeLatency = {
  ms: 0,
  sleep: () => Promise.resolve(),
};

export type Lagged = {
  after(): Promise<void>;
  inOrder(send: () => void): void;
};

export function lagged(latency: EdgeLatency): Lagged {
  let tail: Promise<void> = Promise.resolve();
  return {
    after: () =>
      latency.ms > 0 ? latency.sleep(latency.ms) : Promise.resolve(),
    inOrder(send) {
      if (latency.ms === 0) {
        send();
        return;
      }
      const crossed = latency.sleep(latency.ms);
      tail = tail.then(async () => {
        await crossed;
        send();
      });
    },
  };
}
