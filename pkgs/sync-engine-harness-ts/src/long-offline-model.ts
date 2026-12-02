import fc from 'fast-check';
import type { AbstractMemory, AbstractWrite } from './abstract-state';
import {
  abstractStepViolations,
  emptyAbstractMemory,
  observeAbstractState,
  remember,
} from './abstract-state';
import type { FaultProfileName } from './fault-profiles';
import { FAULT_PROFILES } from './fault-profiles';
import type { FaultScenario, FaultSweepOutcome } from './fault-sweep';
import { runUnderFaultProfile } from './fault-sweep';
import type { ModelWrite } from './offline-convergence-model';
import { cutOff, openModelDevices } from './offline-convergence-model';
import { performWorkloadStep, WORKLOAD_NOTES } from './offline-workload';
import { online } from './regression-actions';
import {
  auth,
  crash,
  netSet,
  restart,
  restartWithSchema,
  serverPrune,
  skewClock,
} from './regression-random-faults-actions';
import { requiredValue } from './required-value';
import type { ExampleSchemaVariant } from './schema-variants';

export const DAY_MS = 86_400_000;
export const MAX_AWAY_DAYS = 3650;

const SKEWS_MS = [
  0,
  -10 * 365 * DAY_MS,
  -DAY_MS,
  DAY_MS,
  10 * 365 * DAY_MS,
] as const;
const UNUSABLE_CREDENTIALS = [
  'refreshUnavailable',
  'upgrade_required',
  'expired',
] as const;
const VARIANTS: readonly ExampleSchemaVariant[] = [
  'baseline',
  'extraColumn',
  'extraTable',
  'epochBump',
];

export type LongOfflineModel = {
  readonly devices: readonly string[];
  readonly offline: Map<string, 'signal' | 'silent'>;
  readonly dead: Set<string>;
  readonly writes: ModelWrite[];
  readonly memory: AbstractMemory;
};

export type LongOfflineReal = { readonly scenario: FaultScenario };

export type LongOfflineCommand = fc.AsyncCommand<
  LongOfflineModel,
  LongOfflineReal
>;

function deviceAt(model: LongOfflineModel, device: number): string {
  return requiredValue(
    model.devices[device % model.devices.length],
    'model device'
  );
}

function abstractWrites(scenario: FaultScenario): AbstractWrite[] {
  return scenario.ledger;
}

async function assertAbstractInvariants(
  model: LongOfflineModel,
  real: LongOfflineReal,
  after: string
): Promise<void> {
  const { s, statusSeen } = real.scenario;
  const writes = abstractWrites(real.scenario);
  const state = await observeAbstractState(s, writes);
  for (const violation of abstractStepViolations(model.memory, state, writes)) {
    statusSeen.push(`${violation} (after ${after})`);
  }
  remember(model.memory, state);
}

function command(
  label: string,
  check: (model: LongOfflineModel) => boolean,
  run: (model: LongOfflineModel, real: LongOfflineReal) => Promise<void>
): LongOfflineCommand {
  return {
    check,
    async run(model, real) {
      await real.scenario.chaos();
      await run(model, real);
      await assertAbstractInvariants(model, real, label);
    },
    toString: () => label,
  };
}

function alive(model: LongOfflineModel, id: string): boolean {
  return !model.dead.has(id);
}

async function write(
  model: LongOfflineModel,
  real: LongOfflineReal,
  step: ModelWrite
): Promise<void> {
  const { s, ledger } = real.scenario;
  const n = model.writes.length;
  model.writes.push(step);
  await performWorkloadStep(s, model.devices, step, { n, ledger });
}

async function reopen(
  model: LongOfflineModel,
  s: FaultScenario['s'],
  id: string,
  variant: ExampleSchemaVariant
): Promise<void> {
  await s.apply(restartWithSchema, id, variant);
  model.dead.delete(id);
  const mode = model.offline.get(id);
  if (mode !== undefined) await cutOff(s, id, mode);
}

function labelOf(name: string, d: number, extra = ''): string {
  return `${name}(${String(d)}${extra})`;
}

type DeviceArb = fc.Arbitrary<number>;

function writeCommands(device: DeviceArb): fc.Arbitrary<LongOfflineCommand>[] {
  return [
    fc.record({ device, note: fc.nat(WORKLOAD_NOTES - 1) }).map((w) =>
      command(
        labelOf('write', w.device, `, note ${String(w.note)}`),
        (m) => alive(m, deviceAt(m, w.device)),
        (m, r) => write(m, r, { kind: 'append', ...w })
      )
    ),
    device.map((d) =>
      command(
        labelOf('refusedWrite', d),
        (m) => alive(m, deviceAt(m, d)),
        (m, r) => write(m, r, { kind: 'refused', device: d })
      )
    ),
  ];
}

function goOfflineCommand(device: DeviceArb): fc.Arbitrary<LongOfflineCommand> {
  return fc
    .tuple(device, fc.constantFrom('signal' as const, 'silent' as const))
    .map(([d, mode]) =>
      command(
        labelOf('goOffline', d, `, ${mode}`),
        (m) => alive(m, deviceAt(m, d)) && !m.offline.has(deviceAt(m, d)),
        async (m, r) => {
          const id = deviceAt(m, d);
          m.offline.set(id, mode);
          await cutOff(r.scenario.s, id, mode);
        }
      )
    );
}

function goOnlineCommand(device: DeviceArb): fc.Arbitrary<LongOfflineCommand> {
  return device.map((d) =>
    command(
      labelOf('goOnline', d),
      (m) => alive(m, deviceAt(m, d)) && m.offline.has(deviceAt(m, d)),
      async (m, r) => {
        const id = deviceAt(m, d);
        m.offline.delete(id);
        await r.scenario.s.apply(netSet, id, 'all', 'ok');
        await r.scenario.s.apply(online, id, true);
      }
    )
  );
}

function closeAppCommand(device: DeviceArb): fc.Arbitrary<LongOfflineCommand> {
  return device.map((d) =>
    command(
      labelOf('closeApp', d),
      (m) => alive(m, deviceAt(m, d)),
      async (m, r) => {
        const id = deviceAt(m, d);
        await r.scenario.s.apply(crash, id);
        m.dead.add(id);
      }
    )
  );
}

function reopenCommands(device: DeviceArb): fc.Arbitrary<LongOfflineCommand>[] {
  const withVariant = fc.tuple(device, fc.constantFrom(...VARIANTS));
  return [
    withVariant.map(([d, variant]) =>
      command(
        labelOf('openApp', d, `, ${variant}`),
        (m) => !alive(m, deviceAt(m, d)),
        (m, r) => reopen(m, r.scenario.s, deviceAt(m, d), variant)
      )
    ),
    withVariant.map(([d, variant]) =>
      command(
        labelOf('updateApp', d, `, ${variant}`),
        (m) => alive(m, deviceAt(m, d)),
        (m, r) => reopen(m, r.scenario.s, deviceAt(m, d), variant)
      )
    ),
  ];
}

function deployServerCommand(): fc.Arbitrary<LongOfflineCommand> {
  return fc.constant(
    command(
      'deployServer',
      () => true,
      async (_m, r) => {
        await r.scenario.s.apply(restart, 'server', {
          preserveLocalDb: true,
        });
      }
    )
  );
}

function everyoneAwayCommand(): fc.Arbitrary<LongOfflineCommand> {
  return fc.integer({ min: 1, max: MAX_AWAY_DAYS }).map((days) =>
    command(
      `everyoneAway(${String(days)} days)`,
      () => true,
      async (m, r) => {
        for (const id of m.devices) {
          if (alive(m, id)) await r.scenario.s.apply(crash, id);
          m.dead.add(id);
        }
        await r.scenario.s.advanceTime(days * DAY_MS);
      }
    )
  );
}

function reconnectCommand(device: DeviceArb): fc.Arbitrary<LongOfflineCommand> {
  return fc
    .tuple(
      device,
      fc.constantFrom(...UNUSABLE_CREDENTIALS),
      fc.integer({ min: 1_000, max: 120_000 })
    )
    .map(([d, status, waitMs]) =>
      command(
        labelOf('reconnectWith', d, `, ${status}, ${String(waitMs)} ms`),
        (m) => alive(m, deviceAt(m, d)),
        async (m, r) => {
          const id = deviceAt(m, d);
          m.offline.delete(id);
          await r.scenario.s.apply(auth, id, status);
          await r.scenario.s.apply(netSet, id, 'all', 'ok');
          await r.scenario.s.apply(online, id, true);
          await r.scenario.s.advanceTime(waitMs);
        }
      )
    );
}

function waitCommand(): fc.Arbitrary<LongOfflineCommand> {
  return fc.integer({ min: 1, max: 30_000 }).map((ms) =>
    command(
      `wait(${String(ms)} ms)`,
      () => true,
      async (_m, r) => {
        await r.scenario.s.advanceTime(ms);
      }
    )
  );
}

function authCommand(device: DeviceArb): fc.Arbitrary<LongOfflineCommand> {
  return fc
    .tuple(
      device,
      fc.constantFrom(
        'expired' as const,
        'refreshUnavailable' as const,
        'upgrade_required' as const,
        'valid' as const
      )
    )
    .map(([d, status]) =>
      command(
        labelOf('auth', d, `, ${status}`),
        (m) => alive(m, deviceAt(m, d)),
        async (m, r) => {
          await r.scenario.s.apply(auth, deviceAt(m, d), status);
        }
      )
    );
}

function clockResetCommand(
  device: DeviceArb
): fc.Arbitrary<LongOfflineCommand> {
  return fc.tuple(device, fc.constantFrom(...SKEWS_MS)).map(([d, skew]) =>
    command(
      labelOf('clockReset', d, `, ${String(skew)} ms`),
      (m) => alive(m, deviceAt(m, d)),
      async (m, r) => {
        await r.scenario.s.apply(skewClock, deviceAt(m, d), skew);
      }
    )
  );
}

function pruneServerCommand(): fc.Arbitrary<LongOfflineCommand> {
  return fc.constantFrom(0, DAY_MS, 365 * DAY_MS).map((olderThanMs) =>
    command(
      `pruneServer(${String(olderThanMs)} ms)`,
      () => true,
      async (_m, r) => {
        await r.scenario.s.apply(serverPrune, olderThanMs);
      }
    )
  );
}

export function longOfflineCommands(
  devices: number
): fc.Arbitrary<Iterable<LongOfflineCommand>> {
  const device = fc.nat(devices - 1);
  return fc.commands(
    [
      ...writeCommands(device),
      goOfflineCommand(device),
      goOnlineCommand(device),
      closeAppCommand(device),
      ...reopenCommands(device),
      deployServerCommand(),
      everyoneAwayCommand(),
      reconnectCommand(device),
      waitCommand(),
      authCommand(device),
      clockResetCommand(device),
      pruneServerCommand(),
    ],
    { maxCommands: 36 }
  );
}

async function returnEveryDevice(
  model: LongOfflineModel,
  s: FaultScenario['s']
): Promise<void> {
  for (const id of model.devices) {
    if (model.dead.has(id)) await reopen(model, s, id, 'baseline');
    await s.apply(skewClock, id, 0);
    await s.apply(auth, id, 'valid');
    await s.apply(netSet, id, 'all', 'ok');
    await s.apply(online, id, true);
  }
  model.offline.clear();
}

export async function runLongOfflineModel(args: {
  readonly profile: FaultProfileName;
  readonly seed: number;
  readonly devices: number;
  readonly commands: Iterable<LongOfflineCommand>;
}): Promise<{ outcome: FaultSweepOutcome; writes: readonly ModelWrite[] }> {
  const writes: ModelWrite[] = [];
  const outcome = await runUnderFaultProfile({
    profile: FAULT_PROFILES[args.profile],
    seed: args.seed,
    body: async (scenario) => {
      const devices = await openModelDevices(scenario.s, args.devices);
      const model: LongOfflineModel = {
        devices,
        offline: new Map(),
        dead: new Set(),
        writes,
        memory: emptyAbstractMemory(),
      };
      await fc.asyncModelRun(
        () => ({ model, real: { scenario } }),
        args.commands
      );
      await returnEveryDevice(model, scenario.s);
      await assertAbstractInvariants(
        model,
        { scenario },
        'every device returned'
      );
    },
  });
  return { outcome, writes };
}
