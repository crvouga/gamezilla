export type MetricSource = {
  readonly type: string;
  readonly spec: Readonly<Record<string, unknown>>;
};

export type RatioMetric = {
  readonly kind: 'ratio';
  readonly counter: boolean;
  readonly good: MetricSource | null;
  readonly bad: MetricSource | null;
  readonly total: MetricSource;
};

export type ThresholdMetric = {
  readonly kind: 'threshold';
  readonly source: MetricSource;
};

export type Sli = {
  readonly name: string;
  readonly displayName: string | null;
  readonly description: string | null;
  readonly inline: boolean;
  readonly metric: RatioMetric | ThresholdMetric;
};

export type CalendarWindow = {
  readonly startTime: string;
  readonly timeZone: string;
};

export type TimeWindow = {
  readonly duration: string;
  readonly isRolling: boolean;
  readonly calendar: CalendarWindow | null;
};

export const OPERATORS = ['lt', 'lte', 'gt', 'gte'] as const;
export type Operator = (typeof OPERATORS)[number];

export const BUDGETING_METHODS = ['Occurrences', 'Timeslices'] as const;
export type BudgetingMethod = (typeof BUDGETING_METHODS)[number];

export type Objective = {
  readonly displayName: string;
  readonly target: number;
  readonly op: Operator | null;
  readonly value: number | null;
  readonly timeSliceTarget: number | null;
  readonly timeSliceWindow: string | null;
};

export type Slo = {
  readonly name: string;
  readonly displayName: string | null;
  readonly description: string | null;
  readonly service: string;
  readonly indicator: string;
  readonly timeWindow: TimeWindow;
  readonly budgetingMethod: BudgetingMethod;
  readonly objectives: readonly Objective[];
  readonly alertPolicies: readonly string[];
  readonly labels: Readonly<Record<string, readonly string[]>>;
};

export type AlertCondition = {
  readonly name: string;
  readonly displayName: string | null;
  readonly description: string | null;
  readonly severity: string;
  readonly op: Operator;
  readonly threshold: number;
  readonly lookbackWindow: string;
  readonly alertAfter: string | null;
};

export type AlertNotificationTarget = {
  readonly name: string;
  readonly displayName: string | null;
  readonly description: string | null;
  readonly target: string;
};

export type AlertPolicy = {
  readonly name: string;
  readonly displayName: string | null;
  readonly description: string | null;
  readonly alertWhenNoData: boolean;
  readonly alertWhenResolved: boolean;
  readonly alertWhenBreaching: boolean;
  readonly conditions: readonly string[];
  readonly notificationTargets: readonly string[];
  readonly labels: Readonly<Record<string, readonly string[]>>;
};

export type OpenSloDoc = {
  readonly slis: readonly Sli[];
  readonly slos: readonly Slo[];
  readonly alertConditions: readonly AlertCondition[];
  readonly alertPolicies: readonly AlertPolicy[];
  readonly alertNotificationTargets: readonly AlertNotificationTarget[];
};
