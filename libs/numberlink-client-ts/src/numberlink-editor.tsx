import type { PuzzleEditorProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import type {
  EndpointPair,
  NumberlinkDefinition,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { PAIR_COLORS } from '@libs/numberlink-shared-ts/numberlink-types';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ConfirmationModal } from '@pkgs/ui-root-client-ts/confirmation-modal';
import { EditorWorkbench } from '@pkgs/ui-root-client-ts/editor-workbench';
import { PlusIcon, Trash2Icon, XIcon } from '@pkgs/ui-root-client-ts/icons';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { NumberStepper } from '@pkgs/ui-root-client-ts/number-stepper';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { NumberlinkBoard } from './numberlink-board';
import { NumberlinkPlacementTarget } from './numberlink-placement-target';
import {
  type NumberlinkEditorInputs,
  useNumberlinkEditor,
} from './use-numberlink-editor';

type Editor = ReturnType<typeof useNumberlinkEditor>;

function PairTools(props: {
  editor: Editor;
  pair: EndpointPair;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const names = () => ({
    red: t`Red`,
    orange: t`Orange`,
    yellow: t`Yellow`,
    green: t`Green`,
    blue: t`Blue`,
    purple: t`Purple`,
  });
  return (
    <StackVertical gap="md">
      <TextInput
        label={t`Pair label`}
        value={props.pair.label}
        maxlength={3}
        inputmode="numeric"
        disabled={props.disabled}
        onChangeText={(label) =>
          props.editor.editPair({
            ...props.pair,
            label: label.replace(/\D/g, ''),
          })
        }
        dataSet={{ testid: 'numberlink-pair-label' }}
      />
      <Select
        label={t`Pair color`}
        options={PAIR_COLORS.map((color) => ({
          value: color,
          label: names()[color],
        }))}
        value={props.pair.color}
        disabled={props.disabled}
        onValueChange={(color) =>
          props.editor.editPair({ ...props.pair, color })
        }
      />
    </StackVertical>
  );
}

function PairPlacement(props: {
  editor: Editor;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="sm" testId="numberlink-placement">
      <Select
        label={t`Pair`}
        value={props.editor.selected()}
        options={(props.editor.board()?.pairs ?? []).map((pair) => ({
          value: pair.id,
          label: pair.label,
        }))}
        disabled={props.disabled}
        onValueChange={props.editor.setSelected}
      />
      <Show when={props.editor.pair()}>
        <SegmentedControl
          aria-label={t`Endpoint to move`}
          dataSet={{ testid: 'numberlink-move' }}
          segments={[
            { key: 'first' as const, label: t`First endpoint` },
            { key: 'second' as const, label: t`Second endpoint` },
          ]}
          selected={props.editor.endpoint() === 0 ? 'first' : 'second'}
          onSelect={(endpoint) =>
            props.editor.setEndpoint(endpoint === 'first' ? 0 : 1)
          }
          disabled={props.disabled}
        />
        <Show when={props.editor.pair()}>
          {(pair) => (
            <NumberlinkPlacementTarget
              pair={pair()}
              endpoint={props.editor.endpoint()}
            />
          )}
        </Show>
      </Show>
    </StackVertical>
  );
}

function removalCopy(kind: 'pair' | 'all' | undefined): {
  title: JSX.Element;
  confirm: JSX.Element;
} {
  return kind === 'pair'
    ? {
        title: <Trans>Remove this pair?</Trans>,
        confirm: <Trans>Remove pair</Trans>,
      }
    : {
        title: <Trans>Clear every endpoint?</Trans>,
        confirm: <Trans>Clear endpoints</Trans>,
      };
}

function RemoveEndpoints(props: {
  editor: Editor;
  disabled: boolean;
}): JSX.Element {
  const [operation, setOperation] = createSignal<
    { kind: 'pair'; id: string } | { kind: 'all' } | null
  >(null);
  return (
    <>
      <StackHorizontal gap="sm" wrap>
        <Button
          flex="content"
          icon={Trash2Icon}
          title={<Trans>Remove pair</Trans>}
          disabled={props.disabled || props.editor.pair() === undefined}
          onClick={() =>
            setOperation({ kind: 'pair', id: props.editor.selected() })
          }
          intent="neutral"
          variant="outline"
        />
        <Button
          flex="content"
          icon={XIcon}
          title={<Trans>Clear endpoints</Trans>}
          disabled={props.disabled || props.editor.board()?.pairs.length === 0}
          onClick={() => setOperation({ kind: 'all' })}
          intent="neutral"
          variant="outline"
        />
      </StackHorizontal>
      <ConfirmationModal
        visible={operation() !== null}
        onCancel={() => setOperation(null)}
        title={removalCopy(operation()?.kind).title}
        message={
          <Trans>
            This changes your working draft. Published editions keep their
            endpoints.
          </Trans>
        }
        confirmLabel={removalCopy(operation()?.kind).confirm}
        variant="destructive"
        onConfirm={() => {
          const pending = operation();
          setOperation(null);
          if (pending?.kind === 'pair') props.editor.remove(pending.id);
          else if (pending?.kind === 'all') props.editor.clear();
        }}
      />
    </>
  );
}

function BoardSettings(props: {
  editor: Editor;
  board: NumberlinkDefinition;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <NumberStepper
        label={t`Columns`}
        dataSet={{ testid: 'numberlink-columns' }}
        value={props.board.width}
        min={2}
        max={20}
        disabled={props.disabled}
        onChange={(n) => props.editor.resize('width', n)}
      />
      <NumberStepper
        label={t`Rows`}
        dataSet={{ testid: 'numberlink-rows' }}
        value={props.board.height}
        min={2}
        max={20}
        disabled={props.disabled}
        onChange={(n) => props.editor.resize('height', n)}
      />
    </>
  );
}

function selectedCellIndex(
  editor: Editor,
  board: NumberlinkDefinition
): number | undefined {
  const cell = editor.pair()?.endpoints[editor.endpoint()];
  return cell === undefined ? undefined : cell.y * board.width + cell.x;
}

function EditorCanvas(props: {
  editor: Editor;
  board: NumberlinkDefinition;
  disabled: boolean;
}): JSX.Element {
  return (
    <>
      <Show when={props.board.pairs.length > 0}>
        <PairPlacement editor={props.editor} disabled={props.disabled} />
      </Show>
      <NumberlinkBoard
        definition={props.board}
        state={{ paths: [] }}
        disabled={props.disabled}
        onActivate={props.editor.place}
        selectedCell={selectedCellIndex(props.editor, props.board)}
      />
      <Show when={props.editor.error()}>
        {(error) => <Notice tone="error">{error()}</Notice>}
      </Show>
    </>
  );
}

function EditorTools(props: {
  editor: Editor;
  board: NumberlinkDefinition;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Show when={props.editor.pair()}>
        {(pair) => (
          <PairTools
            editor={props.editor}
            pair={pair()}
            disabled={props.disabled}
          />
        )}
      </Show>
      <Button
        fullWidth
        icon={PlusIcon}
        title={t`Add pair`}
        intent={props.board.pairs.length > 0 ? 'neutral' : 'primary'}
        variant={props.board.pairs.length > 0 ? 'outline' : 'solid'}
        disabled={props.disabled}
        onClick={props.editor.add}
      />
      <RemoveEndpoints editor={props.editor} disabled={props.disabled} />
      <BoardSettings
        editor={props.editor}
        board={props.board}
        disabled={props.disabled}
      />
    </>
  );
}

function NumberlinkWorkbench(props: {
  editor: Editor;
  board: NumberlinkDefinition;
  disabled: boolean;
}): JSX.Element {
  return (
    <EditorWorkbench
      narrowOrder="canvas-first"
      canvas={
        <EditorCanvas
          editor={props.editor}
          board={props.board}
          disabled={props.disabled}
        />
      }
      tools={
        <EditorTools
          editor={props.editor}
          board={props.board}
          disabled={props.disabled}
        />
      }
    />
  );
}

/** Shared authoring owns saving, history, validation, playtesting and publication. */
export function NumberlinkEditor(props: PuzzleEditorProps): JSX.Element {
  const createId = useCreateId();
  return <NumberlinkEditorView {...props} createId={createId} />;
}

function UnreadableDraft(props: {
  onChooseCopy: (() => void) | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="sm" align="start">
      <Notice tone="error">
        <Trans>
          This draft cannot be opened. Choose an earlier saved copy to keep
          editing.
        </Trans>
      </Notice>
      <Show when={props.onChooseCopy}>
        {(choose) => (
          <Button
            title={t`Choose a saved copy`}
            intent="neutral"
            variant="outline"
            onClick={() => choose()()}
            dataSet={{ testid: 'numberlink-editor-choose-copy' }}
          />
        )}
      </Show>
    </StackVertical>
  );
}

/**
 * The Numberlink builder's own tools, presentational: board size and
 * coverage, the endpoints on the board, and each pair's label, color and
 * endpoints. New pairs take their id from `createId`.
 */
export function NumberlinkEditorView(
  props: NumberlinkEditorInputs
): JSX.Element {
  const editor = useNumberlinkEditor(props);
  return (
    <Show
      when={editor.board()}
      fallback={<UnreadableDraft onChooseCopy={props.onChooseCopy} />}
    >
      {(board) => (
        <NumberlinkWorkbench
          editor={editor}
          board={board()}
          disabled={props.disabled}
        />
      )}
    </Show>
  );
}
