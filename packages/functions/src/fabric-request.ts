import type { DiscoveryError } from '@rayfin-app/shared';

export const fabricBaseUrl = 'https://api.fabric.microsoft.com/v1';
export const fabricGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class FabricFailure extends Error {
  constructor(readonly details: DiscoveryError, readonly httpStatus: number | null = null) { super(details.message); }
}

export function fabricFailure(code: string, message: string, requestId: string | null = null, retryAfterSeconds: number | null = null, httpStatus: number | null = null) {
  return new FabricFailure({ code, message, requestId, retryAfterSeconds }, httpStatus);
}

export function fabricId(value: string): string {
  if (!fabricGuid.test(value)) throw fabricFailure('InvalidId', 'A valid Fabric GUID is required.');
  return value.toLowerCase();
}

export interface FabricResponse {
  body: unknown;
  status: number;
  requestId: string | null;
  operationId: string | null;
  location: string | null;
  retryAfterSeconds: number | null;
}

export function createFabricRequest(
  getToken: () => string,
  fetcher: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
  permissionMessage = 'Access denied. Verify the app owner has access to this workspace and SQL endpoint, and the API requires the configured Fabric permissions.',
) {
  return async function request(path: string, method: 'GET' | 'POST' = 'GET', deadline = Date.now() + 90000): Promise<FabricResponse> {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (Date.now() >= deadline) throw fabricFailure('TimeBudgetExceeded', 'The Fabric request time budget expired. Investigate the request outcome before retrying.');
      let response: Response;
      try {
        response = await fetcher(`${fabricBaseUrl}${path}`, {
          method, headers: { Authorization: `Bearer ${getToken()}`, Accept: 'application/json' },
          redirect: 'error', signal: AbortSignal.timeout(Math.max(1, Math.min(20000, deadline - Date.now()))),
        });
      } catch {
        throw fabricFailure('ConnectionFailed', 'Could not reach Fabric or obtain the app identity token. Check the Fabric connection and app owner permissions.');
      }
      const requestId = response.headers.get('x-ms-request-id')?.slice(0, 200) ?? null;
      const retryHeader = response.headers.get('Retry-After');
      const retry = retryHeader === null ? null : /^\d+$/.test(retryHeader) ? Number(retryHeader)
        : Number.isFinite(Date.parse(retryHeader)) ? Math.max(0, Math.ceil((Date.parse(retryHeader) - Date.now()) / 1000)) : NaN;
      if (retry !== null && (!Number.isSafeInteger(retry) || retry > 86400)) {
        throw fabricFailure('InvalidResponse', 'Fabric returned an unsupported retry interval.', requestId, null, response.status);
      }
      let content: string;
      try { content = await response.text(); }
      catch { throw fabricFailure('ConnectionFailed', 'The Fabric response could not be read. Investigate the request outcome before resubmitting an assessment.', requestId, retry, response.status); }
      if (content.length > 4_000_000) throw fabricFailure('ResponseTooLarge', 'Fabric response exceeds 4 MB. Narrow the assessment or discovery scope.', requestId, retry, response.status);
      let body: unknown = null;
      if (content) {
        try { body = JSON.parse(content); }
        catch {
          if (response.ok) throw fabricFailure('InvalidResponse', 'Fabric returned invalid JSON.', requestId, retry, response.status);
        }
      }
      if (response.ok) return { body, status: response.status, requestId, retryAfterSeconds: retry,
        operationId: response.headers.get('x-ms-operation-id'), location: response.headers.get('Location') };
      const error = body && typeof body === 'object' ? body as Record<string, unknown> : undefined;
      const code = typeof error?.errorCode === 'string' ? error.errorCode.slice(0, 100) : `HTTP${response.status}`;
      const delay = Math.max(retry ?? 1, code === 'CapacityLimitExceeded' ? 10 * 2 ** attempt : 2 ** attempt);
      if (response.status === 429 && error?.isRetriable !== false && attempt < 3 && Date.now() + delay * 1000 < deadline) {
        await wait(delay * 1000);
        continue;
      }
      const detail = response.status === 403 ? permissionMessage
        : response.status === 401 ? 'Fabric rejected the app identity. Reauthenticate and verify the Fabric audience connection.'
          : response.status === 429 ? 'Fabric throttled the request. Wait for the retry interval before trying again.'
            : `Fabric request failed (HTTP ${response.status}). Verify permissions and API availability.`;
      throw fabricFailure(code, detail, requestId, retry, response.status);
    }
    throw fabricFailure('RetryExhausted', 'Fabric exhausted its retry budget.');
  };
}
