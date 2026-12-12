import { describe, expect, mock, test } from 'bun:test';
import {
  type SpaceGameFit,
  spaceGameFit,
  spaceGameFitDimmed,
  spaceGameFitWithBots,
} from '@pkgs/space-ui-client-ts/space-game-fit';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
import { fireEvent, screen } from '@solidjs/testing-library';
import { renderUi } from './render';

function hoistedTheHostFillsMissingSeatsWithBots() {
  expect(spaceGameFitWithBots({ counts: [4], bots: true }, 2)).toEqual({
    kind: 'bots',
    target: 4,
    bots: 2,
  });
  expect(spaceGameFitDimmed({ kind: 'bots', target: 4, bots: 2 })).toBe(false);
  expect(spaceGameFitDimmed({ kind: 'needs', target: 4 })).toBe(true);
  expect(spaceGameFitDimmed({ kind: 'tooMany', max: 2 })).toBe(false);
  expect(spaceGameFitDimmed({ kind: 'solo' })).toBe(false);
}

describe('spaceGameFit', () => {
  const cases: readonly [SpaceGameFit['kind'], SpaceGameFit][] = [
    ['fits', spaceGameFit({ counts: [2, 3, 4], bots: false }, 2)],
    ['bots', spaceGameFitWithBots({ counts: [4], bots: true }, 2)],
    ['needs', spaceGameFit({ counts: [4], bots: true }, 2)],
    ['solo', spaceGameFitWithBots({ counts: [1], bots: false }, 2)],
    ['tooMany', spaceGameFitWithBots({ counts: [2], bots: false }, 3)],
  ];
  test.each(cases)('%p', (kind, fit) => {
    expect(fit.kind).toBe(kind);
  });

  test(
    'the host fills missing seats with bots; only unplayable games dim',
    hoistedTheHostFillsMissingSeatsWithBots
  );
});

describe('SpaceShell', () => {
  test.each(['stopper', 'leaver'] as const)(
    'a %s sees one destructive action',
    (viewer) => {
      const leave = mock();
      const stop = mock();
      renderUi(() => (
        <SpaceShell
          spaceName="Game night"
          onBack={mock()}
          onMembers={mock()}
          onMinimize={mock()}
          onLeave={leave}
          onStop={viewer === 'stopper' ? stop : undefined}
        >
          <p>{'Board'}</p>
        </SpaceShell>
      ));
      const host = viewer === 'stopper';
      expect(
        screen.queryByRole('button', {
          name: host ? 'Leave space' : 'Stop space',
        })
      ).toBeNull();
      fireEvent.click(
        screen.getByRole('button', {
          name: host ? 'Stop space' : 'Leave space',
        })
      );
      expect(host ? stop : leave).toHaveBeenCalledTimes(1);
    }
  );
});
