export type SecurityGateSeverity = 'block_publish' | 'block_automerge';

export type SecurityGateCategory =
  | 'hostile_patch'
  | 'protected_path'
  | 'security_boundary'
  | 'dependency_restriction'
  | 'secret_detected'
  | 'dangerous_capability'
  | 'test_integrity'
  | 'authorization_invariant'
  | 'architectural_boundary'
  | 'scope_exceeded';

export type SecurityGateFinding = {
  readonly category: SecurityGateCategory;
  readonly severity: SecurityGateSeverity;
  readonly path: string;
  readonly message: string;
};

export type PatchFileDiff = {
  readonly path: string;
  readonly oldPath: string | undefined;
  readonly isNew: boolean;
  readonly isDeleted: boolean;
  readonly isBinary: boolean;
  readonly mode: string | undefined;
  readonly addedLines: readonly string[];
  readonly removedLines: readonly string[];
};

export type SecurityGateLimits = {
  readonly maxPatchBytes: number;
  readonly maxFilesChanged: number;
  readonly maxLinesAdded: number;
  readonly maxLinesDeleted: number;
};

export const DEFAULT_GATE_LIMITS: SecurityGateLimits = {
  maxPatchBytes: 120_000,
  maxFilesChanged: 15,
  maxLinesAdded: 600,
  maxLinesDeleted: 300,
};

export type SecurityGateVerdict = {
  readonly allowedToPublish: boolean;
  readonly allowedToAutoMerge: boolean;
  readonly filesChanged: readonly string[];
  readonly linesAdded: number;
  readonly linesDeleted: number;
  readonly findings: readonly SecurityGateFinding[];
};
