import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { FormulaWire } from '@pkgs/matchmaking-root-shared-ts/formula-wire';
import type { JoinInputRaw } from '@pkgs/matchmaking-root-shared-ts/matchmaking';
import type {
  JoinResult,
  LeaveResult,
  StatusResult,
  UpdateFormulasResult,
} from '@pkgs/matchmaking-root-shared-ts/types';
import { MatchmakingHttpError } from './client-error';
import {
  isJoinResult,
  isLeaveResult,
  isStatusResult,
  isUpdateFormulasResult,
} from './client-guards';

export type MatchmakingClientOptions = {
  readonly baseUrl: string;
  readonly getToken: () => Promise<string>;
  readonly http: HttpClient;
};

function joinUrl(baseUrl: string, path: string): string {
  const trimmed = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
  return `${trimmed}${path}`;
}

async function readBody<T>(
  response: Response,
  label: string,
  isExpected: (value: unknown) => value is T
): Promise<T> {
  const body: unknown = await response.json();
  if (!isExpected(body)) {
    throw new Error(`${label} returned an unexpected response body`);
  }
  return body;
}

export class MatchmakingClient {
  private readonly baseUrl: string;
  private readonly getToken: () => Promise<string>;
  private readonly http: HttpClient;

  constructor(opts: MatchmakingClientOptions) {
    this.baseUrl = opts.baseUrl;
    this.getToken = opts.getToken;
    this.http = opts.http;
  }

  async join(input: Omit<JoinInputRaw, 'ownerId'>): Promise<JoinResult> {
    return this.request('POST', '/join', input, isJoinResult);
  }

  async updateFormulas(
    requestId: string,
    participantId: string,
    formulas: readonly FormulaWire[]
  ): Promise<UpdateFormulasResult> {
    const url = joinUrl(
      this.baseUrl,
      `/update-formulas/${encodeURIComponent(participantId)}`
    );
    const token = await this.getToken();
    const response = await this.http.fetch(url, {
      method: 'POST',
      headers: {
        Authorization: token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requestId, formulas }),
    });
    if (response.status === 404) return { updated: false };
    if (!response.ok) {
      throw new MatchmakingHttpError(
        `update-formulas failed: ${String(response.status)}`,
        response.status
      );
    }
    return readBody(response, 'update-formulas', isUpdateFormulasResult);
  }

  async leave(requestId: string, participantId: string): Promise<LeaveResult> {
    return await this.request(
      'POST',
      '/leave',
      { requestId, participantId },
      isLeaveResult
    );
  }

  async status(participantId: string): Promise<StatusResult | null> {
    const url = joinUrl(
      this.baseUrl,
      `/status/${encodeURIComponent(participantId)}`
    );
    const token = await this.getToken();
    const response = await this.http.fetch(url, {
      method: 'GET',
      headers: { Authorization: token },
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new MatchmakingHttpError(
        `status request failed: ${String(response.status)}`,
        response.status
      );
    }
    return readBody(response, 'status', isStatusResult);
  }

  private async request<T>(
    method: 'POST',
    path: string,
    body: unknown,
    isExpected: (value: unknown) => value is T
  ): Promise<T> {
    const url = joinUrl(this.baseUrl, path);
    const token = await this.getToken();
    const response = await this.http.fetch(url, {
      method,
      headers: {
        Authorization: token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new MatchmakingHttpError(
        `${method} ${path} failed: ${String(response.status)}`,
        response.status
      );
    }
    return readBody(response, `${method} ${path}`, isExpected);
  }
}
