import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { stripProbe, WAIT_MS } from './puzzle-screen-shared';

export type PuzzleProbe = {
  readonly status: string;
  readonly interactive: boolean;
  readonly solveIdx: number;
  readonly line: string;
  readonly next: string;
  readonly hintStage: string;
  readonly puzzleRating: number | null;
  readonly themes: readonly string[];
};

function parsePuzzleProbe(raw: string): PuzzleProbe | null {
  const parts = raw.split('|');
  if (parts.length < 6) return null;
  const field = (index: number, fallback = ''): string =>
    parts[index] ?? fallback;
  const puzzleRating = Number.parseInt(field(6), 10);
  return {
    status: field(0),
    interactive: field(1) === '1',
    solveIdx: Number.parseInt(field(2, '0'), 10),
    line: field(3),
    next: field(4),
    hintStage: field(5),
    puzzleRating: Number.isFinite(puzzleRating) ? puzzleRating : null,
    themes: field(7)
      .split(',')
      .filter((theme) => theme.length > 0),
  };
}

export async function readPuzzleProbe(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleProbe | null> {
  try {
    const ui = await actorUi(s, actorId);
    const raw = stripProbe(await ui.get(Handles.chessPuzzleTestDebug).text());
    return parsePuzzleProbe(raw);
  } catch {
    return null;
  }
}

export async function readPuzzleState(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPuzzleProbe(s, actorId))?.status ?? null;
}

export async function readPuzzleHelp(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPuzzleProbe(s, actorId))?.hintStage ?? null;
}

export async function readPuzzleBoardPosition(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    const position = stripProbe(
      await ui.get(Handles.chessPuzzleTestFen).text()
    );
    return position.length > 0 ? position : null;
  } catch {
    return null;
  }
}

export async function readPuzzleBoardFacing(
  s: ProductHarness,
  actorId: string
): Promise<'white' | 'black' | null> {
  try {
    const ui = await actorUi(s, actorId);
    const text = stripProbe(
      await ui.get(Handles.chessPuzzleBoardOrientation).text()
    );
    return text === 'white' || text === 'black' ? text : null;
  } catch {
    return null;
  }
}

export type PuzzleSuggestionSeen = {
  readonly by: string;
  readonly from: string;
  readonly to: string;
};

export type PuzzleWatchProbe = {
  readonly spectating: boolean;
  readonly role: 'host' | 'guest' | 'unknown';
  readonly statusKind: string;
  readonly clockMs: number | null;
  readonly suggestions: readonly PuzzleSuggestionSeen[];
};

function parseSuggestions(raw: string): readonly PuzzleSuggestionSeen[] {
  if (raw.length === 0) return [];
  return raw.split(',').flatMap((entry) => {
    const [by, cells] = entry.split(':');
    const [from, to] = cells?.split('-') ?? [];
    if (by === undefined || !from || !to) return [];
    return [{ by, from, to }];
  });
}

export async function readPuzzleWatch(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleWatchProbe | null> {
  try {
    const ui = await actorUi(s, actorId);
    const raw = stripProbe(
      await ui.get(Handles.chessPuzzleTestSpectator).text()
    );
    const fields: Record<string, string> = {};
    for (const part of raw.split(' ')) {
      const at = part.indexOf('=');
      if (at > 0) fields[part.slice(0, at)] = part.slice(at + 1);
    }
    const clock = fields['clock'];
    const role = fields['role'];
    return {
      spectating: fields['spectating'] === '1',
      role: role === 'host' || role === 'guest' ? role : 'unknown',
      statusKind: fields['kind'] ?? '',
      clockMs: clock !== undefined && clock !== '-' ? Number(clock) : null,
      suggestions: parseSuggestions(fields['recs'] ?? ''),
    };
  } catch {
    return null;
  }
}

export async function readPuzzleStatusKind(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPuzzleWatch(s, actorId))?.statusKind ?? null;
}

export async function readPickField(
  s: ProductHarness,
  actorId: string,
  key: string
): Promise<string | undefined> {
  try {
    const ui = await actorUi(s, actorId);
    const controls =
      s.actors.get(actorId)?.browser?.documentControls(() => WAIT_MS) ?? ui;
    const raw = stripProbe(
      await controls.get(Handles.chessPuzzlePickStatus).text()
    );
    for (const token of raw.split(/\s+/))
      if (token.startsWith(`${key}=`)) return token.slice(key.length + 1);
    return undefined;
  } catch {
    return undefined;
  }
}

export async function readPuzzleOnBoard(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  const value = await readPickField(s, actorId, 'active');
  return value === undefined || value === 'null' || value.length === 0
    ? null
    : value;
}

export async function isPuzzleAttemptRated(
  s: ProductHarness,
  actorId: string
): Promise<boolean | null> {
  const raw = await readPickField(s, actorId, 'rated');
  return raw === undefined ? null : raw === '1';
}

export async function readPuzzlePickState(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  return (await readPickField(s, actorId, 'pickState')) ?? null;
}

export async function isPuzzleSolved(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const result = ui.get(Handles.chessPuzzleSummary);
  if (
    (await result.isVisible()) &&
    (await result.attribute('data-outcome')) === 'solved'
  )
    return true;
  return (await readPuzzleState(s, actorId)) === 'solved';
}
