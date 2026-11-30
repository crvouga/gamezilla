/**
 * Draw the system overview as one inline SVG on a fixed grid: a delivery
 * strip of workflows, then a lane per scope with its panels left to right in
 * the order they are built. Fixed geometry and character-count text fitting
 * keep the drawing byte-identical for the same input.
 */

import type { DeliveryWorkflow } from './infra-delivery';
import { logoSvg } from './infra-render-logo';
import { esc } from './infra-render-text';
import type {
  SystemChip,
  SystemLane,
  SystemOverview,
  SystemPanel,
  SystemRow,
} from './infra-system';

const W = 1192;
const PAD = 16;
const GAP = 48;
const COLS = 4;
const COL_W = (W - PAD * 2 - GAP * (COLS - 1)) / COLS;
const LANE_HEAD = 40;
const LANE_GAP = 18;
const HEAD = 56;
const ROW = 22;
const CHIP_H = 20;
const LINE = 16;
/** Font size in px and weight factor of each text style fitted below. */
const ADVANCE = { title: 14 * 1.06, name: 12 * 1.06, small: 11.5 } as const;

const colX = (col: number): number => PAD + col * (COL_W + GAP);

/** Approximate advance of one glyph in em for a sans-serif UI face. */
function glyphEm(c: string): number {
  if (/[ijlft.,:;'|!I ]/.test(c)) return 0.3;
  if (/[mwMW@]/.test(c)) return 0.86;
  if (/[A-Z_]/.test(c)) return 0.68;
  if (/[0-9]/.test(c)) return 0.56;
  return 0.52;
}

function textWidth(text: string, size: number): number {
  let em = 0;
  for (const c of text) em += glyphEm(c);
  return em * size;
}

/** The longest prefix of `text` (with an ellipsis) no wider than `px`. */
function fit(text: string, px: number, size: number): string {
  if (textWidth(text, size) <= px) return text;
  let out = '';
  for (const c of text) {
    if (textWidth(`${out}${c}…`, size) > px) break;
    out += c;
  }
  return out === '' ? '' : `${out.trimEnd()}…`;
}

/** Greedy word wrap to lines of at most `max` characters. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line === '' ? word : `${line} ${word}`;
    if (next.length > max && line !== '') {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line !== '') lines.push(line);
  return lines;
}

type ChipPlace = { chip: SystemChip; x: number; y: number; w: number };

function placeChips(
  chips: readonly SystemChip[],
  width: number
): { placed: ChipPlace[]; height: number } {
  const placed: ChipPlace[] = [];
  let x = 0;
  let y = 0;
  for (const chip of chips) {
    const w = Math.min(
      width,
      Math.round(20 + textWidth(chip.label, 11 * 1.06))
    );
    if (x > 0 && x + w > width) {
      x = 0;
      y += CHIP_H + 6;
    }
    placed.push({ chip, x, y, w });
    x += w + 6;
  }
  return { placed, height: chips.length === 0 ? 0 : y + CHIP_H };
}

function chipSvg(p: ChipPlace, ox: number, oy: number): string {
  const label = fit(p.chip.label, p.w - 14, 11 * 1.06);
  return `<g class="chip chip-${p.chip.verb}"><rect x="${ox + p.x}" y="${oy + p.y}" width="${p.w}" height="${CHIP_H}" rx="10"/><text x="${ox + p.x + p.w / 2}" y="${oy + p.y + 14}" text-anchor="middle">${esc(label)}</text></g>`;
}

const INNER = COL_W - 28;

function panelHeight(panel: SystemPanel): number {
  const chips = placeChips(panel.chips, INNER).height;
  const rows = panel.rows.length * ROW;
  const tail =
    (chips > 0 ? chips + 10 : 0) +
    (panel.uses.length > 0 ? 6 + (panel.uses.length + 1) * LINE : 0);
  return HEAD + 6 + rows + (tail > 0 ? tail + 8 : 0) + 8;
}

function rowSvg(row: SystemRow, x: number, y: number): string {
  const count = row.count === null ? '' : String(row.count);
  const room = COL_W - 40 - 14 - (count.length * 7 + (row.stateful ? 14 : 0));
  const name = fit(row.name, room, ADVANCE.name);
  const left = room - textWidth(name, ADVANCE.name) - 6;
  const detail = left > 28 ? fit(row.detail, left, ADVANCE.small) : '';
  const right = x + COL_W - 14;
  const dot = row.stateful
    ? `<circle class="sys-dot" cx="${right - count.length * 7 - (count ? 8 : 3)}" cy="${y + 11}" r="3.5"><title>holds data</title></circle>`
    : '';
  const body = `<g class="sys-row"><rect class="sys-hit" x="${x + 6}" y="${y}" width="${COL_W - 12}" height="${ROW}" rx="6"/><rect class="sys-tile" x="${x + 12}" y="${y + 2}" width="18" height="18" rx="5"/>${logoSvg(row.logo, x + 14, y + 4, 14)}<text class="sys-name" x="${x + 36}" y="${y + 15}">${esc(name)}${detail ? `<tspan class="sys-detail" dx="6">${esc(detail)}</tspan>` : ''}</text>${dot}${count ? `<text class="sys-count" x="${right}" y="${y + 15}" text-anchor="end">${count}</text>` : ''}<title>${esc(`${row.name} — ${row.detail}`)}</title></g>`;
  return row.href === null ? body : `<a href="${esc(row.href)}">${body}</a>`;
}

function panelSvg(panel: SystemPanel, x: number, y: number): string {
  const h = panelHeight(panel);
  const head = `<rect class="sys-tile" x="${x + 12}" y="${y + 12}" width="32" height="32" rx="8"/>${logoSvg(panel.logo, x + 18, y + 18, 20)}<text class="sys-title" x="${x + 54}" y="${y + 27}">${esc(fit(panel.title, COL_W - 66, ADVANCE.title))}</text><text class="sys-sub" x="${x + 54}" y="${y + 44}">${esc(fit(panel.subtitle, COL_W - 66, ADVANCE.small))}</text>`;
  const linked =
    panel.href === null ? head : `<a href="${esc(panel.href)}">${head}</a>`;
  let cy = y + HEAD + 6;
  const rows = panel.rows.map((r, i) => rowSvg(r, x, cy + i * ROW)).join('');
  cy += panel.rows.length * ROW + 8;
  const { placed, height } = placeChips(panel.chips, INNER);
  const chips = placed.map((p) => chipSvg(p, x + 14, cy)).join('');
  if (height > 0) cy += height + 10;
  const uses =
    panel.uses.length === 0
      ? ''
      : `<text class="sys-uses-head" x="${x + 14}" y="${cy + 12}">USES</text>${panel.uses
          .map(
            (u, i) =>
              `<text class="sys-uses" x="${x + 14}" y="${cy + 12 + (i + 1) * LINE}">${esc(fit(u, INNER, ADVANCE.small))}</text>`
          )
          .join('')}`;
  return `<g class="sys-panel ${panel.tone}"><rect class="sys-box" x="${x}" y="${y}" width="${COL_W}" height="${h}" rx="12"/>${linked}<line class="sys-rule" x1="${x + 12}" x2="${x + COL_W - 12}" y1="${y + HEAD}" y2="${y + HEAD}"/>${rows}${chips}${uses}</g>`;
}

function laneHead(
  lane: { title: string; note: string; chips: readonly SystemChip[] },
  y: number
): string {
  const title = `<text class="lane-title" x="${PAD}" y="${y + 26}">${esc(lane.title)}<tspan class="lane-note" dx="10">${esc(lane.note)}</tspan></text>`;
  const { placed } = placeChips(lane.chips, W / 2);
  const width = placed.reduce((m, p) => Math.max(m, p.x + p.w), 0);
  const chips = placed.map((p) => chipSvg(p, W - PAD - width, y + 12)).join('');
  return title + chips;
}

function arrowSvg(from: number, label: string, y: number): string {
  const x1 = colX(from) + COL_W + 2;
  const x2 = colX(from + 1) - 4;
  const cy = y + 28;
  return `<g class="sys-link"><path class="sys-edge" d="M${x1},${cy} L${x2},${cy}" marker-end="url(#sys-arrow)"/><text class="sys-link-label" x="${(x1 + x2) / 2}" y="${cy - 7}" text-anchor="middle">${esc(label)}</text></g>`;
}

const LEGEND: readonly { cls: string; text: string }[] = [
  { cls: 'dot', text: 'holds data — never deleted by an ordinary apply' },
  { cls: 'dash', text: 'deployed outside OpenTofu, or not a resource' },
  { cls: 'chip-apply', text: 'a workflow applies it with OpenTofu' },
  { cls: 'chip-release', text: 'a workflow ships it with wrangler' },
  { cls: 'chip-check', text: 'a workflow checks it for drift or health' },
  { cls: 'chip-destroy', text: 'a workflow destroys or retires it' },
  { cls: 'link', text: 'click a panel or row to open its detail below' },
];

function legendSvg(x: number, y: number, width: number): string {
  const items = LEGEND.map((item, i) => {
    const iy = y + 40 + i * 22;
    const mark =
      item.cls === 'dot'
        ? `<circle class="sys-dot" cx="${x + 24}" cy="${iy - 4}" r="4"/>`
        : item.cls === 'dash'
          ? `<rect class="legend-dash" x="${x + 14}" y="${iy - 11}" width="20" height="14" rx="4"/>`
          : item.cls === 'link'
            ? `<path class="sys-edge" d="M${x + 14},${iy - 4} L${x + 32},${iy - 4}" marker-end="url(#sys-arrow)"/>`
            : `<g class="chip ${item.cls}"><rect x="${x + 14}" y="${iy - 12}" width="20" height="14" rx="7"/></g>`;
    return `${mark}<text class="sys-sub" x="${x + 46}" y="${iy}">${esc(item.text)}</text>`;
  }).join('');
  const h = 40 + LEGEND.length * 22;
  return `<g class="sys-legend"><rect class="legend-box" x="${x}" y="${y}" width="${width}" height="${h}" rx="12"/><text class="sys-uses-head" x="${x + 14}" y="${y + 22}">HOW TO READ THIS</text>${items}</g>`;
}

const legendHeight = (): number => 40 + LEGEND.length * 22;

function laneSvg(lane: SystemLane, y: number): { svg: string; height: number } {
  const legend = lane.panels.length <= COLS - 2;
  const inner = Math.max(
    ...lane.panels.map(panelHeight),
    legend ? legendHeight() : 0
  );
  const height = LANE_HEAD + inner + PAD;
  const top = y + LANE_HEAD;
  const panels = lane.panels.map((p, i) => panelSvg(p, colX(i), top)).join('');
  const links = lane.links.map((l) => arrowSvg(l.from, l.label, top)).join('');
  const key = legend
    ? legendSvg(
        colX(lane.panels.length),
        top,
        W - PAD - colX(lane.panels.length)
      )
    : '';
  const svg = `<g class="lane" id="lane-${esc(lane.id)}"><rect class="lane-box" x="0" y="${y}" width="${W}" height="${height}" rx="16"/>${laneHead({ ...lane, chips: lane.chips }, y)}${links}${panels}${key}</g>`;
  return { svg, height };
}

const TRIGGER_ORDER = ['pull request', 'push', 'schedule', 'manual'];

function triggerRank(w: DeliveryWorkflow): number {
  const first = w.triggers[0] ?? '';
  const rank = TRIGGER_ORDER.findIndex((t) => first.startsWith(t));
  return rank === -1 ? TRIGGER_ORDER.length : rank;
}

const TARGET_WORDS: Readonly<Record<string, string>> = {
  env: 'environment',
  worker: 'Worker',
};

const VERB_LINE: Readonly<Record<string, string>> = {
  apply: 'applies',
  release: 'releases',
  rollback: 'can roll back',
  destroy: 'can destroy',
  retire: 'retires superseded',
  check: 'checks',
};

/** One line per verb: "applies bootstrap, fleet, foundation · prd". */
function actionLines(w: DeliveryWorkflow): string[] {
  const byVerb = new Map<string, string[]>();
  for (const job of w.jobs) {
    for (const a of job.actions) {
      const target = TARGET_WORDS[a.target] ?? a.target;
      const what = `${target}${a.env ? ` · ${a.env}` : ''}${a.manual ? '\u00a0on\u00a0request' : ''}`;
      const list = byVerb.get(a.verb) ?? [];
      if (!list.includes(what)) list.push(what);
      byVerb.set(a.verb, list);
    }
  }
  return [...byVerb.entries()].map(
    ([verb, targets]) => `${VERB_LINE[verb] ?? verb} ${targets.join(', ')}`
  );
}

function workflowLines(w: DeliveryWorkflow): string[] {
  const max = Math.floor(INNER / (ADVANCE.small * 0.55));
  const actions = actionLines(w).flatMap((l) => wrap(l, max));
  return actions.length > 0 ? actions : ['changes no infrastructure'];
}

function workflowCard(
  w: DeliveryWorkflow,
  x: number,
  y: number,
  h: number
): string {
  const active = w.jobs.some((j) => j.actions.length > 0);
  const lines = workflowLines(w)
    .map(
      (l, i) =>
        `<text class="${active ? 'sys-act' : 'sys-sub'}" x="${x + 14}" y="${y + HEAD + 20 + i * LINE}">${esc(l)}</text>`
    )
    .join('');
  const triggers = fit(
    `on ${w.triggers.join(' · ')}`,
    COL_W - 66,
    ADVANCE.small
  );
  const jobs = `${w.jobs.length} job${w.jobs.length === 1 ? '' : 's'}`;
  return `<g class="sys-panel workflow${active ? ' active' : ''}"><title>${esc(`.github/workflows/${w.file}`)}</title><rect class="sys-box" x="${x}" y="${y}" width="${COL_W}" height="${h}" rx="12"/><rect class="sys-tile" x="${x + 12}" y="${y + 12}" width="32" height="32" rx="8"/>${logoSvg('github-actions', x + 18, y + 18, 20)}<text class="sys-title" x="${x + 54}" y="${y + 27}">${esc(fit(w.name, COL_W - 110, ADVANCE.title))}</text><text class="sys-count" x="${x + COL_W - 14}" y="${y + 27}" text-anchor="end">${jobs}</text><text class="sys-sub" x="${x + 54}" y="${y + 44}">${esc(triggers)}</text><line class="sys-rule" x1="${x + 12}" x2="${x + COL_W - 12}" y1="${y + HEAD}" y2="${y + HEAD}"/>${lines}</g>`;
}

function deliverySvg(workflows: readonly DeliveryWorkflow[]): {
  svg: string;
  height: number;
} {
  const sorted = [...workflows].sort((a, b) => triggerRank(a) - triggerRank(b));
  const rows: DeliveryWorkflow[][] = [];
  sorted.forEach((w, i) => {
    const r = Math.floor(i / COLS);
    rows[r] = [...(rows[r] ?? []), w];
  });
  let y = LANE_HEAD;
  const cards: string[] = [];
  for (const row of rows) {
    const h = Math.max(
      ...row.map((w) => HEAD + 14 + workflowLines(w).length * LINE)
    );
    row.forEach((w, i) => cards.push(workflowCard(w, colX(i), y, h)));
    y += h + 14;
  }
  const height = y - 14 + PAD;
  const head = laneHead(
    {
      title: 'Delivery',
      note: 'GitHub Actions — what starts each workflow and what it changes',
      chips: [],
    },
    0
  );
  return {
    svg: `<g class="lane" id="lane-delivery"><rect class="lane-box" x="0" y="0" width="${W}" height="${height}" rx="16"/>${head}${cards.join('')}</g>`,
    height,
  };
}

export function renderSystem(overview: SystemOverview): string {
  const delivery = deliverySvg(overview.workflows);
  let y = delivery.height + LANE_GAP;
  const lanes = overview.lanes.map((lane) => {
    const drawn = laneSvg(lane, y);
    y += drawn.height + LANE_GAP;
    return drawn.svg;
  });
  const height = y - LANE_GAP;
  const label = `System overview: ${overview.lanes.map((l) => l.title).join(', ')}`;
  return `<div class="system-scroll"><svg class="system" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="img" aria-label="${esc(label)}">
<defs><marker id="sys-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrow"/></marker></defs>
${delivery.svg}${lanes.join('')}</svg></div>`;
}
