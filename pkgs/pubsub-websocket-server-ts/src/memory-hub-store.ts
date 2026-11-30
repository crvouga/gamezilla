import type { HubStore } from './hub';

/** A hub store in memory: the localhost stack, and tests. */
export function createMemoryHubStore(): HubStore {
  const entries = new Map<string, unknown>();
  return {
    get: async (key) => entries.get(key),
    put: async (values) => {
      for (const [key, value] of Object.entries(values))
        entries.set(key, value);
    },
    delete: async (keys) => {
      for (const key of keys) entries.delete(key);
    },
    keys: async (prefix) =>
      [...entries.keys()].filter((key) => key.startsWith(prefix)).sort(),
  };
}
