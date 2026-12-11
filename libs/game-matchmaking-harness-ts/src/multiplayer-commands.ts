import { MULTIPLAYER_MUTATIONS } from '@libs/game-matchmaking-shared-ts/multiplayer-mutations';
import {
  actorUi,
  ensureActor,
  pollUntil,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorLocalSql } from '@libs/harness-ts/identity';
import type { DeviceMutations } from '@libs/harness-ts/webview-mutations';
import { DEFAULT_PERMISSION_POLICY } from '@libs/permissions-shared-ts/permission-policy';
import { resolveUnlockRef } from '@pkgs/permissions-shared-ts/decision';
import { policyAt } from '@pkgs/permissions-shared-ts/policy';
import type { MutateResult } from '@pkgs/sync-engine-shared-ts/mutations-types';
import { describeCommandWait } from './multiplayer-command-wait';
import { multiplayerDeviceControl } from './multiplayer-device-control';
import { multiplayerSpaceId } from './multiplayer-spaces';
import { holdOpponentPool } from './opponent-pool-hold';

export type MultiplayerCommand = {
  readonly name: string;
  readonly args: Record<string, unknown>;
};
const results = new WeakMap<
  ProductHarness,
  Map<string, { command: MultiplayerCommand; result: MutateResult }>
>();

type Verdict = () => Promise<MutateResult | null>;
type CommandArgs = () => Promise<Record<string, unknown>>;

async function sendFromDevice(
  mutations: DeviceMutations,
  name: string,
  commandArgs: CommandArgs
): Promise<Verdict> {
  const ticket = await mutations.send(name, await commandArgs());
  return async () => {
    const verdict = await mutations.verdict(ticket);
    if (verdict === null) return null;
    if ('error' in verdict) throw new Error(verdict.error);
    return verdict.result;
  };
}

export const sendMultiplayerCommand = scenarioAction({
  name: 'sendMultiplayerCommand',
  act: async (s, actor: string, command: MultiplayerCommand) => {
    await holdOpponentPool(s);
    await ensureActor(s, actor);
    const mutation = MULTIPLAYER_MUTATIONS.find((m) => m.name === command.name);
    if (mutation === undefined)
      throw new Error(`Unknown game command ${command.name}`);
    const commandArgs = async () => {
      const spaceId = (await multiplayerSpaceId(s, actor)) ?? 'no-space';
      const spaceControl = await multiplayerDeviceControl(s, actor, spaceId);
      return { spaceId, spaceControl, ...command.args };
    };
    const device = s.actors.get(actor)?.mutations;
    if (device === undefined)
      throw new Error(`${actor} has no launched device for ${command.name}`);
    const verdict = await sendFromDevice(device, command.name, commandArgs);
    const result = await pollUntil(s, verdict, {
      maxMs: 5000,
      stepMs: 1,
      description: () =>
        describeCommandWait(
          actorLocalSql(s, actor),
          s.harness.serverSql.sqlClient,
          command
        ),
    });
    let bag = results.get(s);
    if (bag === undefined) {
      bag = new Map();
      results.set(s, bag);
    }
    bag.set(actor, { command, result });
  },
});

export function multiplayerCommandReply(s: ProductHarness, actor: string) {
  return results.get(s)?.get(actor) ?? null;
}

export function forgetMultiplayerReply(s: ProductHarness, actor: string): void {
  results.get(s)?.delete(actor);
}

export async function multiplayerRefusalCode(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const reply = multiplayerCommandReply(s, actor);
  if (reply !== null)
    return reply.result.ok ? null : (reply.result.failures[0]?.code ?? null);
  const denial = (await actorUi(s, actor)).get('multiplayer-command-denial');
  if (!(await denial.isVisible())) return null;
  return await denial.attribute('data-reason');
}

function unlockRefOf(
  meta: Record<string, unknown> | undefined
): string | undefined {
  const decision = meta?.['decision'];
  if (typeof decision !== 'object' || decision === null) return undefined;
  if (!('unlockRef' in decision)) return undefined;
  return typeof decision.unlockRef === 'string'
    ? decision.unlockRef
    : undefined;
}

export async function multiplayerSignInInvited(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const reply = multiplayerCommandReply(s, actor);
  if (reply !== null) {
    const unlockRef = reply.result.ok
      ? undefined
      : unlockRefOf(reply.result.failures[0]?.meta);
    if (unlockRef === undefined) return false;
    return (
      resolveUnlockRef(
        policyAt(DEFAULT_PERMISSION_POLICY, s.harness.clock.now()),
        unlockRef
      )?.ctaTarget === 'signup'
    );
  }
  const denial = (await actorUi(s, actor)).get('multiplayer-command-denial');
  return (
    (await denial.isVisible()) &&
    ((await denial.text()) ?? '').includes('Sign in')
  );
}
