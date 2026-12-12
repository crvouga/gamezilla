import type { TimelinePlace } from '@pkgs/ui-root-client-ts/list';
import type {
  ActivityCluster,
  ActivityDayGroup,
} from './social-activity-timeline';

export type ActivityTimelineRow =
  | {
      readonly kind: 'day';
      readonly key: string;
      readonly dateLabel: string;
      readonly leading: boolean;
    }
  | {
      readonly kind: 'entry';
      readonly key: string;
      readonly cluster: ActivityCluster;
      readonly place: TimelinePlace;
    };

function placeIn(index: number, count: number): TimelinePlace {
  if (count === 1) return 'only';
  if (index === 0) return 'first';
  return index === count - 1 ? 'last' : 'middle';
}

export function activityTimelineRows(
  groups: readonly ActivityDayGroup[]
): readonly ActivityTimelineRow[] {
  const rows: ActivityTimelineRow[] = [];
  groups.forEach((group, groupIndex) => {
    rows.push({
      kind: 'day',
      key: `day:${group.key}`,
      dateLabel: group.dateLabel,
      leading: groupIndex === 0,
    });
    group.clusters.forEach((cluster, index) => {
      rows.push({
        kind: 'entry',
        key: `entry:${group.key}:${cluster.key}`,
        cluster,
        place: placeIn(index, group.clusters.length),
      });
    });
  });
  return rows;
}

function rowSignature(row: ActivityTimelineRow): string {
  return JSON.stringify(row);
}

export function createRowReuse(): (
  rows: readonly ActivityTimelineRow[]
) => readonly ActivityTimelineRow[] {
  let previous = new Map<
    string,
    { readonly signature: string; readonly row: ActivityTimelineRow }
  >();
  return (rows) => {
    const next = new Map<
      string,
      { readonly signature: string; readonly row: ActivityTimelineRow }
    >();
    const reused = rows.map((row) => {
      const signature = rowSignature(row);
      const before = previous.get(row.key);
      const kept =
        before !== undefined && before.signature === signature
          ? before.row
          : row;
      next.set(row.key, { signature, row: kept });
      return kept;
    });
    previous = next;
    return reused;
  };
}
