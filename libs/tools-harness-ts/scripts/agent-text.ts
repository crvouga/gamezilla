const FORBIDDEN: readonly RegExp[] = [
  /(^|\/)AGENTS\.md$/,
  /(^|\/)CLAUDE\.md$/,
  /(^|\/)GEMINI\.md$/,
  /(^|\/)SKILL\.md$/,
  /(^|\/)copilot-instructions\.md$/,
  /\.mdc$/,
  /^\.agents\/(skills|docs|commands)\//,
  /^\.claude\/(skills|agents|commands)(\/|$)/,
  /^\.cursor\//,
  /^\.continue\/rules\//,
  /^\.kiro\/steering\//,
  /^\.clinerules\//,
  /^\.windsurf\/(rules|workflows)\//,
  /^\.gemini\/commands\//,
  /^\.github\/prompts\//,
  /^\.factory\/commands(\/|$)/,
  /^\.roo\/commands(\/|$)/,
  /^\.opencode\/commands(\/|$)/,
  /^docs\/AGENT_ENVIRONMENTS\.md$/,
  /^docs\/CD_PRACTICES\.md$/,
  /^docs\/CI_BUDGETS\.md$/,
  /^docs\/CI_FIRST_ARCHITECTURE\.md$/,
  /^docs\/MVP_DEFINITION_OF_DONE\.md$/,
  /^docs\/NATIVE_QUALITY\.md$/,
  /^docs\/NETWORK_RECOVERY_COVERAGE\.md$/,
  /^docs\/NOTIFICATION_INDEPENDENCE\.md$/,
  /^docs\/SELF_SERVICE_PRODUCT_STANDARD\.md$/,
  /^docs\/TOOLCHAIN\.md$/,
  /(^|\/)[^/]*_AUDIT[^/]*\.md$/,
  /(^|\/)[^/]*_HARDENING[^/]*\.md$/,
  /(^|\/)[^/]*_PROMPT[^/]*\.md$/,
  /(^|\/)[^/]*_GOAL[^/]*\.md$/,
  /(^|\/)[^/]*_IMPLEMENTATION[^/]*\.md$/,
  /(^|\/)[^/]*_REVIEW\.md$/,
  /(^|\/)[^/]*_REPORT\.md$/,
  /(^|\/)PARITY\.md$/,
  /^docs\/ui-overhaul\//,
  /^docs\/social-review\/REVIEW\.md$/,
];

export function forbiddenPath(path: string): boolean {
  return FORBIDDEN.some((pattern) => pattern.test(path));
}

function skillsObject(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function skillsLockErrors(text: string): readonly string[] {
  if (text === '') return ['skills-lock.json is missing'];
  const parsed = skillsObject(text);
  if (typeof parsed !== 'object' || parsed === null)
    return ['skills-lock.json is not a JSON object'];
  if (!('skills' in parsed)) return ['skills-lock.json has no skills object'];
  const skills = parsed.skills;
  if (typeof skills !== 'object' || skills === null || Array.isArray(skills))
    return ['skills-lock.json skills must be an object'];
  const count = Object.keys(skills).length;
  if (count === 0) return [];
  return [`skills-lock.json lists ${String(count)} skills`];
}

export function agentTextErrors(
  paths: readonly string[],
  skillsLock: string
): readonly string[] {
  return [
    ...skillsLockErrors(skillsLock),
    ...paths
      .filter(forbiddenPath)
      .map((path) => `agent text is forbidden: ${path}`),
  ];
}
