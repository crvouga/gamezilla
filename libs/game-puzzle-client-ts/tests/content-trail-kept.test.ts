import { expect, test } from 'bun:test';
import {
  type ContentSubject,
  decodeContentTrail,
  encodeContentTrail,
} from '@libs/puzzle-draft-client-ts/content-places';

// regression: puzzle-pack-screen-lost-on-refresh
test('an opened pack is still open after a refresh', () => {
  const open: readonly ContentSubject[] = [
    { kind: 'library' },
    { kind: 'edition', revisionId: 'garden-plots', packRevisionId: null },
  ];
  expect(decodeContentTrail('play', encodeContentTrail('play', open))).toEqual(
    open
  );
});

test('the library alone keeps nothing in the address', () => {
  expect(encodeContentTrail('play', [{ kind: 'library' }])).toBeUndefined();
});
