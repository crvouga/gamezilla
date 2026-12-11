type Opening = { readonly name: string; readonly line: string };

const OPENINGS: readonly Opening[] = [
  ['Open Game', 'e4 e5'],
  ["King's Knight Opening", 'e4 e5 Nf3'],
  ['Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3'],
  ['Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3'],
  ['Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3'],
  ['Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
  ['Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Ruy Lopez, Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6'],
  ['Ruy Lopez, Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4'],
  ['Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 d4'],
  ['Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5'],
  ['Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3 Bb4'],
  ['Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4'],
  ['Petrov Defense', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5'],
  ['Philidor Defense', 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6'],
  ["King's Gambit", 'e4 e5 f4 exf4 Nf3 g5'],
  ['Vienna Game', 'e4 e5 Nc3 Nf6 f4 d5'],
  ["Bishop's Opening", 'e4 e5 Bc4 Nf6 d3'],
  ['Center Game', 'e4 e5 d4 exd4 Qxd4'],
  ['Danish Gambit', 'e4 e5 d4 exd4 c3 dxc3 Bc4'],
  ['Sicilian Defense', 'e4 c5'],
  ['Sicilian Defense', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  [
    'Sicilian, Najdorf Variation',
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5',
  ],
  [
    'Sicilian, Dragon Variation',
    'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3',
  ],
  ['Sicilian Defense', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'],
  ['Sicilian Defense', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
  ['Sicilian, Closed Variation', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7'],
  ['Sicilian, Alapin Variation', 'e4 c5 c3 d5 exd5 Qxd5 d4'],
  ['French Defense', 'e4 e6'],
  ['French Defense', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7'],
  ['French, Advance Variation', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3'],
  ['French, Exchange Variation', 'e4 e6 d4 d5 exd5 exd5'],
  ['French, Tarrasch Variation', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7'],
  ['Caro-Kann Defense', 'e4 c6'],
  ['Caro-Kann Defense', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6'],
  ['Caro-Kann, Advance Variation', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6'],
  ['Caro-Kann, Exchange Variation', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6'],
  ['Scandinavian Defense', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6'],
  ['Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7'],
  ['Modern Defense', 'e4 g6 d4 Bg7 Nc3 d6'],
  ['Alekhine Defense', 'e4 Nf6 e5 Nd5 d4 d6'],
  ["Queen's Pawn Game", 'd4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3'],
  ["Queen's Gambit", 'd4 d5 c4'],
  ["Queen's Gambit Declined", 'd4 d5 c4 e6'],
  ["Queen's Gambit Declined", 'd4 Nf6 c4 e6 Nc3 d5'],
  ["Queen's Gambit Declined", 'd4 Nf6 c4 e6 Nf3 d5'],
  ["Queen's Gambit Declined", 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6'],
  [
    "Queen's Gambit Declined, Exchange Variation",
    'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7',
  ],
  ["Queen's Gambit Accepted", 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5'],
  ['Slav Defense', 'd4 d5 c4 c6'],
  ['Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5'],
  ['Semi-Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7'],
  ['London System', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2'],
  ['London System', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3'],
  ['London System', 'd4 d5 Nf3 Nf6 Bf4 e6 e3'],
  ["King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
  ['Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5'],
  ["Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6'],
  ['Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O'],
  ['Benoni Defense', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6'],
  ['Dutch Defense', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7'],
  ['Trompowsky Attack', 'd4 Nf6 Bg5 e6 e4 h6'],
  ['English Opening', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3'],
  ['English Opening', 'c4 c5 Nf3 Nf6 Nc3 Nc6'],
  ['English Opening', 'c4 Nf6 Nc3 e6 e4 d5'],
  ['Réti Opening', 'Nf3 d5 c4 e6 g3 Nf6 Bg2'],
  ["King's Indian Attack", 'Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3'],
  ["Bird's Opening", 'f4 d5 Nf3 Nf6 e3 g6'],
  ['Nimzo-Larsen Attack', 'b3 e5 Bb2 Nc6 e3 d5'],
].map(([name = '', line = '']) => ({ name, line }));

function startsWith(line: string, opening: string): boolean {
  return line === opening || line.startsWith(`${opening} `);
}

export function inBook(labels: readonly string[]): boolean {
  const played = labels.join(' ');
  return OPENINGS.some(({ line }) => startsWith(line, played));
}

const NAMED_FROM = 3;

function sharedWith(opening: Opening, labels: readonly string[]): number {
  const line = opening.line.split(' ');
  const parted = line.findIndex((move, index) => labels[index] !== move);
  return parted < 0 ? line.length : parted;
}

function reached(labels: readonly string[]): string | null {
  const played = labels.join(' ');
  return (
    OPENINGS.reduce<Opening | null>(
      (furthest, opening) =>
        startsWith(played, opening.line) &&
        opening.line.length > (furthest?.line.length ?? 0)
          ? opening
          : furthest,
      null
    )?.name ?? null
  );
}

function unmistakable(labels: readonly string[]): string | null {
  const shared = OPENINGS.map((opening) => sharedWith(opening, labels));
  const most = Math.max(...shared);
  if (most < NAMED_FROM) return null;
  const names = new Set(
    OPENINGS.filter((_, index) => shared[index] === most).map(
      ({ name }) => name
    )
  );
  const [name = null] = names;
  return names.size === 1 ? name : null;
}

export function openingName(labels: readonly string[]): string | null {
  if (labels.length < NAMED_FROM) return null;
  return unmistakable(labels) ?? reached(labels);
}
