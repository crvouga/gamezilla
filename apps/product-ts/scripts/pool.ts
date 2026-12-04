export async function parallelMap<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const cap = Math.max(1, Math.floor(limit));
  const out = new Array<R>(items.length);
  const queue = items.entries();
  async function lane(): Promise<void> {
    for (const [index, item] of queue) {
      out[index] = await worker(item, index);
    }
  }
  const lanes: Promise<void>[] = [];
  const n = Math.min(cap, items.length);
  for (let i = 0; i < n; i += 1) lanes.push(lane());
  await Promise.all(lanes);
  return out;
}
