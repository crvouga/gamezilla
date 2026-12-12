import type {
  BundledPuzzle,
  BundledPuzzlePack,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import { DEFAULT_LEXICON_KEY } from './word-tiles-lexicon';
import { EMPTY_BOARD } from './word-tiles-position';
import { encodePuzzle } from './word-tiles-puzzle';
import { RULESET } from './word-tiles-ruleset';

function relay(
  input: Omit<BundledPuzzle, 'definition'> & {
    readonly racks: readonly [string, string, string];
    readonly target: number;
  }
): BundledPuzzle {
  const {
    racks: [rack, second, third],
    target,
    ...details
  } = input;
  return {
    ...details,
    definition: encodePuzzle({
      ruleset: RULESET.id,
      lexicon: DEFAULT_LEXICON_KEY,
      board: EMPTY_BOARD,
      rack,
      nextRacks: [second, third],
      target,
    }),
  };
}

export const wordTilesSeedPacks: readonly BundledPuzzlePack[] = [
  {
    id: 'three-rack-relay',
    title: 'Three-rack relay',
    description:
      'Play once per rack. Your words stay on the board. Plan all three moves to beat the combined target.',
    puzzles: [
      relay({
        id: 'relay-hooks',
        title: 'Leave a hook',
        difficulty: 'easy',
        description:
          'Start at the star. Leave room to add an S on your last turn.',
        racks: ['CATDOGS', 'OPENART', 'SUNLIE?'],
        target: 21,
        witness: ['play:g8=0.h8=1.i8=2', 'play:i9=0.i10=2', 'play:j8=0'],
      }),
      relay({
        id: 'relay-echo',
        title: 'Echo chamber',
        difficulty: 'easy',
        description:
          'Give the Z a letter bonus, then score it again by extending the word.',
        racks: ['ZOOKEAR', 'SPINATE', 'OWLWARD'],
        target: 90,
        witness: [
          'play:h8=3.i8=5.j8=0.k8=2.l8=1',
          'play:m8=0.m9=4.m10=1.m11=2.m12=6.m13=3.m14=5',
          'play:g14=4.h14=3.i14=2.j14=1.k14=0.l14=5',
        ],
      }),
      relay({
        id: 'relay-parallel',
        title: 'Side by side',
        difficulty: 'medium',
        description:
          'Lay a long opening word. Try placing the X where two words will share it.',
        racks: ['RETAINS', 'BOXEDUP', 'CLAMOUR'],
        target: 145,
        witness: [
          'play:f8=3.g8=5.h8=1.i8=6.j8=2.k8=0.l8=4',
          'play:k7=3.l7=2.m7=6.n7=1',
          'play:i1=0.i2=1.i3=2.i4=3.i5=4.i6=5.i7=6',
        ],
      }),
      relay({
        id: 'relay-bridge',
        title: 'Missing links',
        difficulty: 'hard',
        description:
          'Use a blank to open a crossing for the next rack. Spend all seven tiles for a bonus.',
        racks: ['?TRAPLE', 'JOUNCES', 'SKATING'],
        target: 190,
        witness: [
          'play:e8=0A.f8=4.g8=1.h8=6.i8=2.j8=3.k8=5',
          'play:i3=4.i4=1.i5=3.i6=0.i7=2.i9=5.i10=6',
          'play:h4=6.j4=2.k4=3.l4=0.m4=1.n4=4.o4=5',
        ],
      }),
      relay({
        id: 'relay-edge',
        title: 'To the edge',
        difficulty: 'hard',
        description:
          'Build toward the outer word bonuses. Can the Z reach a letter bonus on the way?',
        racks: ['QUIDATE', 'FROZEN?', 'JUMPERS'],
        target: 260,
        witness: [
          'play:h8=3.i8=2.j8=0.k8=1.l8=4.m8=5',
          'play:k9=5.k10=0.k11=1.k12=2.k13=3.k14=4.k15=6N',
          'play:n2=0.n3=1.n4=2.n5=3.n6=4.n7=5.n8=6',
        ],
      }),
    ],
  },
];
