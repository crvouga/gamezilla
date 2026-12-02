import type { TableCue } from '@pkgs/turn-game-shared-ts/game-cue';
import { HEARTS_PLAYABLE } from './hearts-playable';

const CARDS_IN_DEAL = 52;
const CARDS_IN_TRICK = 4;

type Deal = { readonly cards: number; readonly heartsPlayed: boolean };
type Step = { readonly deal: Deal; readonly cues: readonly TableCue[] };

const NEW_DEAL: Deal = { cards: 0, heartsPlayed: false };

function cardStep(deal: Deal, card: string, lastOfMatch: boolean): Step {
  const heart = card.endsWith('H');
  const cards = deal.cards + 1;
  const cues: TableCue[] = ['card-play'];
  if (heart && !deal.heartsPlayed) cues.push('hearts-broken');
  if (cards % CARDS_IN_TRICK === 0) cues.push('trick-taken');
  if (cards === CARDS_IN_DEAL && !lastOfMatch) cues.push('card-deal');
  return {
    deal:
      cards === CARDS_IN_DEAL
        ? NEW_DEAL
        : { cards, heartsPlayed: deal.heartsPlayed || heart },
    cues,
  };
}

export function heartsCueExamples(): readonly (readonly TableCue[])[] {
  const victory = HEARTS_PLAYABLE.fixtures.firstSideVictory;
  const examples: (readonly TableCue[])[] = [];
  let deal = NEW_DEAL;
  for (const [index, proposal] of victory.entries()) {
    if (proposal.startsWith('commit:')) {
      examples.push(['select']);
      continue;
    }
    const step = cardStep(deal, proposal, index === victory.length - 1);
    deal = step.deal;
    examples.push(step.cues);
  }
  return examples;
}
