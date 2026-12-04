// @api-wall-ok
import { AsyncLocalStorage as NodeAsyncLocalStorage } from 'node:async_hooks';

declare global {
  var AsyncLocalStorage: typeof NodeAsyncLocalStorage | undefined;
}

if (typeof globalThis.AsyncLocalStorage !== 'function') {
  globalThis.AsyncLocalStorage = NodeAsyncLocalStorage;
}
