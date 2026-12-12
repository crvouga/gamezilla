import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import {
  IconFrame,
  PATH_ART,
  pathColor,
  pathPoints,
  pathX,
  pathY,
} from './board-art';

const LINKS = [
  { label: '1', tone: 'orange', cells: [0, 3, 6, 7] },
  { label: '2', tone: 'purple', cells: [2, 1, 4, 5, 8] },
] as const;

export function Paths(): JSX.Element {
  return (
    <>
      <IconFrame fill={PATH_ART.canvas} />
      <g transform="translate(2 2) scale(.12)">
        <path
          d="M100 0v300M200 0v300M0 100h300M0 200h300"
          stroke={PATH_ART.grid}
          stroke-width="3"
        />
        <For each={LINKS}>
          {({ tone, cells, label }) => (
            <g fill={pathColor(tone)}>
              <polyline
                points={pathPoints(cells, 3)}
                fill="none"
                stroke={pathColor(tone)}
                stroke-width={PATH_ART.width}
                stroke-linejoin="round"
              />
              <For each={[cells[0], ...cells.slice(-1)]}>
                {(cell) => (
                  <g
                    transform={`translate(${pathX(cell, 3)} ${pathY(cell, 3)})`}
                  >
                    <circle r={PATH_ART.diameter / 2} />
                    <path
                      data-digit={label}
                      d={
                        label === '1'
                          ? 'M-8 -8L2 -15V15M-7 15H11'
                          : 'M-10 -8C-9 -19 11 -19 10 -7C10 0 -2 5 -10 15H11'
                      }
                      fill="none"
                      stroke={PATH_ART.canvas}
                      stroke-width="8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </g>
                )}
              </For>
            </g>
          )}
        </For>
      </g>
    </>
  );
}
