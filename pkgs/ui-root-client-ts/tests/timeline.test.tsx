import { afterEach, expect, test } from 'bun:test';
import { CircleCheckIcon } from '@pkgs/ui-root-client-ts/icons';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import {
  Timeline,
  TimelineEntry,
  TimelineGroup,
} from '@pkgs/ui-root-client-ts/timeline';
import { cleanup, render } from '@solidjs/testing-library';

afterEach(cleanup);

test('renders chronological groups with ordered entries, tones, and emphasis', () => {
  const { container } = render(() => (
    <ThemeProvider fixedLayout={{ width: 640, height: 800 }}>
      <Timeline label="Player history">
        <TimelineGroup label="Dec 8, 2026">
          <TimelineEntry
            tone="success"
            icon={CircleCheckIcon}
            header={<span>Lesson completed</span>}
            timestamp="3:42 PM"
          >
            <span>Completed Castle your king.</span>
          </TimelineEntry>
          <TimelineEntry
            tone="info"
            header={<span>Status</span>}
            timestamp="3:10 PM"
            emphasized
            footer={<span>Footer slot</span>}
          >
            <span>Looking for a game.</span>
          </TimelineEntry>
        </TimelineGroup>
      </Timeline>
    </ThemeProvider>
  ));

  const timeline = container.querySelector('[data-component="Timeline"]');
  expect(timeline?.getAttribute('aria-label')).toBe('Player history');
  const group = container.querySelector('[data-component="TimelineGroup"]');
  expect(group?.querySelector('h3')?.textContent).toBe('Dec 8, 2026');
  const entries = group?.querySelectorAll(
    'ol > li[data-component="TimelineEntry"]'
  );
  expect(entries?.length).toBe(2);
  expect(entries?.[0]?.getAttribute('data-tone')).toBe('success');
  expect(entries?.[0]?.getAttribute('data-emphasized')).toBeNull();
  expect(entries?.[1]?.getAttribute('data-tone')).toBe('info');
  expect(entries?.[1]?.getAttribute('data-emphasized')).toBe('true');
  expect(entries?.[1]?.textContent).toContain('Footer slot');
});
