export interface ITask<T = void> {
  readonly id: string;
  readonly result: T;
  readonly deps: ReadonlySet<ITask<unknown>>;
  dependsOn(...tasks: ITask<unknown>[]): this;
}

export interface ITaskRunner {
  run(tasks: Iterable<ITask<unknown>>): Promise<void>;
}

export type TaskWrapper = <T>(
  task: ITask<T>,
  fn: () => Promise<T>
) => Promise<T>;
