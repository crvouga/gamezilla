import { AsyncLocalStorage } from 'node:async_hooks';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

const operationObjects = new AsyncLocalStorage<ObjectStore>();

export function withOperationObjects<Result>(
  objects: ObjectStore,
  run: () => Promise<Result>
): Promise<Result> {
  return operationObjects.run(objects, run);
}

export function getOperationObjects(): ObjectStore {
  const objects = operationObjects.getStore();
  if (objects === undefined)
    throw new Error('operations: object storage is not available yet');
  return objects;
}
