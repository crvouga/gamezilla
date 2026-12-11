import type { Mutant } from './mutants';

const fencing = (pattern: string) => ({
  file: 'delivery-fencing.test.ts',
  pattern,
});

export const SOURCE_MUTANTS: readonly Mutant[] = [
  {
    id: 'lock-no-token',
    file: 'delivery-claim.ts',
    search:
      '      AND claimed_until = ${claim.claimed_until}\n      AND available_at <= ${nowIso}\n',
    replace: '      AND available_at <= ${nowIso}\n',
    model: 'delivery-mutant-lock-no-token.cfg',
    killedBy: fencing('cannot lock the delivery'),
  },
  {
    id: 'lock-no-processed',
    file: 'delivery-claim.ts',
    search: 'AND attempts = ${claim.attempts} AND processed_at IS NULL',
    replace: 'AND attempts = ${claim.attempts}',
    model: 'delivery-mutant-lock-no-processed.cfg',
    killedBy: fencing('never locked to run twice'),
  },
  {
    id: 'lock-no-due',
    file: 'delivery-claim.ts',
    search:
      '      AND claimed_until = ${claim.claimed_until}\n      AND available_at <= ${nowIso}\n',
    replace: '      AND claimed_until = ${claim.claimed_until}\n',
    model: 'delivery-mutant-lock-no-due.cfg',
    killedBy: fencing('not locked early'),
  },
  {
    id: 'lease-ignores-leases',
    file: 'delivery-claim.ts',
    search: 'sql`(claimed_until IS NULL OR claimed_until <= ${nowIso})`',
    replace: 'sql`(${nowIso} = ${nowIso})`',
    model: 'delivery-mutant-lease-no-recheck.cfg',
    killedBy: {
      file: 'delivery-lease.test.ts',
      pattern: 'leaves the running drain its claimed deliveries',
    },
  },
  {
    id: 'lease-never-expires',
    file: 'delivery-claim.ts',
    search: 'sql`(claimed_until IS NULL OR claimed_until <= ${nowIso})`',
    replace: 'sql`(claimed_until IS NULL OR ${nowIso} IS NULL)`',
    model: 'delivery-mutant-lease-never-expires.cfg',
    killedBy: {
      file: 'delivery-lease.test.ts',
      pattern: 'wait out its lease, then run once',
    },
  },
  {
    id: 'reschedule-no-token',
    file: 'reschedule-conflict.ts',
    search: '           AND claimed_until = ${claim.claimed_until}\n',
    replace: '',
    model: 'delivery-mutant-reschedule-no-token.cfg',
    killedBy: fencing('cannot reschedule the delivery'),
  },
  {
    id: 'release-no-token',
    file: 'delivery-claim.ts',
    search:
      "       AND claimed_until = ${present(claims[0], 'claims[0]').claimed_until}\n",
    replace: '',
    model: 'delivery-mutant-release-no-token.cfg',
    killedBy: fencing('cannot release it'),
  },
  {
    id: 'retry-keeps-post-commit-work',
    file: 'drain.ts',
    search:
      '    args.notifyUserIds.clear();\n    args.afterCommit.length = 0;\n',
    replace: '',
    model: 'delivery-finding-commit-retry-replays-post-commit.cfg',
    killedBy: {
      file: 'delivery-commit-retry.test.ts',
      pattern: 'runs its post-commit work once',
    },
  },
  {
    id: 'round-acquire-ignores-lease',
    file: 'drain-round.ts',
    search: '       WHERE outbox_drain_rounds.held_until <= ${nowIso}\n',
    replace: '',
    model: 'rounds-mutant-acquire-ignores-lease.cfg',
    killedBy: {
      file: 'drain-round.test.ts',
      pattern: 'starts while another is running skips',
    },
  },
  {
    id: 'round-release-no-holder',
    file: 'drain-round.ts',
    search: 'WHERE id = ${SCHEDULED_ROUND} AND holder = ${holder}',
    replace: 'WHERE id = ${SCHEDULED_ROUND}',
    model: 'rounds-mutant-release-no-holder.cfg',
    killedBy: {
      file: 'drain-round.test.ts',
      pattern: 'holds the schedule only until its lease expires',
    },
  },
  {
    id: 'round-window-from-now',
    file: 'drain-round.ts',
    search: '(acquired.reconciledUntilMs ?? startedMs) -',
    replace: 'startedMs -',
    model: 'rounds-mutant-window-from-now.cfg',
    killedBy: {
      file: 'new-consumer-backfill.test.ts',
      pattern: 'deployed while the schedule is down for five hours',
    },
  },
  {
    id: 'round-advances-without-check',
    file: 'drain-round.ts',
    search: 'reconciled ? startedMs : null',
    replace: 'startedMs',
    model: 'rounds-mutant-advance-without-check.cfg',
    killedBy: {
      file: 'new-consumer-backfill.test.ts',
      pattern: 'keeps reconciling from the last completed round',
    },
  },
  {
    id: 'no-materialization',
    file: 'ensure-deliveries.ts',
    search: '  if (missing.length === 0) {\n',
    replace: '  if (missing.length >= 0) {\n',
    model: 'rounds-mutant-no-reconcile.cfg',
    killedBy: {
      file: 'new-consumer-backfill.test.ts',
      pattern: 'deployed while the schedule is down for five hours',
    },
  },
  {
    id: 'slot-keyed-by-now',
    file: 'recurring.ts',
    search: 'const id = `recurring:${consumer.id}:${String(slotMs)}`;',
    replace: 'const id = `recurring:${consumer.id}:${String(nowMs)}`;',
    model: 'rounds-mutant-slot-keyed-by-now.cfg',
    killedBy: {
      file: 'recurring-slot-once.test.ts',
      pattern: 'runs once per slot',
    },
  },
  {
    id: 'registry-allows-shared-recurring',
    file: 'define-consumer.ts',
    search: '      list.length === 0 ||\n',
    replace: '      list.length >= 0 ||\n',
    model: 'rounds-finding-shared-recurring-type.cfg',
    killedBy: {
      file: 'recurring-slot-once.test.ts',
      pattern: 'second consumer of a recurring message is refused',
    },
  },
];
