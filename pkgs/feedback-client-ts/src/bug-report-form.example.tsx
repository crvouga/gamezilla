import { createSignal, untrack } from 'solid-js';
import {
  BugReportFormView,
  type BugReportFormViewProps,
} from './bug-report-form';
import type { BugReportState } from './controller';

const picture = (fill: string, label: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="${fill}"/><text x="48" y="54" font-size="14" text-anchor="middle" fill="white">${label}</text></svg>`
  )}`;

export const autoScreenshot: BugReportState['screenshots'] = [
  { id: 'auto', url: picture('steelblue', 'Board') },
];

export const fullScreenshots: BugReportState['screenshots'] = [
  ...autoScreenshot,
  { id: 'second', url: picture('slateblue', 'Lobby') },
  { id: 'third', url: picture('seagreen', 'Settings') },
  { id: 'fourth', url: picture('sienna', 'Profile') },
];

export function EditableBugReport(props: BugReportFormViewProps) {
  const [description, setDescription] = createSignal(
    untrack(() => props.description)
  );
  return (
    <BugReportFormView
      {...props}
      description={description()}
      onDescribe={(value) => {
        setDescription(value);
        props.onDescribe(value);
      }}
    />
  );
}
