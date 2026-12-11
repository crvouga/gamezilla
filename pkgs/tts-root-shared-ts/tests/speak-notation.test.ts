import { expect, test } from 'bun:test';
import { normalizeTextForTts } from '@pkgs/tts-root-shared-ts/normalize-text-for-tts';
import { speakNotation } from '@pkgs/tts-root-shared-ts/speak-notation';

test.each([
  ['Nf3 develops.', 'knight f3 develops.'],
  ['Qxf7# ends it', 'queen takes f7 checkmate ends it'],
  ['Try Rad1.', 'Try rook a d1.'],
  ['exd5 opens the file', 'e takes d5 opens the file'],
  ['O-O-O+ wins', 'castles queenside check wins'],
  ['O-O first', 'castles kingside first'],
  ['e8=Q+', 'e8 becomes a queen check'],
  ['Your knight on e5 hangs.', 'Your knight on e5 hangs.'],
  ['Be patient. No rush.', 'Be patient. No rush.'],
])('%s is read as %s', (written, spoken) => {
  expect(speakNotation(written)).toBe(spoken);
});

test('reading a line twice changes nothing more', () => {
  const once = normalizeTextForTts('Bxh7+ — then Ng5!');
  expect(normalizeTextForTts(once)).toBe(once);
});
