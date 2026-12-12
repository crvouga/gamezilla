import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { legalMoves } from '@pkgs/chess-rules-shared-ts/moves';
import {
  pickUpPuzzlePieceAt,
  readPuzzleBoardFen,
} from './chess-puzzle-solve-ui';
import { checkedSquare } from './uci-squares';

const ASSISTANT = 'puzzle-assistant';

export async function readPuzzleAssistant(s: ProductHarness, actor: string) {
  const ui = await actorUi(s, actor);
  const html = await ui.snapshotHtml();
  const tag =
    html?.match(/<[^>]+data-testid="puzzle-assistant"[^>]*>/)?.[0] ?? '';
  if (tag === '') return null;
  const start = present(html, 'html').indexOf(tag);
  const words =
    present(html, 'html')
      .slice(start)
      .match(/<p[^>]*role="status"[^>]*>(.*?)<\/p>/s)?.[1] ?? '';
  const attr = (name: string) =>
    tag.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? '';
  return {
    text: words.replace(/<[^>]*>/g, ''),
    kind: attr('data-observation'),
    purpose: attr('data-purpose'),
    puzzleId: attr('data-puzzle'),
    muted: attr('data-muted') === 'true',
    speaking: attr('data-speaking') === 'true',
    loading: attr('data-loading') === 'true',
  };
}

export const mutePuzzleAssistant = scenarioAction({
  name: 'mutePuzzleAssistant',
  act: async (s, actor: string) => {
    const ui = await actorUi(s, actor);
    if (!(await readPuzzleAssistant(s, actor))?.muted) {
      await ui.get(`${ASSISTANT}-settings`).tap();
      await ui.get('coach-mute').tap();
      await ui.get('coach-settings-close').tap();
    }
  },
});

export const unmutePuzzleAssistant = scenarioAction({
  name: 'unmutePuzzleAssistant',
  act: async (s, actor: string) => {
    const ui = await actorUi(s, actor);
    if ((await readPuzzleAssistant(s, actor))?.muted) {
      await ui.get(`${ASSISTANT}-settings`).tap();
      await ui.get('coach-mute').tap();
      await ui.get('coach-settings-close').tap();
    }
  },
});

export async function readAssistantAudioState(
  s: ProductHarness,
  actor: string
) {
  await actorUi(s, actor);
  return present(
    s.actors.get(actor),
    's.actors.get(actor)'
  ).device.audioState();
}

export async function readAssistantAudioFailures(
  s: ProductHarness,
  actor: string
) {
  await actorUi(s, actor);
  return present(
    s.actors.get(actor),
    's.actors.get(actor)'
  ).device.audioFailures();
}

export async function readReducedMotionApplied(
  s: ProductHarness,
  actor: string
) {
  const ui = await actorUi(s, actor);
  return (
    (await ui.snapshotHtml())?.includes('data-reduced-motion="true"') === true
  );
}

function sourceUri(source: unknown): string | undefined {
  if (typeof source !== 'object' || source === null || !('uri' in source))
    return undefined;
  return typeof source.uri === 'string' ? source.uri : undefined;
}

export async function readAssistantAudioPlaying(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  return (await readAssistantAudioState(s, actor)).some((player) => {
    const uri = sourceUri(player.source);
    return (
      (uri?.startsWith('blob:') === true ||
        uri?.includes('/tts/audio/') === true) &&
      player.status.playing
    );
  });
}

export const failAssistantAudio = scenarioAction({
  name: 'failAssistantAudio',
  act: async (s, actor: string) => {
    await actorUi(s, actor);
    await present(
      s.actors.get(actor),
      's.actors.get(actor)'
    ).device.failAudio();
  },
});

export const preferReducedMotion = scenarioAction({
  name: 'preferReducedMotion',
  act: async (s, actor: string) => {
    await actorUi(s, actor);
    await present(
      s.actors.get(actor),
      's.actors.get(actor)'
    ).device.setReducedMotion(true);
  },
});

export const chooseMovablePuzzlePiece = scenarioAction({
  name: 'chooseMovablePuzzlePiece',
  act: async (s, actor: string) => {
    const fen = await readPuzzleBoardFen(s, actor);
    const move = fen === null ? undefined : legalMoves(fen)[0];
    if (move === undefined)
      throw new Error('No legal move on the puzzle board');
    await pickUpPuzzlePieceAt(s, actor, checkedSquare(move.from, move.uci));
  },
});
