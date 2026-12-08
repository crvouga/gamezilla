export interface SecureStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
  peekItem?(key: string): string | null;
  subscribe?(listener: (key: string) => void): () => void;
}
