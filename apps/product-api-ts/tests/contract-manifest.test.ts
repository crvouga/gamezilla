import { expect, test } from 'bun:test';
import {
  buildContractManifest,
  missingNames,
  readCommittedContractManifest,
} from '../scripts/contract-manifest';

const committed = readCommittedContractManifest();
const current = await buildContractManifest();

test('the manifest contains no obsolete query or mutation names', () => {
  expect(missingNames(committed, current)).toEqual([]);
});

test('contract-manifest.json records every current name', () => {
  expect(missingNames(current, committed)).toEqual([]);
});
