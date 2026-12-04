import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export type HeartsSeatShown = {
  readonly name: string;
  readonly facts: readonly string[];
  readonly deciding: boolean;
  readonly played: string | null;
};

export type HeartsCardShown = {
  readonly card: string;
  readonly label: string;
  readonly face: readonly string[];
  readonly chosen: boolean;
  readonly allowed: boolean;
};

export type HeartsTableShown = {
  readonly seats: Readonly<Partial<Record<GameSide, HeartsSeatShown>>>;
  readonly hand: readonly HeartsCardShown[];
  readonly center: string;
  readonly pass: { readonly label: string; readonly enabled: boolean } | null;
  readonly cardsOnPage: readonly string[];
};

const SIDES: readonly GameSide[] = ['white', 'black', 'red', 'blue'];

const ENTITIES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

function unescape(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e] ?? e);
}

function attributes(tag: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const match of tag.matchAll(/([a-z-]+)="([^"]*)"/g))
    found.set(
      present(match[1], 'match[1]'),
      unescape(present(match[2], 'match[2]'))
    );
  return found;
}

function words(markup: string): string[] {
  return markup
    .split(/<[^>]*>/)
    .map((text) => unescape(text).trim())
    .filter((text) => text !== '');
}

function playedShown(html: string, seat: string): string | null {
  for (const match of html.matchAll(/<span([^>]*)>/g)) {
    const attrs = attributes(present(match[1], 'match[1]'));
    if (attrs.get('data-testid') !== `${seat}-played`) continue;
    const card = attrs.get('data-card') ?? '';
    return /^[2-9TJQKA][CDSH]$/.test(card) ? card : null;
  }
  return null;
}

function seatsShown(
  html: string,
  board: string
): Partial<Record<GameSide, HeartsSeatShown>> {
  const seats: Partial<Record<GameSide, HeartsSeatShown>> = {};
  for (const match of html.matchAll(/<section([^>]*)>([\s\S]*?)<\/section>/g)) {
    const attrs = attributes(present(match[1], 'match[1]'));
    const side = SIDES.find(
      (each) => attrs.get('data-testid') === `${board}-seat-${each}`
    );
    if (side === undefined) continue;
    const body = present(match[2], 'match[2]');
    const name = attrs.get('aria-label') ?? '';
    const facts = words(body);
    seats[side] = {
      name,
      facts: facts.filter((fact) => fact !== name),
      deciding: attrs.get('aria-current') === 'step',
      played: playedShown(html, `${board}-seat-${side}`),
    };
  }
  return seats;
}

function handShown(html: string, board: string): HeartsCardShown[] {
  const hand: HeartsCardShown[] = [];
  for (const match of html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
    const attrs = attributes(present(match[1], 'match[1]'));
    const testId = attrs.get('data-testid') ?? '';
    if (!testId.startsWith(`${board}-card-`)) continue;
    hand.push({
      card: testId.slice(`${board}-card-`.length),
      label: attrs.get('aria-label') ?? '',
      face: words(present(match[2], 'match[2]')),
      chosen: attrs.get('aria-pressed') === 'true',
      allowed: attrs.get('aria-disabled') !== 'true',
    });
  }
  return hand;
}

function passShown(html: string, board: string): HeartsTableShown['pass'] {
  for (const match of html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
    const attrs = attributes(present(match[1], 'match[1]'));
    if (attrs.get('data-testid') !== `${board}-pass`) continue;
    return {
      label: words(present(match[2], 'match[2]')).join(' '),
      enabled: !attrs.has('disabled') && attrs.get('aria-disabled') !== 'true',
    };
  }
  return null;
}

export function heartsTableShownIn(
  html: string,
  board: string
): HeartsTableShown {
  const center = new RegExp(
    `<p[^>]*data-testid="${board}-center"[^>]*>([\\s\\S]*?)</p>`
  ).exec(html)?.[1];
  return {
    seats: seatsShown(html, board),
    hand: handShown(html, board),
    center: center === undefined ? '' : words(center).join(' '),
    pass: passShown(html, board),
    cardsOnPage: [...html.matchAll(/data-card="([2-9TJQKA][CDSH])"/g)].map(
      (match) => present(match[1], 'match[1]')
    ),
  };
}
