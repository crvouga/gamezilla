import { ContentPackItemRow } from '@libs/puzzle-pack-builder-client-ts/content-pack-editor-view';
import type { ContentBuilderStanding } from '@libs/puzzle-publication-client-ts/content-builder-standing';
import {
  ContentPublicationControlsView,
  type ContentPublicationControlsViewProps,
} from '@libs/puzzle-publication-client-ts/content-publication-controls-view';
import {
  ContentAuthorScreenView,
  type ContentAuthorScreenViewProps,
} from '@libs/puzzle-workspace-client-ts/content-author-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

export function buttonNamed(testid: string): HTMLButtonElement {
  const element = screen.getByTestId(testid);
  if (!(element instanceof HTMLButtonElement))
    throw new Error(`${testid} is not a button`);
  return element;
}

export const DESKTOP = { width: 1440, height: 900 } as const;
export const PHONE = { width: 390, height: 844 } as const;

export function mount(
  ui: () => JSX.Element,
  size: { width: number; height: number } = DESKTOP
): void {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={size}>
        <ToastProvider>{ui()}</ToastProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

export const resolved = async (): Promise<void> => undefined;

export function publication(
  overrides: Partial<ContentPublicationControlsViewProps> = {}
): JSX.Element {
  return (
    <ContentPublicationControlsView
      copyState={{ kind: 'draft' }}
      kind="pack"
      validation="unchecked"
      validationMessage=""
      proven={false}
      pending={null}
      published={false}
      disabled={false}
      onValidate={resolved}
      onPublish={resolved}
      onViewPublication={() => undefined}
      onWithdraw={() => undefined}
      {...overrides}
    />
  );
}

export function variants(): {
  validate: string | null;
  publish: string | null;
} {
  return {
    validate: screen
      .getByTestId('content-validate')
      .getAttribute('data-variant'),
    publish: screen.getByTestId('content-publish').getAttribute('data-variant'),
  };
}

export function row(
  id: string,
  first: boolean,
  last: boolean,
  onOpen: () => void = () => undefined
): JSX.Element {
  return (
    <ContentPackItemRow
      id={id}
      position={first ? 1 : 2}
      title={`Puzzle ${id}`}
      caption=""
      status="published"
      first={first}
      last={last}
      disabled={false}
      open="edit"
      onOpen={onOpen}
      onUp={() => undefined}
      onDown={() => undefined}
      onRemove={() => undefined}
    />
  );
}

export function before(a: Element, b: Element): boolean {
  return (
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}

export type Place = ContentAuthorScreenViewProps['place'];

export const PLACES: readonly Place[] = [
  { screen: 'details' },
  { screen: 'board' },
  { screen: 'preview', puzzleId: null },
  { screen: 'publish' },
  { screen: 'copies' },
];

export function builder(
  overrides: Partial<ContentAuthorScreenViewProps> = {}
): JSX.Element {
  return (
    <ContentAuthorScreenView
      status="ready"
      documentId="doc-1"
      draftId="draft-1"
      kind="pack"
      body={{
        title: 'Weekend counts',
        description: 'Three counts that get harder.',
        difficulty: '',
        definition: '',
      }}
      save={{ saving: false, dirty: false, error: null }}
      conflicted={false}
      metadataDisabled={false}
      disabled={false}
      place={{ screen: 'board' }}
      onOpen={() => undefined}
      standing={{ kind: 'validate', invalid: false }}
      copies={2}
      history={<span data-testid="history" />}
      publication={publication()}
      stage={<span data-testid="editor" />}
      preview={<span data-testid="solver-view" />}
      keptCopies={<span data-testid="copies" />}
      onChangeBody={() => undefined}
      onSaveAgain={() => undefined}
      onReturnToLibrary={() => undefined}
      onLeave={() => undefined}
      {...overrides}
    />
  );
}

export const OWN: Record<Place['screen'], string> = {
  details: 'content-title',
  board: 'editor',
  preview: 'solver-view',
  publish: 'content-validate',
  copies: 'copies',
};

export const STANDINGS: readonly [
  ContentBuilderStanding,
  string,
  string | null,
  string | null,
][] = [
  [
    { kind: 'puzzles', waiting: ['Count to nine'] },
    '1 puzzle in the pack is still a draft',
    'content-open-waiting',
    'Finish Count to nine',
  ],
  [{ kind: 'fix' }, 'Fix the board, then playtest', null, null],
  [
    { kind: 'playtest' },
    'Playtest next, then validate',
    'content-open-publish',
    'Playtest',
  ],
  [
    { kind: 'validate', invalid: false },
    'Validate next, then publish',
    'content-open-publish',
    'Validate',
  ],
  [
    { kind: 'validate', invalid: true },
    'Validation found something to fix',
    'content-open-publish',
    'Correct the draft',
  ],
  [{ kind: 'publish' }, 'Ready to publish', 'content-open-publish', 'Publish'],
  [
    { kind: 'published', current: true },
    'Published',
    'content-view-publication',
    'View published',
  ],
  [{ kind: 'reading' }, 'Checking publication', null, null],
  [
    { kind: 'pending', connection: 'online' },
    'Awaiting confirmation',
    null,
    null,
  ],
  [
    { kind: 'pending', connection: 'offline' },
    'Waiting for connection',
    null,
    null,
  ],
  [{ kind: 'published', current: false }, 'Previously published', null, null],
];

export const PLACE_NAMES: Record<Place['screen'], string> = {
  details: 'Details',
  board: 'Puzzles',
  preview: 'Preview',
  publish: 'Check and publish',
  copies: 'Draft copies',
};
