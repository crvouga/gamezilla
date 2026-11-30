/** Styles for the system overview drawing; extends the page stylesheet. */

const FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif';

export const SYSTEM_STYLE = `
:root{--ok:#16a34a;--warn:#d97706;--bad:#e5484d}
@media (prefers-color-scheme:dark){:root{--ok:#3fb950;--warn:#e3a008;--bad:#f2555a}}
.system-scroll{overflow-x:auto;margin:0 0 8px}
svg.system{display:block;width:100%;min-width:900px;height:auto}
.lane-box{fill:color-mix(in srgb,var(--panel) 45%,var(--bg));stroke:var(--border)}
.lane-title{fill:var(--text);font:700 15px ${FONT};letter-spacing:-.005em}
.lane-note{fill:var(--muted);font:400 12px ${FONT}}
.sys-box{fill:var(--panel);stroke:var(--border);stroke-width:1.2}
.sys-panel.external .sys-box{fill:var(--code);stroke-dasharray:5 4}
.sys-panel.workflow.active .sys-box{stroke:color-mix(in srgb,var(--accent) 55%,var(--border))}
.sys-tile{fill:#fff;stroke:var(--border)}
.sys-title{fill:var(--text);font:650 14px ${FONT}}
.sys-sub{fill:var(--muted);font:11.5px ${FONT}}
.sys-act{fill:var(--text);font:11.5px ${FONT}}
.sys-rule{stroke:var(--border)}
.sys-name{fill:var(--text);font:600 12px ${FONT}}
.sys-detail{fill:var(--muted);font:400 11.5px ${FONT}}
.sys-count{fill:var(--muted);font:500 11.5px ${FONT};font-variant-numeric:tabular-nums}
.sys-hit{fill:transparent}
a:hover .sys-hit{fill:color-mix(in srgb,var(--accent) 10%,transparent)}
a:hover .sys-box{stroke:var(--accent)}
.sys-dot{fill:var(--accent)}
.sys-uses-head{fill:var(--muted);font:700 10px ${FONT};letter-spacing:.08em}
.sys-uses{fill:var(--muted);font:11.5px ${FONT}}
.sys-edge{fill:none;stroke:var(--edge);stroke-width:1.6}
.sys-link-label{fill:var(--muted);font:500 10.5px ${FONT}}
.legend-box{fill:none;stroke:var(--border);stroke-dasharray:2 4}
.legend-dash{fill:var(--code);stroke:var(--edge);stroke-dasharray:4 3}
.chip{--c:var(--muted)}
.chip rect{fill:color-mix(in srgb,var(--c) 13%,transparent);stroke:color-mix(in srgb,var(--c) 45%,transparent)}
.chip text{fill:var(--c);font:600 11px ${FONT}}
.chip-apply{--c:var(--accent)}
.chip-release{--c:var(--ok)}
.chip-rollback,.chip-retire{--c:var(--warn)}
.chip-destroy{--c:var(--bad)}
.chip-check{--c:var(--muted)}
.env:has(:target){display:block}
`;
