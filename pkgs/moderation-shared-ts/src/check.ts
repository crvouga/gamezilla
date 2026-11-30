export type ModerationAction = 'mask' | 'refuse';

export type ModerationFinding = {
  readonly check: string;
  readonly code: string;
  readonly action: ModerationAction;
};

export type ModerationHit = {
  readonly code: string;
  readonly action?: ModerationAction | undefined;
};

type CheckIdentity = {
  readonly id: string;
  readonly version: number;
  readonly action?: ModerationAction | undefined;
};

export type StaticModerationCheck = CheckIdentity & {
  readonly tier: 'static';
  readonly inspect: (text: string) => ModerationHit | null;
};

export type DynamicModerationCheck = CheckIdentity & {
  readonly tier: 'dynamic';
  readonly inspect: (text: string) => Promise<ModerationHit | null>;
};

export type ModerationCheck = StaticModerationCheck | DynamicModerationCheck;

export function defineStaticCheck(
  check: Omit<StaticModerationCheck, 'tier'>
): StaticModerationCheck {
  return { ...check, tier: 'static' };
}

export function defineDynamicCheck(
  check: Omit<DynamicModerationCheck, 'tier'>
): DynamicModerationCheck {
  return { ...check, tier: 'dynamic' };
}

export function checkKey(check: CheckIdentity): string {
  return `${check.id}@${String(check.version)}`;
}

export function toFinding(
  check: CheckIdentity,
  hit: ModerationHit
): ModerationFinding {
  return {
    check: check.id,
    code: hit.code,
    action: hit.action ?? check.action ?? 'refuse',
  };
}

export function predicateCheck(options: {
  readonly id: string;
  readonly version: number;
  readonly code: string;
  readonly action?: ModerationAction | undefined;
  readonly matches: (text: string) => boolean;
}): StaticModerationCheck {
  const hit: ModerationHit = { code: options.code };
  return defineStaticCheck({
    id: options.id,
    version: options.version,
    action: options.action,
    inspect: (text) => (options.matches(text) ? hit : null),
  });
}
