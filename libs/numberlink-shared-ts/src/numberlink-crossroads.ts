import type {
  BundledPuzzle,
  BundledPuzzlePack,
} from '@pkgs/turn-game-shared-ts/puzzle-content';

function lesson([
  id,
  title,
  description,
  definition,
  width,
  paths,
  difficulty = 'Easy',
]: [
  string,
  string,
  string,
  string,
  number,
  number[][],
  string?,
]): BundledPuzzle {
  return {
    id: `numberlink-crossroads-${id}`,
    title,
    description,
    definition,
    difficulty,
    witness: paths.map((path, index) =>
      JSON.stringify({
        pairId: String.fromCharCode(65 + index),
        cells: path.map((i) => ({ x: i % width, y: Math.floor(i / width) })),
      })
    ),
  };
}

export const crossroads: BundledPuzzlePack = {
  id: 'numberlink-crossroads',
  title: 'Crossroads',
  description:
    'Explore cutouts, walls, six directions, bridges and portals. Finish with two boards that combine the rules.',
  puzzles: [
    lesson([
      '01',
      'The courtyard',
      'Trace around the central opening. Only the visible tiles count.',
      'NL1:A3/B3/3A/3B;holes=B2,C2,B3,C3',
      4,
      [
        [0, 1, 2, 3, 7, 11],
        [4, 8, 12, 13, 14, 15],
      ],
    ]),
    lesson([
      '02',
      'Detour',
      'The bright bars are walls. Start down from the first 1.',
      'NL1:A2A/4/B2B;walls=A1-B1,B2-C2,D2-D3',
      4,
      [
        [0, 4, 5, 1, 2, 6, 7, 3],
        [8, 9, 10, 11],
      ],
    ]),
    lesson([
      '03',
      'Honeycomb',
      'Follow any shared hex edge. Try moving down and left from the top right.',
      'NL1:A1B/2C/ABC;hex=1',
      3,
      [
        [0, 1, 3, 6],
        [2, 4, 7],
        [5, 8],
      ],
    ]),
    lesson([
      '04',
      'Overpass',
      'Cross the bridge straight in both directions. Each pair keeps its own lane.',
      'NL1:1A1/B1B/1A1;bridge=B2;holes=A1,C1,A3,C3',
      3,
      [
        [1, 4, 7],
        [3, 4, 5],
      ],
    ]),
    lesson([
      '05',
      'Through the looking glass',
      'Enter a letter to jump. Lift, then continue from the other matching letter.',
      'NL1:A2B/4/B2A;teleport=B1,C3',
      4,
      [
        [0, 4, 5, 6, 7, 11],
        [3, 2, 1, 10, 9, 8],
      ],
      'Medium',
    ]),
    lesson([
      '06',
      'Three stories',
      'A hex bridge needs three straight paths. Look for opposite sides.',
      'NL1:1AB/C1C/1BA;bridge=B2;hex=1;holes=A1,A3',
      3,
      [
        [1, 4, 8],
        [2, 4, 7],
        [3, 4, 5],
      ],
      'Medium',
    ]),
    lesson([
      '07',
      'Under the city',
      'Reach the portal from below the walls and fill both bridge lanes.',
      'NL1:A1BC1/3C1/D3D/E4/E1B1A;bridge=C3;teleport=B1,D5;walls=A1-B1,B1-C1',
      5,
      [
        [0, 5, 6, 1, 23, 18, 19, 24],
        [2, 7, 12, 17, 22],
        [3, 4, 9, 8],
        [10, 11, 12, 13, 14],
        [15, 16, 21, 20],
      ],
      'Hard',
    ]),
    lesson([
      '08',
      'Grand junction',
      'Route three lines through the bridge and one through the portal. Watch the wall beside 3.',
      'NL1:A2B1/3C1/BD3/3D1/A3C;bridge=C3;hex=1;holes=C1,E1,A2;teleport=E2,D5;walls=D2-D3',
      5,
      [
        [0, 1, 6, 12, 17, 22, 21, 20],
        [3, 7, 12, 16, 15, 10],
        [8, 9, 23, 24],
        [11, 12, 13, 14, 19, 18],
      ],
      'Expert',
    ]),
  ],
};
