export function oldMemoryClientStorage(): unknown {
  let lastSeq = 0;
  let entries: unknown[] = [];
  let queue: { id: string }[] = [];
  return {
    async loadCommitted() {
      return { lastSeq, entries: [...entries] };
    },
    async saveCommitted(nextLastSeq: number, nextEntries: unknown[]) {
      lastSeq = nextLastSeq;
      entries = [...nextEntries];
    },
    async loadQueued() {
      return [...queue];
    },
    async appendQueued(cmd: { id: string }) {
      queue.push(cmd);
    },
    async removeQueued(id: string) {
      queue = queue.filter((c) => c.id !== id);
    },
  };
}
