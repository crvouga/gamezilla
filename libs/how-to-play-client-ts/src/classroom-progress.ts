import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { booleanKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import type { GameLesson } from './lesson';

const codec = booleanKvCodec(asKeyword('lessons/completed'));

export function createClassroomProgress(gameId: string, lesson: GameLesson) {
  return lesson.map((step) => {
    const [complete, setComplete] = createKvState({
      key: asKeyword(`lessons.${gameId}/${step.id}`),
      default: false,
      codec,
    });
    return { complete, finish: () => setComplete(true) };
  });
}
