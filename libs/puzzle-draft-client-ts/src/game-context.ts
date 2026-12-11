import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { PuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import type { Accessor } from 'solid-js';
import type {
  ContentPlace,
  ContentSection,
  ContentSubject,
} from './content-places';
import type { PuzzleContentClient } from './puzzle-content-client';

export type ContentGame = {
  readonly id: string;
  readonly title: string;
  readonly content: PuzzleContent;
  readonly client: PuzzleContentClient;
  readonly catalog: PuzzleContentCatalog;
  readonly section: ContentSection;
  readonly open: (subject: ContentSubject) => void;
  readonly back: () => void;
  readonly openPacks?: () => void;
};

const ContentGameContext = defineContext<ContentGame>('PuzzleContentGame');
export const ContentGameProvider = ContentGameContext.Provider;
export const useContentGame = ContentGameContext.use;

export type ContentPlaceNavigation = {
  readonly place: Accessor<ContentPlace>;
  readonly open: (place: ContentPlace) => void;
};

const ContentPlaceContext =
  defineContext<ContentPlaceNavigation>('PuzzleContentPlace');
export const ContentPlaceProvider = ContentPlaceContext.Provider;
export const useContentPlace = ContentPlaceContext.use;
