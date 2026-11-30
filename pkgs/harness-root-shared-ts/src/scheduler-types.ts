export type TaskBody = () => void | Promise<void>;

export type Task = {
  readonly at: number;
  readonly id: number;
  readonly run: TaskBody;
  readonly label: string;
};

export type InFlightTask = {
  readonly taskId: number;
  readonly label: string;
  settled: boolean;
  error: unknown;
  readonly promise: Promise<void>;
};
