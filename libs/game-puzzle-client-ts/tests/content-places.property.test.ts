import { describe, expect, test } from 'bun:test';
import {
  CONTENT_PLACES,
  type ContentPlace,
  type ContentSection,
  type ContentStage,
  type ContentSubject,
  contentPlaceOf,
  decodeContentTrail,
  encodeContentTrail,
  openContentSubject,
  contentStageOf as stageOf,
} from '@libs/puzzle-draft-client-ts/content-places';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  type OpenedPlace,
  placeBehind,
  placeIn,
  stageShows,
} from '@pkgs/turn-game-client-ts/screen-places';
import fc from 'fast-check';

const SECTIONS: readonly ContentSection[] = ['play', 'build', 'history'];
const contentStageOf = (
  open: ContentSubject,
  section: ContentSection = 'play'
) => stageOf(open, section);

const subject = fc.oneof(
  fc.constant<ContentSubject>({ kind: 'library' }),
  fc
    .constantFrom('doc-a', 'doc-b')
    .map((documentId): ContentSubject => ({ kind: 'builder', documentId })),
  fc.constantFrom('rev-a', 'rev-b').chain((revisionId) =>
    fc.constantFrom(null, 'pack-a').map(
      (packRevisionId): ContentSubject => ({
        kind: 'edition',
        revisionId,
        packRevisionId,
      })
    )
  ),
  fc
    .constantFrom('attempt-a', 'attempt-b')
    .map((attemptId): ContentSubject => ({ kind: 'attempt', attemptId }))
);

const place = fc.oneof(
  fc.constantFrom<ContentPlace>(
    { screen: 'packs' },
    { screen: 'creations' },
    { screen: 'playtests' },
    { screen: 'history' },
    { screen: 'details' },
    { screen: 'board' },
    { screen: 'publish' },
    { screen: 'copies' },
    { screen: 'edition' },
    { screen: 'attempt' },
    { screen: 'progress' }
  ),
  fc
    .constantFrom(null, 'puzzle-a', 'puzzle-b')
    .map((puzzleId): ContentPlace => ({ screen: 'preview', puzzleId }))
);

type Step =
  | { readonly kind: 'open'; readonly subject: ContentSubject }
  | { readonly kind: 'place'; readonly place: ContentPlace }
  | { readonly kind: 'back' };

const step = fc.oneof(
  subject.map((opened): Step => ({ kind: 'open', subject: opened })),
  place.map((opened): Step => ({ kind: 'place', place: opened })),
  fc.constant<Step>({ kind: 'back' })
);

type Seen = {
  readonly subject: ContentSubject;
  readonly place: ContentPlace;
  readonly left: boolean;
};

function walk(steps: readonly Step[]): Seen[] {
  let open: ContentSubject = { kind: 'library' };
  let opened: OpenedPlace<ContentStage, ContentPlace> | null = null;
  const seen: Seen[] = [];
  for (const next of steps) {
    const stage = contentStageOf(open);
    let left = false;
    if (next.kind === 'open') {
      open = next.subject;
      opened = null;
    }
    if (next.kind === 'place') opened = { stage, place: next.place };
    if (next.kind === 'back') {
      const behind: ContentPlace | null = placeBehind(
        CONTENT_PLACES,
        stage,
        placeIn(CONTENT_PLACES, stage, opened)
      );
      if (behind === null) left = true;
      else opened = { stage, place: behind };
    }
    seen.push({
      subject: open,
      place: placeIn(CONTENT_PLACES, contentStageOf(open), opened),
      left,
    });
  }
  return seen;
}

describe('puzzle library places', () => {
  test('whatever is opened, the place shown is one its stage shows', () => {
    assertProperty(
      'shown place belongs to its stage',
      fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
        for (const seen of walk(steps)) {
          const stage = contentStageOf(seen.subject);
          expect(stageShows(CONTENT_PLACES, stage, seen.place)).toBe(true);
          expect(contentPlaceOf(stage, seen.place)).toEqual(seen.place);
        }
      })
    );
  });

  test('opening anything lands on its home, also another of the same kind', () => {
    assertProperty(
      'opening resets the place',
      fc.property(
        fc.array(step, { maxLength: 20 }),
        subject,
        (before, next) => {
          const seen = walk([...before, { kind: 'open', subject: next }]).at(
            -1
          );
          expect(seen?.place).toEqual(
            CONTENT_PLACES.home[contentStageOf(next)]
          );
        }
      )
    );
  });

  test('a place opened in one stage never shows in another', () => {
    assertProperty(
      'another stage shows its own home',
      fc.property(subject, place, subject, (from, opened, to) => {
        fc.pre(contentStageOf(from) !== contentStageOf(to));
        expect(
          placeIn(CONTENT_PLACES, contentStageOf(to), {
            stage: contentStageOf(from),
            place: opened,
          })
        ).toEqual(CONTENT_PLACES.home[contentStageOf(to)]);
      })
    );
  });
});

describe('puzzle library places', () => {
  test('Back reaches the home, then leaves, in a bounded number of steps', () => {
    assertProperty(
      'back terminates at the home',
      fc.property(subject, place, (open, opened) => {
        const stage = contentStageOf(open);
        let shown: ContentPlace | null = placeIn(CONTENT_PLACES, stage, {
          stage,
          place: opened,
        });
        for (
          let steps = 0;
          shown !== null && steps <= CONTENT_PLACES.screens[stage].length;
          steps++
        ) {
          shown = placeBehind(CONTENT_PLACES, stage, shown);
        }
        expect(shown).toBeNull();
      })
    );
  });

  test("a stage's view is never handed another stage's place", () => {
    assertProperty(
      'contentPlaceOf falls back to the home',
      fc.property(subject, place, (open, any) => {
        const stage = contentStageOf(open);
        const shown = contentPlaceOf(stage, any);
        expect(stageShows(CONTENT_PLACES, stage, shown)).toBe(true);
        if (!stageShows(CONTENT_PLACES, stage, any))
          expect(shown).toEqual(CONTENT_PLACES.home[stage]);
      })
    );
  });

  test("every section opens on its own list, never another section's", () => {
    for (const section of SECTIONS) {
      const stage = stageOf({ kind: 'library' }, section);
      expect(stage).toBe(section);
      expect(
        stageShows(CONTENT_PLACES, stage, CONTENT_PLACES.home[stage])
      ).toBe(true);
      for (const other of SECTIONS.filter((entry) => entry !== section))
        expect(
          stageShows(CONTENT_PLACES, stage, CONTENT_PLACES.home[other])
        ).toBe(false);
    }
  });
});

const keyOf = (entry: ContentSubject): string => JSON.stringify(entry);

const isLibraryEntry = (entry: ContentSubject): boolean =>
  entry.kind === 'library';

describe('puzzle library places', () => {
  test('Back retraces what was opened: a puzzle to its pack, then the list', () => {
    assertProperty(
      'the trail opens over and returns to what was open',
      fc.property(fc.array(subject, { maxLength: 20 }), (opened) => {
        let trail: readonly ContentSubject[] = [{ kind: 'library' }];
        for (const next of opened) {
          trail = openContentSubject(trail, next);
          expect(trail[0]).toEqual({ kind: 'library' });
          expect(trail.at(-1)).toEqual(next);
          const keys = trail.map(keyOf);
          expect(trail.filter(isLibraryEntry).length).toBe(1);
          for (let index = 1; index < trail.length; index += 1)
            expect(
              trail[index - 1]?.kind === 'attempt' &&
                trail[index]?.kind === 'attempt'
            ).toBe(false);
          expect(keys.length).toBeLessThanOrEqual(opened.length + 1);
        }
      })
    );
  });

  test('the next puzzle replaces the board it was opened from', () => {
    const pack: ContentSubject = {
      kind: 'edition',
      revisionId: 'pack-a',
      packRevisionId: null,
    };
    const first: ContentSubject = { kind: 'attempt', attemptId: 'attempt-a' };
    const second: ContentSubject = { kind: 'attempt', attemptId: 'attempt-b' };
    let trail = openContentSubject([{ kind: 'library' }], pack);
    trail = openContentSubject(trail, first);
    trail = openContentSubject(trail, second);
    expect(trail).toEqual([{ kind: 'library' }, pack, second]);
    expect(openContentSubject(trail, pack)).toEqual([
      { kind: 'library' },
      pack,
    ]);
    expect(openContentSubject(trail, { kind: 'library' })).toEqual([
      { kind: 'library' },
    ]);
  });
});

describe('puzzle library places', () => {
  test("a pack's previewed puzzle leads back to the pack's preview, then the board", () => {
    const puzzle: ContentPlace = { screen: 'preview', puzzleId: 'puzzle-a' };
    expect(placeBehind(CONTENT_PLACES, 'builder', puzzle)).toEqual({
      screen: 'preview',
      puzzleId: null,
    });
    expect(
      placeBehind(CONTENT_PLACES, 'builder', {
        screen: 'preview',
        puzzleId: null,
      })
    ).toEqual({ screen: 'board' });
    expect(
      placeBehind(CONTENT_PLACES, 'builder', { screen: 'board' })
    ).toBeNull();
    for (const screen of ['details', 'publish', 'copies'] as const)
      expect(placeBehind(CONTENT_PLACES, 'builder', { screen })).toEqual({
        screen: 'board',
      });
    expect(
      placeBehind(CONTENT_PLACES, 'attempt', { screen: 'progress' })
    ).toEqual({ screen: 'attempt' });
    expect(
      placeBehind(CONTENT_PLACES, 'build', { screen: 'playtests' })
    ).toEqual({ screen: 'creations' });
  });
});

describe('puzzle library trail kept in the address', () => {
  const trail = fc
    .array(subject, { maxLength: 6 })
    .map((opened) => opened.reduce(openContentSubject, [{ kind: 'library' }]));

  test('what is opened comes back unchanged after a refresh', () => {
    assertProperty(
      'trail round trip',
      fc.property(trail, fc.constantFrom(...SECTIONS), (opened, section) => {
        expect(
          decodeContentTrail(section, encodeContentTrail(section, opened))
        ).toEqual(opened);
      })
    );
  });

  test('a trail kept for another section, or garbled, opens the library', () => {
    const library: readonly ContentSubject[] = [{ kind: 'library' }];
    const kept = encodeContentTrail('play', [
      { kind: 'library' },
      { kind: 'attempt', attemptId: 'attempt-a' },
    ]);
    expect(decodeContentTrail('build', kept)).toEqual(library);
    expect(decodeContentTrail('play', 'not json')).toEqual(library);
    expect(
      decodeContentTrail('play', '{"section":"play","trail":[{}]}')
    ).toEqual(library);
    expect(decodeContentTrail('play', undefined)).toEqual(library);
  });
});
