import type { ContentKind } from '@libs/game-puzzle-shared-ts/content-types';
import type { ContentPublicationCopyState } from './content-publication-copy-state';
import {
  type PublicationStep,
  publicationNextStep,
} from './content-publication-steps';

export type ContentBuilderStanding =
  | { readonly kind: 'puzzles'; readonly waiting: readonly string[] }
  | { readonly kind: 'fix' }
  | { readonly kind: 'playtest' }
  | { readonly kind: 'validate'; readonly invalid: boolean }
  | { readonly kind: 'publish' }
  | { readonly kind: 'reading' }
  | { readonly kind: 'pending'; readonly connection: 'online' | 'offline' }
  | { readonly kind: 'published'; readonly current: boolean };

export type ContentBuilderStandingInput = {
  readonly kind: ContentKind;
  readonly validation: 'unchecked' | 'valid' | 'invalid' | null;
  readonly proven: boolean;
  readonly waitingOn: readonly string[];
  readonly copyState: ContentPublicationCopyState;
  readonly playable?: boolean | undefined;
};

export function contentBuilderNextStep(
  input: ContentBuilderStandingInput
): PublicationStep {
  if (input.copyState.kind === 'pending' || input.copyState.kind === 'edition')
    return 'publish';
  return publicationNextStep({
    validation: input.validation,
    needsProof: input.kind === 'puzzle' && !input.proven,
    waiting: input.kind === 'pack' && input.waitingOn.length > 0,
  });
}

function sentStanding(
  input: ContentBuilderStandingInput,
  next: PublicationStep
): ContentBuilderStanding | null {
  const copy = input.copyState;
  if (copy.kind === 'pending')
    return { kind: 'pending', connection: copy.connection };
  if (copy.kind === 'edition')
    return { kind: 'published', current: copy.current };
  return copy.kind === 'reading' && next === 'publish'
    ? { kind: 'reading' }
    : null;
}

export function contentBuilderStanding(
  input: ContentBuilderStandingInput
): ContentBuilderStanding {
  const next = contentBuilderNextStep(input);
  const sent = sentStanding(input, next);
  if (sent !== null) return sent;
  if (next === 'puzzles') return { kind: 'puzzles', waiting: input.waitingOn };
  if (next === 'playtest')
    return input.playable === false ? { kind: 'fix' } : { kind: 'playtest' };
  return next === 'validate'
    ? { kind: 'validate', invalid: input.validation === 'invalid' }
    : { kind: 'publish' };
}
