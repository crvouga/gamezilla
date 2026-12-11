import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';

type Preview = {
  readonly attemptId: string;
  readonly positionId: string;
  readonly action: string | null;
};

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

const preview = createMessageNamespace('puzzle-path-preview');
export const PreviewPuzzlePath = preview(
  'show',
  (value): value is Preview =>
    isPlainRecord(value) &&
    isId(value['attemptId']) &&
    isId(value['positionId']) &&
    (value['action'] === null ||
      (typeof value['action'] === 'string' && value['action'].length <= 8192))
);
