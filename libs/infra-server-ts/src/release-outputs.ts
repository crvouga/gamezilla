import type { Upload } from './worker-release';

export function releaseOutputLines(upload: Upload): readonly string[] {
  return upload.mode === 'version'
    ? [`mode=version`, `version_id=${upload.versionId}`]
    : ['mode=migration', 'version_id='];
}
