export async function parallelMap<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const cap = Math.max(1, Math.floor(limit));
  const out = new Array<R>(items.length);
  const claims = items.entries();
  async function lane(): Promise<void> {
    for (let step = 0; step <= items.length; step += 1) {
      if (signal?.aborted === true) return;
      const claim = claims.next();
      if (claim.done === true) return;
      const [i, item] = claim.value;
      out[i] = await worker(item, i);
    }
  }
  const lanes: Promise<void>[] = [];
  const n = Math.min(cap, items.length);
  for (let i = 0; i < n; i += 1) lanes.push(lane());
  await Promise.all(lanes);
  return out;
}
