import { expect, test } from 'bun:test';
import { crashRecovery } from '@libs/app-root-client-ts/crash-recovery';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const DOWNLOAD_FAILURES = [
  'Failed to fetch dynamically imported module: ',
  'error loading dynamically imported module: ',
  'Importing a module script failed: ',
  'Unable to preload CSS for ',
] as const;

test('module download failures require a fresh document regardless of the asset URL', () => {
  assertProperty(
    'module-download-recovery',
    fc.property(
      fc.constantFrom(...DOWNLOAD_FAILURES),
      fc.webUrl(),
      (prefix, url) => {
        expect(crashRecovery(new TypeError(`${prefix}${url}`))).toBe('reload');
      }
    )
  );
});

test('ordinary failures keep in-place retry even when their details mention a download', () => {
  assertProperty(
    'ordinary-crash-recovery',
    fc.property(
      fc.string(),
      fc.constantFrom(...DOWNLOAD_FAILURES),
      (details, prefix) => {
        expect(
          crashRecovery(
            new Error(`Could not open screen: ${details} ${prefix}`)
          )
        ).toBe('retry');
      }
    )
  );
});
