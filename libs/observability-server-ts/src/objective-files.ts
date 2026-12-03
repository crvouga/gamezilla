import { isLiveObjectiveSource } from '@pkgs/openslo-shared-ts/live';
import { parseOpenSlo } from '@pkgs/openslo-shared-ts/parse';
import type { ObjectiveFile } from './slo-checks';

export type ObjectiveText = {
  readonly path: string;
  readonly text: string;
};

export function parseObjectiveFiles(
  files: readonly ObjectiveText[]
): readonly ObjectiveFile[] {
  return files.map(({ path, text }) => {
    const parsed = parseOpenSlo(text);
    if (!parsed.ok) {
      throw new Error(
        `${path} is not a well-formed objective:\n  ${parsed.issues.join('\n  ')}`
      );
    }
    return { path, live: isLiveObjectiveSource(text), doc: parsed.doc };
  });
}
