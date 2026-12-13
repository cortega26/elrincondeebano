export type EbanoErrorCode =
  | 'CONFIG_ERROR'
  | 'ADMIN_UNAVAILABLE'
  | 'ADMIN_HTTP_ERROR'
  | 'WRITES_DISABLED'
  | 'CONFIRMATION_REQUIRED'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'JOB_FAILED'
  | 'JOB_TIMEOUT'
  | 'GH_UNAVAILABLE'
  | 'GH_ERROR'
  | 'MERGE_BLOCKED';

export class EbanoError extends Error {
  readonly code: EbanoErrorCode;
  readonly details?: unknown;

  constructor(code: EbanoErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'EbanoError';
    this.code = code;
    this.details = details;
  }
}

export class AdminApiError extends EbanoError {
  readonly status: number;
  readonly adminCode: string;

  constructor(status: number, adminCode: string, message: string, details?: unknown) {
    super('ADMIN_HTTP_ERROR', message, details);
    this.name = 'AdminApiError';
    this.status = status;
    this.adminCode = adminCode;
  }
}

export function isEbanoError(error: unknown): error is EbanoError {
  return error instanceof EbanoError;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
