import {
  puzzleContentAttemptsOwned,
  puzzleContentCompletionsOwned,
  puzzleContentPositionsOwned,
} from './attempt-query';
import {
  puzzleContentDraftCopies,
  puzzleContentEditions,
  puzzleContentPackItems,
} from './content-detail-queries';
import { puzzleContentDocumentsById } from './content-document-query';
import {
  puzzleContentOwned,
  puzzleContentPlatformPacks,
  puzzleContentPublished,
} from './content-queries';

export const CONTENT_QUERIES = [
  puzzleContentOwned,
  puzzleContentPublished,
  puzzleContentPlatformPacks,
  puzzleContentDraftCopies,
  puzzleContentEditions,
  puzzleContentPackItems,
  puzzleContentAttemptsOwned,
  puzzleContentPositionsOwned,
  puzzleContentCompletionsOwned,
  puzzleContentDocumentsById,
] as const;
