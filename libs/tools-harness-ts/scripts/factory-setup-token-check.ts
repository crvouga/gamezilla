// @io-wall-ok network
import {
  evaluateCiTriggerResponses,
  evaluateCopilotModelsResponse,
  type PatKind,
  type TokenValidationResult,
  validateTokenFormat,
} from './factory-setup-pat';
import { FACTORY_SETUP_CONFIG } from './factory-setup-plan';

async function validateCopilotTokenLive(
  token: string
): Promise<TokenValidationResult> {
  try {
    const response = await fetch(FACTORY_SETUP_CONFIG.copilotModelsUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Copilot-Integration-Id': 'agentic-workflows',
        'X-GitHub-Api-Version': '2026-07-01',
        'User-Agent': 'factory-setup',
      },
    });
    const bodyText = await response.text();
    return evaluateCopilotModelsResponse(response.status, bodyText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Could not reach api.githubcopilot.com to validate token: ${message}`,
    };
  }
}

async function validateCiTriggerTokenLive(
  repo: string,
  token: string
): Promise<TokenValidationResult> {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'factory-setup',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  try {
    const [repoRes, pullsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${repo}`, { headers }),
      fetch(
        `https://api.github.com/repos/${repo}/pulls?state=open&per_page=1`,
        {
          headers,
        }
      ),
    ]);
    let repoPayload: unknown = null;
    try {
      repoPayload = await repoRes.json();
    } catch {
      repoPayload = null;
    }
    return evaluateCiTriggerResponses({
      repo,
      repoStatus: repoRes.status,
      repoPayload,
      pullsStatus: pullsRes.status,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Could not reach api.github.com to validate token: ${message}`,
    };
  }
}

export async function validateToken(
  repo: string,
  kind: PatKind,
  rawToken: string
): Promise<TokenValidationResult> {
  const formatCheck = validateTokenFormat(kind, rawToken);
  if (!formatCheck.ok) return formatCheck;
  const token = rawToken.trim();
  if (kind === 'copilot') {
    return validateCopilotTokenLive(token);
  }
  return validateCiTriggerTokenLive(repo, token);
}
