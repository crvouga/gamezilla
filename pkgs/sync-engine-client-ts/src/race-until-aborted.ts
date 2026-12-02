export function raceUntilAborted<T>(
  work: Promise<T>,
  signal: AbortSignal | null
): Promise<T | null> {
  if (signal?.aborted === true) {
    void work.then(
      () => undefined,
      () => undefined
    );
    return Promise.resolve(null);
  }
  if (signal === null) return work;
  return new Promise((resolve, reject) => {
    const onAbort = () => resolve(null);
    signal.addEventListener('abort', onAbort, { once: true });
    const detach = () => signal.removeEventListener('abort', onAbort);
    void work.then(
      (value) => {
        detach();
        resolve(signal.aborted ? null : value);
      },
      (error: unknown) => {
        detach();
        if (signal.aborted) resolve(null);
        else reject(error);
      }
    );
  });
}
