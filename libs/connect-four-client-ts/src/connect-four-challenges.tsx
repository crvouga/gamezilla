import {
  decodeConnectFour,
  dropDisc,
  encodeConnectFour,
  legalColumns,
  winningDrops,
} from '@libs/connect-four-shared-ts/connect-four';
import {
  forceWin,
  type Horizon,
} from '@libs/connect-four-shared-ts/connect-four-practice';
import { parseConnectFourColumn } from '@libs/connect-four-shared-ts/connect-four-rules';
import {
  type LessonStep,
  practiceBoard,
} from '@libs/how-to-play-client-ts/lesson';
import { t } from '@lingui/core/macro';
import { createMemo } from 'solid-js';
import { ConnectFourGameBoard } from './connect-four-presentation';

function mistake(action: string, position: string) {
  const column = parseConnectFourColumn(action);
  if (column === null) return null;
  const after = dropDisc(decodeConnectFour(position), column);
  if (!after) return null;
  const refutation = winningDrops(after)[0];
  if (refutation !== undefined)
    return t`Yellow could win in column ${refutation + 1}. Try another drop.`;
  return t`Yellow can defend that line. Try another column.`;
}

function challengePlay(
  start: string,
  limit: number,
  remaining: (count: number) => Horizon
): LessonStep['play'] {
  const accepted: { position: string; action: string; result: string }[] = [];
  return (position, action, count) => {
    const column = parseConnectFourColumn(action);
    if (
      column === null ||
      !Number.isInteger(count) ||
      count < 0 ||
      count >= limit ||
      position.length !== start.length + 2 * count ||
      !position.startsWith(start)
    )
      return null;
    const known = accepted[count];
    if (known?.position === position && known.action === action)
      return known.result;
    const next = forceWin(
      decodeConnectFour(position),
      column,
      remaining(count)
    );
    if (!next) return null;
    const result = encodeConnectFour(next);
    accepted[count] = { position, action, result };
    return result;
  };
}

function challenge(
  copy: Pick<LessonStep, 'id' | 'title' | 'explanation' | 'success' | 'prompt'>,
  setup: string,
  limit: 2 | 3
): LessonStep {
  const start = 'c4:1:' + setup;
  const remaining = (count: number): Horizon =>
    count === 0 ? limit : limit === 3 && count === 1 ? 2 : 1;
  return {
    ...copy,
    objective: () =>
      limit === 2
        ? t`Force a win in two red drops.`
        : t`Force a win in three red drops.`,
    challenge: () =>
      limit === 2
        ? t`Win in two red drops against any defense. Yellow replies automatically.`
        : t`Win in three red drops against any defense. Yellow replies automatically.`,
    initial: () => start,
    play: challengePlay(start, limit, remaining),
    reachedGoal: (position) => decodeConnectFour(position).result === 1,
    mistakePrompt: mistake,
    nextPrompt(position, count) {
      if (!count) return copy.prompt();
      const reply = Number(position.at(-1)) + 1;
      return remaining(count) === 1
        ? t`Yellow played column ${reply}. Finish the line with your last drop.`
        : t`Yellow played column ${reply}. You have two drops left.`;
    },
    Board: practiceBoard((props) => {
      const hint = createMemo(() => {
        if (!props.showGuide) return null;
        const game = decodeConnectFour(props.position);
        const column = legalColumns(game).find((c) =>
          forceWin(game, c, remaining(props.moveCount))
        );
        return column === undefined ? null : String(column);
      });
      return <ConnectFourGameBoard {...props} suggested={hint()} />;
    }),
  };
}

export const tacticalChallenges = [
  challenge(
    {
      id: 'open-ends',
      title: () => t`Both ends open`,
      explanation: () =>
        t`Three discs with an empty space at each end give you two ways to win. Yellow can cover only one.`,
      prompt: () =>
        t`Fill the gap in column 5. Look at both ends of your new line.`,
      success: () => t`One block left the other end open.`,
    },
    '43355632',
    2
  ),
  challenge(
    {
      id: 'counterattack',
      title: () => t`Block and attack`,
      explanation: () =>
        t`A defensive drop can also set up two winning squares. Check what Yellow can play before you attack.`,
      prompt: () => t`Play column 4 to stop Yellow and create two threats.`,
      success: () => t`Your block turned defense into a winning fork.`,
    },
    '634521130116035624',
    2
  ),
  challenge(
    {
      id: 'stacked-threats',
      title: () => t`A ladder of threats`,
      explanation: () =>
        t`Two winning squares can sit one above the other. When Yellow blocks the lower one, the upper one becomes playable.`,
      prompt: () =>
        t`Block in column 5. Watch what opens above Yellow’s reply.`,
      success: () => t`Yellow’s block provided the support for your last drop.`,
    },
    '02206145153155231465',
    2
  ),
  challenge(
    {
      id: 'force-reply',
      title: () => t`Force the reply`,
      explanation: () =>
        t`A direct threat can force Yellow to build a platform for your next attack. Look for the second threat before making the first.`,
      prompt: () =>
        t`Start in column 3. After the block, look on both sides of the stack.`,
      success: () => t`You used a forced reply to create a second attack.`,
    },
    '032423611446',
    3
  ),
  challenge(
    {
      id: 'edge-finish',
      title: () => t`From center to edge`,
      explanation: () =>
        t`A central block can force a chain of replies far from the original threat. Follow each new landing square to the edge.`,
      prompt: () =>
        t`Block the center first. Then look for a threat on the far right.`,
      success: () => t`You turned a necessary block into a win on the edge.`,
    },
    '653024404551620112',
    3
  ),
];
