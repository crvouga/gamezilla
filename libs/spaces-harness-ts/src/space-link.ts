import {
  actorUi,
  ensureActor,
  pollUntil,
  waitForActorRestart,
} from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { describeSpaceLinkOpening } from './space-link-diagnosis';
import { SPACE_LINK_RECOVERY, SPACE_WAIT_MS } from './space-ui';

export async function openSpaceLinkOnDevice(
  s: ProductHarness,
  actorId: string,
  link: string
): Promise<number> {
  const actor = s.actors.get(actorId);
  if (actor === undefined) {
    await ensureActor(s, actorId, link);
    return 0;
  }
  const current =
    typeof actor.currentPath === 'function' ? await actor.currentPath() : null;
  if (current === link) {
    await actor.ui.activate?.();
    return 0;
  }
  await actor.openLink(link);
  await actor.ui.activate?.();
  return waitForActorRestart(s, actor);
}

type JoinGoal = 'observe' | 'enter';
type JoinPhase = 'opening the link' | 'after pressing Join';

async function waitForLink(
  s: ProductHarness,
  actor: string,
  options: { phase: JoinPhase; goal: JoinGoal; link: string; startupMs: number }
): Promise<string> {
  const { phase, goal, link, startupMs } = options;
  const ui = await actorUi(s, actor);
  const opening = phase === 'opening the link';
  const next = opening
    ? [Handles.spaceActive, Handles.spaceJoin]
    : [Handles.spaceActive];
  const settled = new Set<string>(
    goal === 'enter' ? next : [...next, ...SPACE_LINK_RECOVERY]
  );
  const handles = [
    ...new Set([
      ...next,
      ...SPACE_LINK_RECOVERY,
      Handles.spaceJoinNotConfirmed,
      Handles.spaceJoin,
      Handles.spaceJoinOpening,
      Handles.spaceJoinCheckingHost,
    ]),
  ];
  let lastSeen = 'no invitation outcome';
  return pollUntil(
    s,
    async () => {
      for (const handle of handles) {
        if (!(await ui.get(handle).isVisible())) continue;
        lastSeen = handle;
        if (settled.has(handle)) return handle;
        break;
      }
      return null;
    },
    {
      maxMs: SPACE_WAIT_MS,
      actor,
      description: async () => {
        const details =
          opening && lastSeen === Handles.spaceJoinOpening
            ? await describeSpaceLinkOpening(s, actor, link)
            : '';
        const startup =
          opening && startupMs > 0
            ? `; app startup ${String(startupMs)}ms`
            : '';
        return `${actor} ${phase} (last saw ${lastSeen}${details}${startup})`;
      },
    }
  );
}

export async function joinSpaceFromLink(
  s: ProductHarness,
  actor: string,
  link: string,
  goal: JoinGoal
): Promise<{ opened: string; afterJoin?: string }> {
  const startupMs = await openSpaceLinkOnDevice(s, actor, link);
  const opened = await waitForLink(s, actor, {
    phase: 'opening the link',
    goal,
    link,
    startupMs,
  });
  if (opened !== Handles.spaceJoin) return { opened };
  const ui = await actorUi(s, actor);
  await ui.get(Handles.spaceJoin).tap({ timeoutMs: SPACE_WAIT_MS });
  const afterJoin = await waitForLink(s, actor, {
    phase: 'after pressing Join',
    goal,
    link,
    startupMs,
  });
  return { opened, afterJoin };
}
