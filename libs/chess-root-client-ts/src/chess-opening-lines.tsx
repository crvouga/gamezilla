import { t } from '@lingui/core/macro';

function kingPawnIdeas(): Readonly<Record<string, string>> {
  return {
    'Italian Game': t`The Italian Game. The bishop on c4 eyes f7, a soft spot by the king.`,
    'Giuoco Piano': t`The Giuoco Piano, the quiet game. Slow to start, but it heats up.`,
    'Evans Gambit': t`The Evans Gambit: a pawn given up to open lines fast.`,
    'Two Knights Defense': t`The Two Knights. Black hits back at e4 right away.`,
    'Fried Liver Attack': t`The Fried Liver: a knight for an attack on the king. Sharp stuff.`,
    'Ruy Lopez': t`The Ruy Lopez. The bishop leans on the knight that guards e5.`,
    'Ruy Lopez, Exchange Variation': t`The Exchange Ruy Lopez: doubled pawns for Black, two bishops in return.`,
    'Ruy Lopez, Berlin Defense': t`The Berlin. Famous for being very hard to break down.`,
    'Scotch Game': t`The Scotch Game. The center opens early, so pieces get moving.`,
    'Four Knights Game': t`The Four Knights. Balanced and sensible on both sides.`,
    'Petrov Defense': t`The Petrov. Black answers an attack with the same attack.`,
    'Philidor Defense': t`The Philidor. Solid for Black, if a little cramped.`,
    "King's Gambit": t`The King's Gambit: a pawn offered for a fast attack. Old and bold.`,
    'Vienna Game': t`The Vienna. White keeps the f-pawn free to push.`,
    "Bishop's Opening": t`The Bishop's Opening. The bishop looks at f7 before anything else.`,
    'Danish Gambit': t`The Danish Gambit: pawns given up for two powerful bishops.`,
  };
}

function kingPawnDefenses(): Readonly<Record<string, string>> {
  return {
    'Sicilian Defense': t`The Sicilian. Black fights for d4 from the side. Expect a scrap.`,
    'Sicilian, Najdorf Variation': t`The Najdorf. That little a6 move keeps pieces out of b5.`,
    'Sicilian, Dragon Variation': t`The Dragon. Black's bishop on g7 rakes the long diagonal.`,
    'Sicilian, Closed Variation': t`The Closed Sicilian. A slower game, played on the kingside.`,
    'Sicilian, Alapin Variation': t`The Alapin. White prepares d4 to own the center.`,
    'French Defense': t`The French. Black strikes at the center with d5 from a solid wall.`,
    'French, Advance Variation': t`The Advance French. White takes space, and Black chips at d4.`,
    'French, Exchange Variation': t`The Exchange French. Symmetrical, so activity decides it.`,
    'French, Tarrasch Variation': t`The Tarrasch French. White keeps the c-pawn free.`,
    'Caro-Kann Defense': t`The Caro-Kann. Sturdy for Black, and the bishop gets out.`,
    'Caro-Kann, Advance Variation': t`The Advance Caro-Kann. White has space, Black has a good bishop.`,
    'Caro-Kann, Exchange Variation': t`The Exchange Caro-Kann. Simple pawns, clear plans.`,
    'Scandinavian Defense': t`The Scandinavian. Black's queen comes out early to chase e4.`,
    'Pirc Defense': t`The Pirc. Black lets White build a center, then attacks it.`,
    'Modern Defense': t`The Modern. Black waits, with a bishop aimed at the center.`,
    'Alekhine Defense': t`The Alekhine. Black tempts those pawns forward, then goes after them.`,
  };
}

function queenPawnIdeas(): Readonly<Record<string, string>> {
  return {
    "Queen's Gambit": t`The Queen's Gambit. White offers the c-pawn to pull Black off d5.`,
    "Queen's Gambit Declined": t`The Queen's Gambit Declined. Black holds d5 and stays solid.`,
    "Queen's Gambit Declined, Exchange Variation": t`The Exchange Queen's Gambit. White often pushes the queenside pawns.`,
    "Queen's Gambit Accepted": t`The Queen's Gambit Accepted. Black takes the pawn, White takes the center.`,
    'Slav Defense': t`The Slav. Black guards d5 with a pawn and keeps the bishop free.`,
    'Semi-Slav Defense': t`The Semi-Slav. A tight fortress that can burst open.`,
    'London System': t`The London. The same calm setup against almost anything.`,
    "King's Indian Defense": t`The King's Indian. Black castles first, then comes for the center.`,
    'Grünfeld Defense': t`The Grünfeld. Black invites a big center, then attacks it.`,
    'Nimzo-Indian Defense': t`The Nimzo-Indian. The bishop pins the knight to fight for e4.`,
    "Queen's Indian Defense": t`The Queen's Indian. Black fights for e4 from a distance.`,
    'Catalan Opening': t`The Catalan. White's bishop on g2 presses the long diagonal.`,
    'Benoni Defense': t`The Benoni. Uneven pawns, so both sides get chances.`,
    'Dutch Defense': t`The Dutch. Black holds e4 and hints at a kingside attack.`,
    'Trompowsky Attack': t`The Trompowsky. The bishop jumps out and asks a question early.`,
  };
}

function flankIdeas(): Readonly<Record<string, string>> {
  return {
    'English Opening': t`The English. White fights for d5 from the side.`,
    'Réti Opening': t`The Réti. White holds the center back, then strikes at it.`,
    "King's Indian Attack": t`The King's Indian Attack. Castle first, push in the center later.`,
    "Bird's Opening": t`Bird's Opening. The f-pawn claims e5, but loosens the king.`,
    'Nimzo-Larsen Attack': t`The Nimzo-Larsen. The bishop on b2 watches the center.`,
  };
}

export function openingIdea(name: string): string | null {
  const ideas = {
    ...kingPawnIdeas(),
    ...kingPawnDefenses(),
    ...queenPawnIdeas(),
    ...flankIdeas(),
  };
  return ideas[name] ?? null;
}
