import {
  DirectionPad,
  type DirectionPadProps,
  PadPlayfield,
} from '@pkgs/game-board-ui-client-ts/direction-pad';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import type { JSX } from '@solidjs/web';
import { fn } from 'storybook/test';
import { TileBoard, type TileBoardTile } from '../tile-board/index';

export const DIRECTION_LABELS = {
  up: 'Steer up',
  right: 'Steer right',
  down: 'Steer down',
  left: 'Steer left',
};

export default function DirectionPadExample(): JSX.Element {
  const onDirection =
    fn<DirectionPadProps['onDirection']>().mockName('onDirection');
  return (
    <ExampleRoot>
      <ExampleSection title="Enabled: steers on touch, before the finger lifts">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={false}
          testId="direction-pad-example"
          onDirection={onDirection}
        />
      </ExampleSection>
      <ExampleSection title="Large: a thumb's pad, holding repeats, keys named for a keyboard">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={false}
          size="xl"
          layout="arrows"
          repeat
          keyHintLabel="Move"
          testId="direction-pad-example-xl"
          onDirection={onDirection}
        />
      </ExampleSection>
      <ExampleSection title="Medium: a step at a time, beside other controls">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={false}
          size="md"
          testId="direction-pad-example-md"
          onDirection={onDirection}
        />
      </ExampleSection>
      <ExampleSection title="Disabled: between rounds or while watching">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={true}
          testId="direction-pad-example-disabled"
          onDirection={onDirection}
        />
      </ExampleSection>
      <ExampleSection title="Concealed: its room kept, for a rider that cannot steer now">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={true}
          concealed
          testId="direction-pad-example-concealed"
          onDirection={onDirection}
        />
      </ExampleSection>
    </ExampleRoot>
  );
}

const PLAYFIELD_COLUMNS = 7;
const PLAYFIELD_ROWS = 5;

const PLAYFIELD_TILES: readonly TileBoardTile[] = Array.from(
  { length: PLAYFIELD_COLUMNS * PLAYFIELD_ROWS },
  (_, index) => {
    const column = index % PLAYFIELD_COLUMNS;
    const row = Math.floor(index / PLAYFIELD_COLUMNS);
    const wall =
      row === 0 ||
      row === PLAYFIELD_ROWS - 1 ||
      column === 0 ||
      column === PLAYFIELD_COLUMNS - 1;
    return {
      terrain: wall ? 'solid' : 'open',
      marked: row === 2 && column === 5,
      label: `${String.fromCharCode(65 + column)}${row + 1}`,
    };
  }
);

export function PadPlayfieldExample(): JSX.Element {
  const onDirection =
    fn<DirectionPadProps['onDirection']>().mockName('onDirection');
  return (
    <ExampleRoot bounded>
      <PadPlayfield
        testId="pad-playfield-example"
        board={
          <TileBoard
            label="Example room"
            testId="pad-playfield-example-board"
            size="fill"
            columns={PLAYFIELD_COLUMNS}
            rows={PLAYFIELD_ROWS}
            tiles={PLAYFIELD_TILES}
            pieces={[
              { id: 'box', column: 3, row: 2, glyph: '▢', tone: 'object' },
              { id: 'walker', column: 1, row: 1, glyph: '☻', tone: 'actor' },
            ]}
            onDirection={() => undefined}
          />
        }
        controls={
          <DirectionPad
            size="xl"
            layout="arrows"
            repeat
            keyHintLabel="Move"
            labels={DIRECTION_LABELS}
            disabled={false}
            testId="pad-playfield-example-pad"
            onDirection={onDirection}
          />
        }
      />
    </ExampleRoot>
  );
}
