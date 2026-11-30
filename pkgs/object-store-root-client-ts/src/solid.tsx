import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import type { ParentProps } from 'solid-js';

const ObjectStoreContext = defineContext<ObjectStore>('ObjectStore');

export type ObjectStoreProviderProps = ParentProps<{
  readonly value: ObjectStore;
}>;

export const ObjectStoreProvider: (
  props: ObjectStoreProviderProps
) => JSX.Element = ObjectStoreContext.Provider;

export function useObjectStore(): ObjectStore {
  return ObjectStoreContext.use();
}
