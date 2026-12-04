import {
  PuzzlePacksHomeScreenView,
  type PuzzlePacksHomeScreenViewProps,
} from '@libs/game-puzzle-client-ts/puzzle-packs-home-screen-view';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { screen } from '@solidjs/testing-library';

export const none = (): void => undefined;

export const PUBLISHED_PUZZLE = {
  id: 'revision-1',
  document_id: 'document-1',
  kind: 'puzzle',
  title: 'Count to seven',
  description: '',
  difficulty: 'Easy',
} as const;

export const VIEW: PuzzlePacksHomeScreenViewProps = {
  status: 'ready',
  place: { screen: 'packs' },
  onOpen: none,
  title: 'Counting',
  create: { status: 'idle' },
  canCreatePuzzle: true,
  onCreate: none,
  bundledPacks: [
    {
      id: 'bundled-r1',
      document_id: 'bundled-1',
      kind: 'pack',
      title: 'Starter pack',
      description: '',
      difficulty: '',
      progress: { completed: 2, total: 5 },
    },
  ],
  drafts: [
    {
      id: 'draft-1',
      kind: 'puzzle',
      title: 'Count to eleven',
      status: 'draft',
    },
  ],
  attempts: [
    { id: 'attempt-1', title: 'Count to seven', completed: false },
    { id: 'attempt-2', title: 'Count to nine', completed: true },
  ],
  playtests: [{ id: 'playtest-1', title: 'Count to eleven', completed: false }],
  published: [
    {
      id: 'revision-1',
      document_id: 'document-1',
      kind: 'puzzle',
      title: 'Count to seven',
      description: '',
      difficulty: 'Easy',
    },
  ],
  more: { owned: false, attempts: false, published: false },
  syncing: false,
  onOpenEdition: none,
  onPlay: none,
  onOpenDraft: none,
  onOpenAttempt: none,
  onMoreOwned: none,
  onMoreAttempts: none,
  onMorePublished: none,
};

export type Screen = PuzzlePacksHomeScreenViewProps['place']['screen'];

export function renderPlace(
  place: Screen,
  view: Partial<PuzzlePacksHomeScreenViewProps> = {}
): void {
  renderLibrary({ ...VIEW, ...view, place: { screen: place } });
}

export function buttonNamed(testid: string): HTMLButtonElement {
  const element = screen.getByTestId(testid);
  if (!(element instanceof HTMLButtonElement))
    throw new Error(`${testid} is not a button`);
  return element;
}

export const PLACES = ['packs', 'creations', 'playtests', 'history'] as const;

export const OWN: Record<(typeof PLACES)[number], readonly string[]> = {
  packs: ['content-bundled-bundled-1', 'content-published-revision-1'],
  creations: [
    'content-create-puzzle',
    'content-create-pack',
    'content-draft-draft-1',
    'content-library-tab-playtests',
  ],
  playtests: ['content-attempt-playtest-1'],
  history: ['content-attempt-attempt-1', 'content-attempt-attempt-2'],
};

export function renderLibrary(view: PuzzlePacksHomeScreenViewProps): void {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <PuzzlePacksHomeScreenView {...view} />
    </ThemeProvider>
  ));
}

export function chip(row: HTMLElement, testId: string): HTMLElement {
  const found = row.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  if (found === null) throw new Error(`${testId} is missing`);
  return found;
}

export function renderWide(
  place: Screen,
  view: Partial<PuzzlePacksHomeScreenViewProps> = {}
): void {
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 1440, height: 900 }}>
      <PuzzlePacksHomeScreenView
        {...VIEW}
        {...view}
        place={{ screen: place }}
      />
    </ThemeProvider>
  ));
}
