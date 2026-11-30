export interface VerifyHealStep {
  readonly stepId: string;
  readonly bunScript: string;
}

export const VERIFY_HEAL_STEPS: ReadonlyArray<VerifyHealStep> = [
  { stepId: 'verify', bunScript: 'verify' },
];
