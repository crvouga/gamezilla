import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { JSX } from '@solidjs/web';
import type { ParentProps } from 'solid-js';

const LoggerContext = defineContext<Logger>('Logger');

export type LoggerProviderProps = ParentProps<{ readonly value: Logger }>;

export const LoggerProvider: (props: LoggerProviderProps) => JSX.Element =
  LoggerContext.Provider;

export function useRootLogger(): Logger {
  return LoggerContext.use();
}

export function useLogger(namespace: string): Logger {
  return LoggerContext.use().child({ namespace });
}
