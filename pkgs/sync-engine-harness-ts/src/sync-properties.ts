import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import type { SyncHarness } from './scenario-system';
import {
  inSync,
  invariantViolations,
  partitioned,
  quiet,
} from './sync-observations';

export const invariantsHold = defineProperty({
  name: 'invariants',
  check: async (s: SyncHarness) => {
    const violations = await invariantViolations(s);
    if (violations.length > 0) {
      throw new Error(violations.join('; '));
    }
  },
});

export const staysInSync = defineProperty({
  name: 'staysInSync',
  check: async (s: SyncHarness) => {
    if (!quiet(s) || partitioned(s).length > 0) return;
    for (const client of s.clients.values()) {
      if (client.connection() === 'disconnected') return;
    }
    if (!(await inSync(s))) {
      throw new Error('quiet and healed but not inSync');
    }
  },
});

export const SYNC_PROPERTY_DEFS = [invariantsHold, staysInSync] as const;
