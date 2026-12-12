import { NumberlinkEditor } from '@libs/numberlink-client-ts/numberlink-editor';
import { initialNumberlinkDefinition } from '@libs/numberlink-client-ts/numberlink-editor-actions';
import { NumberlinkPlayer } from '@libs/numberlink-client-ts/numberlink-player';
import { decodeNumberlinkDraft } from '@libs/numberlink-shared-ts/numberlink-definition';
import { numberlinkPuzzleContent } from '@libs/numberlink-shared-ts/numberlink-puzzle-content';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { fireEvent } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { type ComponentProps, createSignal, flush } from 'solid-js';

export type Kv = ComponentProps<typeof KvProvider>['value'];

function settled<Args extends unknown[]>(
  write: (...args: Args) => void
): (...args: Args) => void {
  return (...args) => {
    write(...args);
    flush();
  };
}

export function renderNumberlink(ui: () => JSX.Element, kv?: Kv) {
  const time = createHarnessClock();
  let nextId = 0;
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <IdProvider createId={() => `new-pair-${++nextId}`} random={() => 0.5}>
        <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
          <SurfaceStackProvider>
            {kv === undefined ? (
              ui()
            ) : (
              <KvProvider value={kv}>{ui()}</KvProvider>
            )}
          </SurfaceStackProvider>
        </ThemeProvider>
      </IdProvider>
    </ClockProvider>
  ));
  return { ...view, clock: time.clock };
}

export function stubBoardGeometry(board: HTMLElement, size: number) {
  board.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: size,
    bottom: size,
    width: size,
    height: size,
    toJSON: () => ({}),
  });
  board.setPointerCapture = () => {};
  board.releasePointerCapture = () => {};
}

function pointerOn(board: HTMLElement) {
  return (type: string, x: number, y: number) =>
    fireEvent(
      board,
      new PointerEvent(type, {
        clientX: x,
        clientY: y,
        pointerId: 1,
        button: 0,
        isPrimary: true,
        bubbles: true,
        cancelable: true,
      })
    );
}

function recordPlayerAction(
  definition: string,
  state: () => string,
  setState: (value: string) => void,
  actions: string[]
) {
  return (action: string) => {
    const result = numberlinkPuzzleContent.rules.apply(
      definition,
      state(),
      action
    );
    if (!result.accepted)
      throw new Error('The player emitted an action its rules refuse');
    actions.push(action);
    setState(result.state);
  };
}

export function playerFixture(
  kv?: Kv,
  pathPreview?: ComponentProps<typeof NumberlinkPlayer>['pathPreview']
) {
  const definition = initialNumberlinkDefinition();
  const [snapshot, setSnapshot] = createSignal({ state: '{"paths":[]}' });
  const state = () => snapshot().state;
  const setState = (value: string) => setSnapshot({ state: value });
  const [disabled, setDisabled] = createSignal(false);
  const actions: string[] = [];
  const view = renderNumberlink(
    () => (
      <NumberlinkPlayer
        definition={definition}
        state={state()}
        disabled={disabled()}
        onAction={recordPlayerAction(definition, state, setState, actions)}
        pathPreview={pathPreview}
      />
    ),
    kv
  );
  const board = view.getByRole('group', { name: 'Numberlink board' });
  stubBoardGeometry(board, 240);
  const pointerAt = pointerOn(board);
  const pointer = (type: string, index: number) =>
    pointerAt(type, (index % 3) * 80 + 40, Math.floor(index / 3) * 80 + 40);
  return {
    view,
    board,
    pointer,
    pointerAt,
    state,
    setState: settled(setState),
    actions,
    setDisabled: settled(setDisabled),
    definition,
    refreshState: settled(() => setState(state())),
  };
}

export function editorFixture() {
  const [definition, setDefinition] = createSignal(
    initialNumberlinkDefinition()
  );
  const changes: string[] = [];
  const view = renderNumberlink(() => (
    <NumberlinkEditor
      definition={definition()}
      disabled={false}
      onChange={(next) => {
        changes.push(next);
        setDefinition(next);
      }}
    />
  ));
  const board = () => {
    const parsed = decodeNumberlinkDraft(definition());
    if (!parsed.valid) throw new Error('Editor emitted an unreadable draft');
    return parsed.value;
  };
  return {
    view,
    definition,
    setDefinition: settled(setDefinition),
    board,
    changes,
  };
}
