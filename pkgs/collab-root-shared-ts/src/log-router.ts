import type {
  ComposedMessageRouter,
  MessageRouter,
} from '@pkgs/message-shared-ts/router';

import type { LogLineContext, LogLineDraft } from './log-line';

export type EventLogRouter =
  | MessageRouter<void, LogLineContext, LogLineDraft | null>
  | ComposedMessageRouter<void, LogLineContext, LogLineDraft | null>;
