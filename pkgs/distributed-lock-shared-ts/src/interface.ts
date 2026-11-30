export interface LockInfo {
  readonly id: string;
  readonly operation: string;
  readonly holder: string;
  readonly pid: number;
  readonly ci: boolean;
  readonly startedAt: string;
}

export interface LockHandle {
  readonly id: string;
  release(): Promise<void>;
}

export class LockHeldError extends Error {
  override readonly name = 'LockHeldError';

  constructor(public readonly current: LockInfo) {
    super(`lock held by ${current.holder} (operation=${current.operation})`);
  }
}

export interface DistributedLock {
  acquire(operation: string): Promise<LockHandle>;
  status(): Promise<LockInfo | null>;
  forceUnlock(): Promise<LockInfo | null>;
  releaseIfHeldById(expectedId: string): Promise<void>;
}

export interface LockIdentityProvider {
  build(operation: string): LockInfo;
}
