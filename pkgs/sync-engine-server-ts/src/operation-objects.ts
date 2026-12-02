import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';

let current: ObjectStore | null = null;

export function provideOperationObjects(objects: ObjectStore): void {
  current = objects;
}

export function getOperationObjects(): ObjectStore {
  if (current === null)
    throw new Error('operations: object storage is not available yet');
  return current;
}
