import { t } from '@lingui/core/macro';
import type { CellGridCell } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import type { GameFrameAction } from '@pkgs/turn-game-shared-ts/game-frame';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import type { FocusTarget } from '@pkgs/ui-root-client-ts/focus';
import {
  ArrowLeftRightIcon,
  ArrowUpDownIcon,
  CheckIcon,
  ChevronsRightIcon,
  CompassIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { type QuoridorTool, quoridorBoundary } from './quoridor-board-cells';

const TOOL_ICONS: Readonly<Record<string, IconComponent>> = {
  move: CompassIcon,
  'wall-h': ArrowLeftRightIcon,
  'wall-v': ArrowUpDownIcon,
  skip: ChevronsRightIcon,
};

function toolIconFor(action: GameFrameAction): IconComponent | undefined {
  return action.icon !== undefined ? TOOL_ICONS[action.icon] : undefined;
}

/** The same tools in every host, directly beside the working board. */
export function QuoridorBoardTools(props: {
  testId: string;
  actions: readonly GameFrameAction[];
  /** Held by whichever tool is pressed, so focus can return to the active tool. */
  focusTarget?: FocusTarget | undefined;
  lead?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <StackHorizontal
      gap="xs"
      wrap
      align="center"
      dataSet={{ testid: `${props.testId}-tools`, 'quoridor-tools': 'true' }}
    >
      {props.lead}
      <For keyed={false} each={props.actions}>
        {(action) => (
          <Button
            size={action().emphasis === 'primary' ? 'md' : 'sm'}
            flex={action().emphasis === 'primary' ? 1 : undefined}
            intent={action().emphasis === 'primary' ? 'primary' : 'neutral'}
            title={action().id === 'mode-move' ? t`Move` : action().label}
            aria-label={action().label}
            icon={toolIconFor(action())}
            disabled={!action().enabled}
            aria-pressed={action().pressed}
            variant={
              action().pressed || action().emphasis === 'primary'
                ? 'solid'
                : 'ghost'
            }
            dataSet={{ testid: `${props.testId}-${action().id}` }}
            focusTarget={action().pressed ? props.focusTarget : undefined}
            onClick={action().run}
          />
        )}
      </For>
    </StackHorizontal>
  );
}

export function quoridorTargetOptions(
  testId: string,
  tool: QuoridorTool,
  cells: readonly CellGridCell[]
) {
  return cells
    .filter((cell) => cell.enabled)
    .map((cell) => ({
      value: cell.id,
      label:
        tool === 'move' ? cell.label : quoridorBoundary(`${cell.id}${tool}`),
      searchText: cell.id,
      dataSet: { testid: `${testId}-precise-${cell.id}` },
    }));
}

/** Full-size coordinate choices supplement the whole board's smaller touch cells. */
export function QuoridorTargetPicker(props: {
  testId: string;
  tool: QuoridorTool;
  cells: readonly CellGridCell[];
  selected: string | null;
  onActivate: (cell: string) => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <StackHorizontal
      gap="xs"
      align="center"
      dataSet={{ 'quoridor-coordinates': 'true' }}
    >
      <StackVertical grow shrink>
        <Select
          aria-label={
            props.tool === 'move'
              ? t`Move to a coordinate`
              : props.tool === 'h'
                ? t`Wall starts above a square`
                : t`Wall starts to the right of a square`
          }
          placeholder={
            props.tool === 'move'
              ? t`Choose destination`
              : t`Choose wall anchor`
          }
          surfaceTitle={
            props.tool === 'move'
              ? t`Choose destination`
              : t`Choose wall anchor`
          }
          value={props.selected ?? ''}
          searchable={props.tool !== 'move'}
          triggerDataSet={{ testid: `${props.testId}-precise-target` }}
          options={quoridorTargetOptions(props.testId, props.tool, props.cells)}
          onValueChange={props.onActivate}
        />
      </StackVertical>
      <Pressable
        shape="round"
        padding="md"
        aria-label={t`Done`}
        onPress={props.onClose}
      >
        <CheckIcon size="md" />
      </Pressable>
    </StackHorizontal>
  );
}
