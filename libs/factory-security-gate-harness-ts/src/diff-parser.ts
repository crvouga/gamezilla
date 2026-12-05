import type { PatchFileDiff, SecurityGateFinding } from './types';

const DIFF_HEADER_RE = /^diff --git a\/(.+) b\/(.+)$/;
const MODE_RE = /^(?:new file mode|old mode|new mode) (\d{6})$/;

function pathTraversalFinding(path: string): SecurityGateFinding | undefined {
  if (
    path.length === 0 ||
    path.startsWith('/') ||
    path.includes('\\') ||
    path.includes('\0') ||
    path.split('/').some((seg) => seg === '..' || seg === '.')
  ) {
    return {
      category: 'hostile_patch',
      severity: 'block_publish',
      path,
      message: `unsafe patch path rejected: "${path}"`,
    };
  }
  return undefined;
}

type MutableFile = {
  path: string;
  oldPath: string | undefined;
  isNew: boolean;
  isDeleted: boolean;
  isBinary: boolean;
  mode: string | undefined;
  readonly addedLines: string[];
  readonly removedLines: string[];
};

function startDiffFile(oldPath: string, newPath: string): MutableFile {
  return {
    path: newPath,
    oldPath: oldPath === newPath ? undefined : oldPath,
    isNew: false,
    isDeleted: false,
    isBinary: false,
    mode: undefined,
    addedLines: [],
    removedLines: [],
  };
}

function applyHeaderLine(current: MutableFile, line: string): void {
  if (line.startsWith('new file mode ')) current.isNew = true;
  if (line.startsWith('deleted file mode ')) current.isDeleted = true;
  if (line === 'GIT binary patch' || line.startsWith('Binary files ')) {
    current.isBinary = true;
  }
  const modeMatch = MODE_RE.exec(line);
  if (modeMatch?.[1] !== undefined) current.mode = modeMatch[1];
}

function applyHunkLine(current: MutableFile, line: string): void {
  if (line.startsWith('+') && !line.startsWith('+++')) {
    current.addedLines.push(line.slice(1));
  } else if (line.startsWith('-') && !line.startsWith('---')) {
    current.removedLines.push(line.slice(1));
  }
}

function applyDiffLine(
  current: MutableFile,
  line: string,
  inHunk: boolean
): boolean {
  if (line.startsWith('@@ ')) return true;
  if (inHunk) applyHunkLine(current, line);
  else applyHeaderLine(current, line);
  return inHunk;
}

function validateParsedFile(file: PatchFileDiff): SecurityGateFinding[] {
  const findings: SecurityGateFinding[] = [];
  const pathHit = pathTraversalFinding(file.path);
  if (pathHit !== undefined) findings.push(pathHit);
  if (file.oldPath !== undefined) {
    const oldHit = pathTraversalFinding(file.oldPath);
    if (oldHit !== undefined) findings.push(oldHit);
  }
  if (file.isBinary) {
    findings.push({
      category: 'hostile_patch',
      severity: 'block_publish',
      path: file.path,
      message: 'binary patches are prohibited in autonomous PRs',
    });
  }
  if (file.mode === '120000' || file.mode === '160000') {
    findings.push({
      category: 'hostile_patch',
      severity: 'block_publish',
      path: file.path,
      message: `prohibited git file mode ${file.mode} (symlink or submodule)`,
    });
  }
  return findings;
}

export function parseUnifiedDiff(
  patchText: string,
  maxPatchBytes: number
): {
  readonly files: readonly PatchFileDiff[];
  readonly findings: readonly SecurityGateFinding[];
} {
  if (Buffer.byteLength(patchText, 'utf8') > maxPatchBytes) {
    return {
      files: [],
      findings: [
        {
          category: 'scope_exceeded',
          severity: 'block_publish',
          path: '(patch)',
          message: `patch exceeds max size (${String(maxPatchBytes)} bytes)`,
        },
      ],
    };
  }
  if (patchText.includes('\0')) {
    return {
      files: [],
      findings: [
        {
          category: 'hostile_patch',
          severity: 'block_publish',
          path: '(patch)',
          message: 'patch contains NUL byte',
        },
      ],
    };
  }
  const files: MutableFile[] = [];
  let current: MutableFile | undefined;
  let inHunk = false;
  for (const line of patchText.split(/\r?\n/)) {
    const header = DIFF_HEADER_RE.exec(line);
    if (header !== null) {
      current = startDiffFile(header[1] ?? '', header[2] ?? '');
      files.push(current);
      inHunk = false;
      continue;
    }
    if (current !== undefined) {
      inHunk = applyDiffLine(current, line, inHunk);
    }
  }
  const findings = files.flatMap(validateParsedFile);
  return { files, findings };
}
