import axios from 'axios';
import type { ApiErrorBody } from './types';

/** A normalised API error: every failure the UI sees has a status, a code and a message. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ApiErrorBody['error']['details'],
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Field -> message map for forms (backend VALIDATION_ERROR details). */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    if (Array.isArray(this.details)) {
      for (const d of this.details) {
        const field = d.field ?? d.path;
        if (field && !out[field]) out[field] = d.message;
      }
    }
    return out;
  }
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (axios.isAxiosError(err)) {
    const body = err.response?.data as Partial<ApiErrorBody> | undefined;
    if (err.response && body?.error) {
      const e = body.error;
      return new ApiError(err.response.status, e.code, e.message, e.details, e.requestId);
    }
    if (err.response) {
      return new ApiError(err.response.status, 'HTTP_ERROR', `Request failed (${err.response.status})`);
    }
    if (err.code === 'ERR_CANCELED') return new ApiError(0, 'CANCELED', 'Request cancelled');
    return new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.');
  }
  return new ApiError(0, 'UNKNOWN', err instanceof Error ? err.message : 'Unexpected error');
}

export function errorMessage(err: unknown): string {
  return toApiError(err).message;
}
