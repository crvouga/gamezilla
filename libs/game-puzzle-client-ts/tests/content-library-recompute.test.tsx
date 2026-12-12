import { afterEach, expect, test } from 'bun:test';
import { useLibraryLists } from '@libs/game-puzzle-client-ts/content-library-screen';
import type { ContentLibrary } from '@libs/game-puzzle-shared-ts/content-library';
import type { ContentText } from '@libs/moderation-client-ts/use-content-text';
import { markWritten } from '@libs/moderation-shared-ts/user-written';
import { ContentThumbnail } from '@libs/puzzle-workspace-client-ts/content-thumbnail';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';
import { createRoot, createSignal, flush } from 'solid-js';

afterEach(cleanup);

const editionIds = (index: number) => ({
  documentId: `document-${index}`,
  revisionId: `revision-${index}`,
});

function library(count: number): ContentLibrary {
  const rows = Array.from({ length: count }, (_, index) => editionIds(index));
  return {
    documents: rows.map((row) => ({
      id: row.documentId,
      game_id: 'counting',
      owner_id: 'someone',
      kind: 'puzzle',
      working_draft_id: null,
      published_revision_id: row.revisionId,
      publication_count: 1,
      status: 'published',
      published_at: null,
      deleted_at: null,
    })),
    revisions: rows.map((row, index) => ({
      id: row.revisionId,
      document_id: row.documentId,
      game_id: 'counting',
      owner_id: 'someone',
      kind: 'puzzle',
      edition: 1,
      rules_version: 1,
      title: markWritten('puzzleTitle', `Puzzle ${index}`),
      description: markWritten('puzzleDescription', ''),
      definition: `board-${index}`,
      difficulty: 'Easy',
      deleted_at: null,
    })),
    drafts: [],
  };
}

test('reading the lists card by card builds each entry once per library change', () => {
  let titled = 0;
  const text: ContentText = {
    title: (content) => {
      titled++;
      return content?.id ?? '';
    },
    description: () => '',
  };
  createRoot((dispose) => {
    const [content, setContent] = createSignal(library(40), {
      ownedWrite: true,
    });
    const lists = useLibraryLists(
      {
        content,
        play: () => ({ attempts: [], completions: [], positions: [] }),
        pages: {
          published: { documents: () => content().documents },
          owned: { limit: () => 32 },
          attempts: { limit: () => 32 },
        },
      },
      { gameId: 'counting', myId: () => 'me', text }
    );
    const readEveryCard = (): void => {
      for (let card = 0; card < 40; card++) {
        expect(lists.published()[card]?.preview).toBe(`board-${card}`);
      }
    };
    flush();
    readEveryCard();
    expect(titled).toBe(40);
    setContent(library(41));
    flush();
    readEveryCard();
    expect(titled).toBe(81);
    dispose();
  });
});

test('a rebuilt list leaves an unchanged board drawn', () => {
  let drawn = 0;
  const [entry, setEntry] = createSignal({ preview: 'board-7' });
  renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <ContentThumbnail
        kind="puzzle"
        preview={entry().preview}
        renderPreview={(definition) => {
          drawn++;
          return <span data-testid="board">{definition}</span>;
        }}
      />
    </ThemeProvider>
  ));
  flush();
  const before = drawn;
  const board = screen.getByTestId('board');
  setEntry({ preview: 'board-7' });
  flush();
  expect(drawn).toBe(before);
  expect(screen.getByTestId('board')).toBe(board);
  setEntry({ preview: 'board-8' });
  flush();
  expect(screen.getByTestId('board').textContent).toBe('board-8');
});
