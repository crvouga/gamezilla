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

/** Opens the link and waits out the app's startup; returns that startup's wall time. */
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
  await actor.openLink(link);
  // A parked actor has no visible screen until its driver brings it forward.
  await actor.ui.get('harness-focus-probe').expect.hidden({ timeoutMs: 1 });
  // regression: space-link-startup-counted-as-opening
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
  // A connection notice can coexist with an offered Join. After the tap,
  // the same button stays mounted while the device waits for confirmation.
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

/** Open once and tap Join once if offered. An entry prerequisite waits for
 * the joined space. An attempt can also settle on the invitation's refusal. */
export async function joinSpaceFromLink(
  s: ProductHarness,
  actor: string,
  link: string,
  goal: JoinGoal
): Promise<{ opened: string; afterJoin?: string }> {
  const startupMs = await openSpaceLinkOnDevice(s, actor, link);
  // regression: space-link-join-skipped-mid-opening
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
