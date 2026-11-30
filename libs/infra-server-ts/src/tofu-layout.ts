import { dirname, join } from 'node:path';
import type { TofuPaths } from '@libs/infra-shared-ts/tofu-command';

export type TofuLayout = {
  readonly paths: TofuPaths;
  readonly policyDir: string;
};

export function tofuLayout(infraServerDir: string): TofuLayout {
  const sharedDir = join(dirname(infraServerDir), 'infra-shared-ts');
  return {
    paths: {
      tofuDir: join(sharedDir, 'tofu'),
      cacheDir: join(infraServerDir, '.cache/tofu'),
    },
    policyDir: join(sharedDir, 'policy'),
  };
}
