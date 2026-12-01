import type { JSX } from '@solidjs/web';
import { createMemo, createSignal } from 'solid-js';
import {
  COUNTING_STARTER,
  LIBRARY_STORY_ARGS,
} from './content-library-story.example';
import {
  type ContentLibraryEdition,
  PuzzlePacksHomeScreenView,
} from './puzzle-packs-home-screen-view';

const PAGE_SIZE = 12;
const PUBLISHED_PAGES = 3;

const STARTER_TITLES = [
  'Nine squares',
  'Panorama',
  'Ten squares',
  'Winding roads',
  'Skyline',
  'Eleven squares',
  'Twelve squares',
  'Crowded harbor',
  'Grand weave',
  'Marathon',
] as const;

export const MANY_STARTER_PACKS: readonly ContentLibraryEdition[] = [
  ...STARTER_TITLES.map((title, index) => ({
    ...COUNTING_STARTER,
    id: `bundled-many-${index}`,
    document_id: `bundled-many-${index}`,
    title,
    progress: { completed: 0, total: 32 },
  })),
  ...Array.from({ length: 12 }, (_, index) => ({
    ...COUNTING_STARTER,
    id: `bundled-grid-${index}`,
    document_id: `bundled-grid-${index}`,
    title: `Grid ${index + 4}×${index + 4}`,
    progress: { completed: 0, total: 32 },
  })),
];

function publishedPage(page: number): readonly ContentLibraryEdition[] {
  return Array.from({ length: PAGE_SIZE }, (_, index) => {
    const number = page * PAGE_SIZE + index + 1;
    return {
      id: `7c1e0a00-0000-4000-8000-${String(number).padStart(12, '0')}`,
      document_id: `published-${number}`,
      kind: 'puzzle' as const,
      title: `Count to ${number}`,
      description: '',
      difficulty: number % 2 === 0 ? 'Easy' : 'Medium',
      preview: `target:${number}`,
    };
  });
}

/**
 * The pack list the way a person scrolls it: pages of other people's
 * puzzles arrive as the spinner nears the visible area, and the spinner goes
 * once the last page is in.
 */
export function PagedPacksExample(): JSX.Element {
  const [pages, setPages] = createSignal(1);
  const published = createMemo(() =>
    Array.from({ length: pages() }, (_, page) => publishedPage(page)).flat()
  );
  return (
    <PuzzlePacksHomeScreenView
      {...LIBRARY_STORY_ARGS}
      bundledPacks={MANY_STARTER_PACKS}
      published={published()}
      more={{
        owned: false,
        attempts: false,
        published: pages() < PUBLISHED_PAGES,
      }}
      onMorePublished={() => setPages((count) => count + 1)}
    />
  );
}
