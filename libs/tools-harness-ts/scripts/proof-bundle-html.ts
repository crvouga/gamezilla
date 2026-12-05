import { posix } from 'node:path';
import type { ProofBundle } from './proof-bundle';

const STYLES = `
  :root { color-scheme: light; font: 16px/1.5 system-ui, sans-serif; color: #172723; background: #f1f5f2; }
  * { box-sizing: border-box; }
  body { margin: 0; }
  header { background: #15342c; color: #fff; padding: 2.75rem max(1.25rem, calc((100% - 72rem) / 2)); }
  h1, h2, h3 { line-height: 1.2; margin: 0 0 .65rem; }
  h1 { font-size: clamp(2rem, 5vw, 3.5rem); letter-spacing: -.04em; }
  h2 { font-size: 1.5rem; letter-spacing: -.02em; }
  h3 { font-size: 1rem; margin-top: 1.25rem; overflow-wrap: anywhere; }
  nav { display: flex; flex-wrap: wrap; gap: .5rem 1.2rem; margin-top: 1rem; }
  nav a { color: #d8f2e0; }
  main { width: min(72rem, calc(100% - 2.5rem)); margin: 1.5rem auto 3rem; }
  section { background: #fff; border: 1px solid #d8e3dc; border-radius: .85rem; margin-bottom: 1rem; padding: clamp(1rem, 3vw, 1.6rem); }
  p { margin: .55rem 0; overflow-wrap: anywhere; }
  a { color: #12594a; text-underline-offset: .18em; }
  :focus-visible { outline: 3px solid #b06119; outline-offset: 3px; }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr)); gap: .65rem; margin: .9rem 0; }
  .metrics div { background: #edf5ef; border-radius: .5rem; padding: .65rem .85rem; }
  dt { color: #3e554d; font-size: .85rem; }
  dd { margin: 0; font-size: 1.2rem; font-weight: 650; }
  dd.pass { color: #155a37; }
  dd.fail { color: #952a21; }
  details { margin-top: .7rem; border-top: 1px solid #d8e3dc; padding-top: .6rem; }
  summary { cursor: pointer; font-weight: 650; overflow-wrap: anywhere; }
  ul { margin: .5rem 0; padding-left: 1.35rem; overflow-wrap: anywhere; }
  li { margin: .25rem 0; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); gap: .75rem; }
  figure { background: #f4f7f5; border-radius: .55rem; overflow: hidden; margin: 0; }
  figure a { display: block; }
  img, video { background: #1c2925; display: block; width: 100%; height: auto; max-height: 24rem; object-fit: contain; }
  figcaption { font-size: .82rem; padding: .55rem .7rem; overflow-wrap: anywhere; }
  .muted { color: #49615a; }
`;

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function artifactUrl(path: string): string {
  return posix
    .relative('.cache/proof', path)
    .split('/')
    .map(encodeURIComponent)
    .join('/');
}

function metrics(
  entries: readonly (readonly [string, string | number])[]
): string {
  const cards = entries.map(([label, value]) => {
    const status = value === 'pass' || value === 'fail' ? value : '';
    return `<div><dt>${escapeHtml(label)}</dt><dd class="${status}">${escapeHtml(String(value))}</dd></div>`;
  });
  return `<dl class="metrics">${cards.join('')}</dl>`;
}

function list(items: readonly string[]): string {
  if (items.length === 0) return '';
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

function details(label: string, content: string): string {
  return `<details><summary>${escapeHtml(label)}</summary>${content}</details>`;
}

function empty(message: string): string {
  return `<p class="muted">${message}</p>`;
}

function optionalParagraph(value: string | null): string {
  return value === null ? '' : `<p>${escapeHtml(value)}</p>`;
}

function renderConformance(report: ProofBundle['specs']['report']): string {
  if (report === null) return empty('Conformance report unavailable.');
  const failures = [...report.failures, ...report.failedRequirements].map(
    ({ label, problems }) =>
      details(label, list(problems) || empty('Failure details unavailable.'))
  );
  return `${metrics([
    ['Product conformance', report.product],
    ['Production readiness', report.readiness],
    ['Conformance checks', report.checks],
    ['Failed checks and requirements', failures.length],
  ])}${report.revision === null ? '' : `<p>Spec revision <code>${escapeHtml(report.revision)}</code></p>`}${failures.join('')}`;
}

function renderSpecs(specs: ProofBundle['specs']): string {
  const label = `Changed specs against ${specs.baseRef}`;
  const changes =
    specs.changed === null
      ? empty('Git comparison unavailable.')
      : list(specs.changed) || empty('No changed spec files.');
  return `<section id="specs"><h2>Specs and conformance</h2>${metrics([
    ['Gherkin features', specs.counts.feature],
    ['DMN tables', specs.counts.dmn],
    ['OpenSLO specs', specs.counts.openSlo],
  ])}${details(label, changes)}${renderConformance(specs.report)}</section>`;
}

type Certificate = NonNullable<ProofBundle['formal'][number]['certificate']>;

function renderClaim(claim: Certificate['claims'][number]): string {
  const evidence = claim.evidence.map((item) =>
    [item.kind, item.name, item.classification, item.bounds]
      .filter(Boolean)
      .join(' · ')
  );
  const limits =
    claim.limitations.length === 0
      ? ''
      : `<h3>Limitations</h3>${list(claim.limitations)}`;
  return details(
    `${claim.id} · ${claim.classification}`,
    `${optionalParagraph(claim.statement)}${list(evidence)}${limits}`
  );
}

function renderCertificate(certificate: Certificate | null): string {
  if (certificate === null) return empty('Assurance case unavailable.');
  const claims = certificate.claims.map(renderClaim).join('');
  const assumptions = certificate.assumptions.map(({ id, statement }) =>
    [id, statement].filter(Boolean).join(' · ')
  );
  const assumptionList =
    assumptions.length === 0 ? '' : details('Assumptions', list(assumptions));
  return `${claims || empty('No assurance claims recorded.')}${assumptionList}`;
}

function renderFormal(formal: ProofBundle['formal']): string {
  const packages = formal.map(
    (item) =>
      `<article><h3>${escapeHtml(item.package)}</h3>${metrics([
        ['TLA+ models', item.tla],
        ['Lean files', item.lean],
      ])}${renderCertificate(item.certificate)}</article>`
  );
  return `<section id="formal"><h2>Formal verification</h2>${packages.join('')}</section>`;
}

function renderGuardrails(guardrails: ProofBundle['guardrails']): string {
  const title = '<h2>P10 guardrails</h2>';
  if (guardrails === null)
    return `<section id="p10">${title}${empty('Coverage report unavailable.')}</section>`;
  const gaps = guardrails.gaps.map((gap) =>
    details(
      gap.id,
      optionalParagraph(gap.description) + optionalParagraph(gap.next)
    )
  );
  return `<section id="p10">${title}${metrics([
    ['Rules', guardrails.rules],
    ['Enforcement mechanisms', guardrails.mechanisms],
    ['Analyzer mechanisms', guardrails.analyzers],
    ['Open gaps', guardrails.gaps.length],
  ])}${gaps.join('')}</section>`;
}

function renderCaptureMedia(
  path: string,
  kind: 'screenshot' | 'video'
): string {
  const label = escapeHtml(posix.relative('.cache/evidence', path));
  const url = artifactUrl(path);
  const media =
    kind === 'screenshot'
      ? `<a href="${url}"><img alt="${label}" src="${url}" loading="lazy" /></a>`
      : `<video controls preload="metadata" aria-label="${label}" src="${url}"></video>`;
  return `<figure>${media}<figcaption>${label}</figcaption></figure>`;
}

function renderAccessibility(
  reports: ProofBundle['visual']['accessibility']
): string {
  if (reports.length === 0) return empty('No axe scans captured.');
  return reports
    .map(({ path, scans }) => {
      const label = posix.relative('.cache/evidence', path);
      if (scans === null)
        return details(label, empty('Axe report unavailable.'));
      const failed = scans.filter(({ findings }) => findings.length > 0);
      const rows = failed.map(({ shot, findings }) =>
        details(
          shot,
          list(
            findings.map((finding) =>
              [
                finding.id,
                finding.impact,
                finding.nodes === null ? null : `${finding.nodes} nodes`,
              ]
                .filter(Boolean)
                .join(' · ')
            )
          )
        )
      );
      const scanLabel = scans.length === 1 ? 'scan' : 'scans';
      return details(
        `${label} · ${scans.length} ${scanLabel} · ${failed.length} with findings`,
        rows.join('') || empty('No violations recorded.')
      );
    })
    .join('');
}

function renderMissing(reports: ProofBundle['visual']['missing']): string {
  if (reports.length === 0)
    return empty('No missing-capture reports available.');
  return reports
    .map(({ path, shots }) => {
      const label = posix.relative('.cache/evidence', path);
      if (shots === null)
        return details(label, empty('Missing-capture report unavailable.'));
      return details(
        `${label} · ${shots.length} missing`,
        list(shots) || empty('No missing captures recorded.')
      );
    })
    .join('');
}

function renderGallery(visual: ProofBundle['visual']): string {
  const screenshots = visual.screenshots.map((path) =>
    renderCaptureMedia(path, 'screenshot')
  );
  const videos = visual.videos.map((path) => renderCaptureMedia(path, 'video'));
  return `<section id="gallery"><h2>Visual and interactive proof</h2>${metrics([
    ['Screenshots', screenshots.length],
    ['Recordings', videos.length],
  ])}<div class="gallery">${[...screenshots, ...videos].join('')}</div>
  ${screenshots.length + videos.length === 0 ? empty('No screenshots or recordings available.') : ''}
  <h3>Accessibility</h3>${renderAccessibility(visual.accessibility)}
  <h3>Missing captures</h3>${renderMissing(visual.missing)}</section>`;
}

function renderArchitecture(architecture: ProofBundle['architecture']): string {
  const { unused, graphs, infraMap } = architecture;
  const summary =
    unused === null
      ? empty('Unused-code report unavailable.')
      : metrics([
          ['Affected files', unused.affectedFiles],
          ['Unused files', unused.unusedFiles],
          ['Unused exports', unused.unusedExports],
          ['Unused types', unused.unusedTypes],
          ['Dependency cycles', unused.dependencyCycles],
        ]);
  const links = graphs.map(
    (path) =>
      `<li><a href="${artifactUrl(path)}">${escapeHtml(posix.basename(path))}</a></li>`
  );
  if (infraMap !== null)
    links.push(
      `<li><a href="${artifactUrl(infraMap)}">Infrastructure map</a></li>`
    );
  const maps =
    links.length === 0
      ? empty('No dependency graphs or infrastructure map available.')
      : `<ul>${links.join('')}</ul>`;
  return `<section id="architecture"><h2>Architecture</h2>${summary}${maps}</section>`;
}

export function renderProofBundleHtml(bundle: ProofBundle): string {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Human proof bundle</title>
<style>${STYLES}</style>
<header>
  <h1>Human proof bundle</h1>
  <nav aria-label="Evidence sections">
    <a href="#specs">Specs and conformance</a><a href="#formal">Formal verification</a>
    <a href="#p10">P10 guardrails</a><a href="#gallery">Visual proof</a>
    <a href="#architecture">Architecture</a><a href="manifest.json">Manifest</a>
  </nav>
</header>
<main>
  ${renderSpecs(bundle.specs)}
  ${renderFormal(bundle.formal)}
  ${renderGuardrails(bundle.guardrails)}
  ${renderGallery(bundle.visual)}
  ${renderArchitecture(bundle.architecture)}
</main>
</html>
`;
}
