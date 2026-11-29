export type ErrorCode = 'BAD_INPUT' | 'NOT_FOUND' | 'PRIVATE' | 'RATE_LIMITED' | 'UPSTREAM' | 'INVALID_RUNLOG';

export class LazarusError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public details?: { resetAt?: string; status?: number },
  ) {
    super(message);
    this.name = 'LazarusError';
  }
}

export const httpStatusFor = (code: ErrorCode): number =>
  ({ BAD_INPUT: 400, NOT_FOUND: 404, PRIVATE: 403, RATE_LIMITED: 429, UPSTREAM: 502, INVALID_RUNLOG: 422 })[code];
