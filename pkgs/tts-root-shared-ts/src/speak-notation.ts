const PIECES = [
  ['K', 'king'],
  ['Q', 'queen'],
  ['R', 'rook'],
  ['B', 'bishop'],
  ['N', 'knight'],
] as const;

const MOVE_END = '([a-h][1-8])(?![A-Za-z0-9])';

const READINGS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:O-O-O|0-0-0)/g, 'castles queenside'],
  [/\b(?:O-O|0-0)/g, 'castles kingside'],
  ...PIECES.flatMap(([letter, name]): [RegExp, string][] => [
    [
      new RegExp(`\\b${letter}([a-h]?[1-8]?)x${MOVE_END}`, 'g'),
      `${name} $1 takes $2`,
    ],
    [new RegExp(`\\b${letter}([a-h]?[1-8]?)${MOVE_END}`, 'g'), `${name} $1 $2`],
    [new RegExp(`\\b([a-h][18])=${letter}\\b`, 'g'), `$1 becomes a ${name}`],
  ]),
  [/\b([a-h])x([a-h][1-8])(?![A-Za-z0-9])/g, '$1 takes $2'],
  [/\b([a-h][1-8]|becomes a [a-z]+|[a-z]+side)\+/g, '$1 check'],
  [/\b([a-h][1-8]|becomes a [a-z]+|[a-z]+side)#/g, '$1 checkmate'],
  [/ {2,}/g, ' '],
];

export function speakNotation(text: string): string {
  return READINGS.reduce(
    (spoken, [written, reading]) => spoken.replace(written, reading),
    text
  );
}
