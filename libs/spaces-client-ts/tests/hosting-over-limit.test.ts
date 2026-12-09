import { expect, test } from 'bun:test';
import { hostingOverLimit } from '@libs/spaces-client-ts/hosting-over-limit';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const refusedCreate = '7d1f0c2e-5b7a-4f4e-9a51-1c0b8e2f9a10';

// regression: phantom-hosting-invite-on-boot
test('an old refused create does not invite someone who hosts no space to Plus', () => {
  expect(
    hostingOverLimit({
      live: [],
      flagged: false,
      rejected: new Set([refusedCreate]),
      stopped: new Set(),
      invited: false,
    })
  ).toBe(false);
});

// regression: stale-hosting-refusal-reopens-limit-popup
test('an old refused create does not invite someone hosting one allowed space', () => {
  expect(
    hostingOverLimit({
      live: ['0b6c1a9e-8d3f-4c2a-b7e5-9f1d2c3b4a50'],
      flagged: false,
      rejected: new Set([refusedCreate]),
      stopped: new Set(),
      invited: false,
    })
  ).toBe(false);
});

test('a refused create still present as a live space invites to Plus', () => {
  expect(
    hostingOverLimit({
      live: ['0b6c1a9e-8d3f-4c2a-b7e5-9f1d2c3b4a50', refusedCreate],
      flagged: false,
      rejected: new Set([refusedCreate]),
      stopped: new Set(),
      invited: false,
    })
  ).toBe(true);
});

test('nobody who hosts no live space is ever found over the limit', async () => {
  await assertProperty(
    'no live space, no invitation',
    fc.property(
      fc.boolean(),
      fc.uniqueArray(fc.uuid()),
      fc.uniqueArray(fc.uuid()),
      fc.boolean(),
      (flagged, rejected, stopped, invited) => {
        expect(
          hostingOverLimit({
            live: [],
            flagged,
            rejected: new Set(rejected),
            stopped: new Set(stopped),
            invited,
          })
        ).toBe(false);
      }
    )
  );
});
