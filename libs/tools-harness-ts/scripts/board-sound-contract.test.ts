import { expect, test } from 'bun:test';
import ts from 'typescript';
import { boardSoundIssues } from './board-sound-contract';

function issues(body: string) {
  return boardSoundIssues(
    ts.createSourceFile(
      'board.tsx',
      `import { ChessBoard } from '@pkgs/chess-board-root-client-ts/chess-board';
       import { createChessBoardSounds } from '@pkgs/chess-board-root-client-ts/chess-board-sounds';
       import { useSoundsPreference } from '@pkgs/sounds-client-ts/solid';
       const sounds = useSoundsPreference();
       ${body}`,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX
    ),
    'board.tsx'
  );
}

// regression: chess-custom-board-sound-preference
test('boards follow the app preference automatically or explicitly remain silent', () => {
  expect(issues('<ChessBoard />')).toEqual([]);
  expect(issues('<ChessBoard sound={false} />')).toEqual([]);
  expect(
    issues('<ChessBoard sound={props.sound === false ? false : undefined} />')
  ).toEqual([]);
  expect(issues('<ChessBoard sound />')).toHaveLength(1);
  expect(issues('<ChessBoard sound={true} />')).toHaveLength(1);
  expect(issues('<ChessBoard sound={!sounds.muted()} />')).toHaveLength(1);
  expect(issues('<ChessBoard sound={other} />')).toHaveLength(1);
  expect(issues('<ChessBoard {...props} />')).toHaveLength(1);
  expect(issues('<ChessBoard sound={false} {...props} />')).toHaveLength(1);
  expect(issues('<ChessBoard {...props} sound={undefined} />')).toEqual([]);
  expect(issues('<ChessBoard {...props} sound={false} />')).toEqual([]);
});

test('sound helpers follow the app preference automatically or remain silent', () => {
  expect(issues('createChessBoardSounds()')).toEqual([]);
  expect(issues('createChessBoardSounds(() => false)')).toEqual([]);
  expect(issues('createChessBoardSounds(() => true)')).toHaveLength(1);
  expect(issues('createChessBoardSounds(() => !sounds.muted())')).toHaveLength(
    1
  );
  expect(issues('createChessBoardSounds(() => other)')).toHaveLength(1);
});
