import { wrapSecureStorage } from './contract';
import type { SecureStorage } from './interface';

export function createInMemorySecureStorage(): SecureStorage {
  const values = new Map<string, string>();
  return wrapSecureStorage({
    peekItem(key: string): string | null {
      return values.get(key) ?? null;
    },
    getItem(key: string): Promise<string | null> {
      return Promise.resolve(values.get(key) ?? null);
    },
    setItem(key: string, value: string): Promise<void> {
      values.set(key, value);
      return Promise.resolve();
    },
    deleteItem(key: string): Promise<void> {
      values.delete(key);
      return Promise.resolve();
    },
  });
}
