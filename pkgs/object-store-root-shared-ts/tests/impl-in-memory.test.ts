import { describe } from 'bun:test';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { runObjectStoreContractTests } from '@pkgs/object-store-root-shared-ts/object-store-contract';

describe('ObjectStore — ObjectStoreImplInMemory (port suite)', () => {
  runObjectStoreContractTests(() => new ObjectStoreImplInMemory());
});

describe('ObjectStore — ObjectStoreImplInMemory withPrefix (port suite)', () => {
  runObjectStoreContractTests(() =>
    new ObjectStoreImplInMemory().withPrefix('test/')
  );
});
