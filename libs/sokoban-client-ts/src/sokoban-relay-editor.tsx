import {
  type RelaySymbol,
  relayIssue,
  relaySymbols,
} from '@libs/sokoban-shared-ts/relay-rules';
import {
  CellGridBoard,
  type CellGridCell,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { CellGridPalette } from '@pkgs/game-board-ui-client-ts/cell-grid-palette';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { createMemo, createSignal } from 'solid-js';
import { artOf, useLegend } from './sokoban-relay-board';

type EditorProps = {
  initial: string[];
  cancel: () => void;
  save: (rows: string[]) => void;
  disabled: boolean;
};

function createDraft(initial: string[]) {
  const [history, setHistory] = createSignal([initial]);
  const [tool, setTool] = createSignal<RelaySymbol>('#');
  const rows = () => history().at(-1) ?? initial;
  const width = () => rows()[0]?.length ?? 0;
  const height = () => rows().length;
  function apply(next: string[]) {
    setHistory((before) => [...before.slice(-63), next]);
  }
  function paint(id: string) {
    const mark = tool();
    const flat = rows().join('').split('');
    if (mark === '1' || mark === '2') {
      const old = flat.indexOf(mark);
      if (old >= 0) flat[old] = ' ';
    }
    flat[Number(id)] = mark;
    apply(
      rows().map((_, i) => flat.slice(i * width(), (i + 1) * width()).join(''))
    );
  }
  function resize(dx: number, dy: number) {
    const w = width() + dx;
    apply(
      Array.from({ length: height() + dy }, (_, i) =>
        (rows()[i] ?? '').slice(0, w).padEnd(w)
      )
    );
  }
  return {
    tool,
    setTool,
    rows,
    width,
    height,
    paint,
    resize,
    canUndo: () => history().length > 1,
    undo: () => setHistory((before) => before.slice(0, -1)),
    reset: () => apply(initial),
  };
}

type Draft = ReturnType<typeof createDraft>;
function swatch(symbol: string) {
  const art = artOf(symbol);
  return {
    tone: symbol === '#' ? ('occupied' as const) : ('open' as const),
    ...(art ? { art } : {}),
  };
}
function Canvas(props: { draft: Draft }) {
  const { t } = useLingui();
  const names = useLegend();
  const d = () => props.draft;
  const columns = () =>
    Array.from({ length: d().width() }, (_, i) => String.fromCharCode(65 + i));
  const cells = createMemo((): CellGridCell[] =>
    d()
      .rows()
      .join('')
      .split('')
      .map((symbol, i) => ({
        ...swatch(symbol),
        id: String(i),
        glyph: '',
        enabled: true,
        label:
          (columns()[i % d().width()] ?? '') +
          String(1 + Math.floor(i / d().width())) +
          ' ' +
          (names()[symbol] ?? ''),
      }))
  );
  return (
    <>
      <CellGridBoard
        boardTheme="sokoban"
        label={t`Co-op draft`}
        testId="relay-draft"
        cellTestId={(id) => 'relay-cell-' + id}
        columnLabels={columns()}
        rowLabels={d()
          .rows()
          .map((_, i) => String(i + 1))}
        cells={cells()}
        onActivate={d().paint}
      />
      <CellGridPalette
        boardTheme="sokoban"
        label={t`Paint with`}
        items={relaySymbols.map((key) => ({
          key,
          label: names()[key] ?? key,
          ...swatch(key),
        }))}
        selected={d().tool()}
        onSelect={d().setTool}
        disabled={false}
      />
    </>
  );
}

function Dimensions(props: { draft: Draft }) {
  const { t } = useLingui();
  const d = () => props.draft;
  return (
    <StackHorizontal gap="xs" wrap align="center" justify="center">
      <Button
        title={t`− Column`}
        size="sm"
        variant="outline"
        disabled={d().width() <= 3}
        onClick={() => d().resize(-1, 0)}
      />
      <Button
        title={t`+ Column`}
        size="sm"
        variant="outline"
        disabled={d().width() >= 20}
        onClick={() => d().resize(1, 0)}
      />
      <P variant="label">
        {d().width()} × {d().height()}
      </P>
      <Button
        title={t`− Row`}
        size="sm"
        variant="outline"
        disabled={d().height() <= 2}
        onClick={() => d().resize(0, -1)}
      />
      <Button
        title={t`+ Row`}
        size="sm"
        variant="outline"
        disabled={d().height() >= 20}
        onClick={() => d().resize(0, 1)}
      />
    </StackHorizontal>
  );
}

export function RelayEditor(props: EditorProps) {
  const { t } = useLingui();
  const draft = createDraft(props.initial);
  const issue = createMemo(() => relayIssue(draft.rows()));
  const feedback = () =>
    ({
      size: t`Choose a rectangle from 3 × 2 to 20 × 20.`,
      symbol: t`Unknown tile.`,
      workers: t`Place both robots.`,
      cargo: t`Match each crate with one goal. Include at least one crate.`,
      portal: t`Place two ends for each portal.`,
      switch: t`Use switches and gates together.`,
      key: t`Place one key per lock.`,
      valid: t`Saving replaces this space’s custom board and starts a shared playtest. Check that it can be solved.`,
    })[issue() ?? 'valid'];
  return (
    <StackVertical gap="sm">
      <Dimensions draft={draft} />
      <Canvas draft={draft} />
      <P role="status">{feedback()}</P>
      <StackHorizontal wrap gap="sm" justify="center">
        <Button
          title={t`Undo edit`}
          variant="outline"
          onClick={draft.undo}
          disabled={!draft.canUndo()}
        />
        <Button title={t`Restore`} variant="outline" onClick={draft.reset} />
        <Button title={t`Cancel`} variant="outline" onClick={props.cancel} />
        <Button
          title={t`Save and play`}
          disabled={props.disabled || !!issue()}
          onClick={() => props.save(draft.rows())}
        />
      </StackHorizontal>
    </StackVertical>
  );
}
