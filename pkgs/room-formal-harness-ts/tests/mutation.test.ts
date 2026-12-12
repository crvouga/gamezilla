import { describe, expect, test } from 'bun:test';
import { type Mutant, runMutant } from '@pkgs/room-formal-harness-ts/mutants';

const hardening = {
  package: 'room-root-harness-ts',
  file: 'room-authority-hardening.test.ts',
} as const;
const authority = {
  package: 'room-root-harness-ts',
  file: 'authority-connection.test.ts',
} as const;
const contract = {
  package: 'room-root-harness-ts',
  file: 'room-server.contract.test.ts',
} as const;
const adversarial = {
  package: 'room-formal-harness-ts',
  file: 'adversarial-dst.test.ts',
} as const;
const storage = {
  package: 'room-formal-harness-ts',
  file: 'storage-conformance.test.ts',
} as const;

const MUTANTS: readonly Mutant[] = [
  {
    id: 'accept-reserved-command-ids',
    package: 'room-root-shared-ts',
    file: 'wire.ts',
    search:
      '  if (envelope === null || !isClientCommandId(envelope.id)) return null;\n',
    replace: '  if (envelope === null) return null;\n',
    killedBy: hardening,
  },
  {
    id: 'accept-reserved-command-ids-adversarial',
    package: 'room-root-shared-ts',
    file: 'wire.ts',
    search:
      '  if (envelope === null || !isClientCommandId(envelope.id)) return null;\n',
    replace: '  if (envelope === null) return null;\n',
    killedBy: adversarial,
  },
  {
    id: 'register-reserved-identity',
    package: 'room-root-server-ts',
    file: 'room-server-connections.ts',
    search: '    !isReservedRoomIdentity(actor.id),',
    replace: '    true,',
    killedBy: hardening,
  },
  {
    id: 'keep-service-grant',
    package: 'room-root-server-ts',
    file: 'room-server.ts',
    search: 'withoutServiceGrant(requested ?? NO_GRANTS)',
    replace: '(requested ?? NO_GRANTS)',
    killedBy: hardening,
  },
  {
    id: 'trust-frame-identity',
    package: 'room-root-server-ts',
    file: 'room-server.ts',
    search: '      identity === connection.actor.id,',
    replace: '      true,',
    killedBy: hardening,
  },
  {
    id: 'sync-reads-whole-log',
    package: 'room-root-server-ts',
    file: 'room-server-fanout.ts',
    search: '      args.fromSeq,\n      MAX_WELCOME_ENTRIES_PER_FRAME\n',
    replace: '      args.fromSeq\n',
    killedBy: hardening,
  },
  {
    id: 'dependent-writes-without-authority',
    package: 'room-root-server-ts',
    file: 'room-server-connections.ts',
    search: '  if (reason === null) return false;',
    replace: '  return false;',
    killedBy: authority,
  },
  {
    id: 'skip-command-dedup',
    package: 'room-root-server-ts',
    file: 'room-server-command.ts',
    search: "  if (prior !== null && conn.view.mode !== 'presence') {",
    replace: '  if (prior !== null && Boolean(0)) {',
    killedBy: contract,
  },
  {
    id: 'refuse-before-the-recorded-outcome',
    package: 'room-root-server-ts',
    file: 'room-server-command.ts',
    search:
      "  const prior = await args.storage.getDedupOutcome(args.topic, commandId);\n  if (args.connections.get(conn.id) !== conn) return;\n  if (prior !== null && conn.view.mode !== 'presence') {",
    replace:
      '  if (refuseConnectionCommand(conn, args.connections, commandId)) return;\n  const prior = await args.storage.getDedupOutcome(args.topic, commandId);\n  if (args.connections.get(conn.id) !== conn) return;\n  if (prior !== null) {',
    killedBy: hardening,
  },
  {
    id: 'storage-commits-over-a-refusal',
    package: 'room-adapter-durable-object-shared-ts',
    file: 'storage.ts',
    search: '    if (decided !== null)\n      throw new Error(',
    replace: '    if (Boolean(0))\n      throw new Error(',
    killedBy: storage,
  },
];

describe('removing a safety check makes verification fail', () => {
  for (const mutant of MUTANTS) {
    test(`mutant ${mutant.id} is killed`, () => {
      const run = runMutant(mutant);
      expect(run.output).not.toContain('Cannot find module');
      expect(run.output).toContain('(fail)');
      expect({ id: mutant.id, killed: run.killed }).toEqual({
        id: mutant.id,
        killed: true,
      });
    }, 180_000);
  }
});
